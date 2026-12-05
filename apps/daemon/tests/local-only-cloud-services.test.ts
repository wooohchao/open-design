import express from 'express';
import type { Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { shouldUseVelaCliCollabTransport } from '../src/collab/vela-cli-collab-client.js';
import { shouldUseVelaCliTeamProjectCatalog } from '../src/collab/vela-cli-team-projects.js';
import { shouldUseVelaCliResourceTransport } from '../src/collab/vela-cli-resource-adapter.js';
import { createWorkspaceContextProviderFromEnv, fetchVelaWorkspaceDirectory } from '../src/collab/vela-workspace-context.js';
import { readCollabCloudConfig } from '../src/integrations/collab-cloud.js';
import { registerVelaRoutes } from '../src/routes/vela.js';
import { createWorkspaceBillingRuntimeCoordinator } from '../src/collab/workspace-billing-runtime.js';

const cloudEnv = {
  OD_LOCAL_ONLY: '1',
  OD_WORKSPACE_CONTEXT_SOURCE: 'vela',
  OD_COLLAB_TRANSPORT: 'vela-cli',
  OD_TEAM_PROJECTS_TRANSPORT: 'vela-cli',
  OD_RESOURCE_TRANSPORT: 'vela-cli',
  OD_COLLAB_CLOUD_URL: 'https://cloud.example.test',
};

afterEach(() => vi.unstubAllEnvs());

describe('local-only cloud services', () => {
  it('does not select a cloud transport even when inherited environment enables it', () => {
    expect(shouldUseVelaCliCollabTransport(cloudEnv)).toBe(false);
    expect(shouldUseVelaCliTeamProjectCatalog(cloudEnv)).toBe(false);
    expect(shouldUseVelaCliResourceTransport(cloudEnv)).toBe(false);
    expect(readCollabCloudConfig(cloudEnv)).toBeNull();
  });

  it('does not resolve a cloud workspace or request the directory with saved credentials', async () => {
    vi.stubEnv('OD_LOCAL_ONLY', '1');
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [] })));
    const readSession = vi.fn().mockReturnValue({ apiUrl: 'https://cloud.example.test', controlKey: 'test-key' });
    expect(await fetchVelaWorkspaceDirectory({ fetch: request, readSession })).toEqual({ ok: true, items: [] });
    expect(request).not.toHaveBeenCalled();
    expect(readSession).not.toHaveBeenCalled();
    const directory = vi.fn().mockResolvedValue({ ok: true, items: [] });
    const provider = createWorkspaceContextProviderFromEnv(cloudEnv, { fetchWorkspaceDirectory: directory });
    expect(await provider.current({})).toBeNull();
    expect(directory).not.toHaveBeenCalled();
  });

  it('disables cloud routes before probing Vela, billing, login or proxy services', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'od-local-cloud-'));
    const readAppConfig = vi.fn().mockResolvedValue({ agentId: 'codex' });
    const app = express();
    const lifecycle = registerVelaRoutes(app, {
      env: cloudEnv,
      paths: { RUNTIME_DATA_DIR: dir },
      appConfig: { readAppConfig },
      http: {},
    });
    const server = await new Promise<Server>(resolve => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('missing test listener');
    const base = `http://127.0.0.1:${address.port}`;
    try {
      for (const route of ['/api/integrations/vela/status?refresh=1', '/api/integrations/vela/wallet', '/api/integrations/vela/message-center/messages', '/api/amr/models']) {
        const response = await fetch(base + route);
        expect(response.status, route).toBe(503);
        expect(await response.json()).toEqual({ error: 'cloud-services-disabled', localOnly: true });
      }
      const response = await fetch(base + '/api/integrations/vela/login', { method: 'POST' });
      expect(response.status).toBe(503);
      expect(readAppConfig).not.toHaveBeenCalled();
    } finally {
      await lifecycle.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('does not schedule billing polling or read cloud balances in local-only mode', async () => {
    vi.stubEnv('OD_LOCAL_ONLY', '1');
    const schedule = vi.spyOn(globalThis, 'setInterval');
    const fetchProjection = vi.fn();
    const billing = createWorkspaceBillingRuntimeCoordinator({ fetchProjection });
    try {
      expect(schedule).not.toHaveBeenCalled();
      await expect(billing.read({ workspaceId: 'workspace', workspaceMemberId: 'member' }))
        .rejects.toThrow('cloud-services-disabled');
      expect(fetchProjection).not.toHaveBeenCalled();
    } finally { billing.dispose(); schedule.mockRestore(); }
  });

  it('preserves cloud transport selection outside local-only mode', () => {
    const env = { ...cloudEnv, OD_LOCAL_ONLY: undefined };
    expect(shouldUseVelaCliCollabTransport(env)).toBe(true);
    expect(shouldUseVelaCliTeamProjectCatalog(env)).toBe(true);
    expect(shouldUseVelaCliResourceTransport(env)).toBe(true);
    expect(readCollabCloudConfig(env)).toMatchObject({ baseUrl: cloudEnv.OD_COLLAB_CLOUD_URL });
  });
});
