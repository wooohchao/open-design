import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const background = vi.hoisted(() => ({ publishStart: vi.fn(), cloudStart: vi.fn(), terminalStart: vi.fn(), hubCreate: vi.fn() }));
vi.mock('../src/collab/collab-publish-watcher.js', async importOriginal => {
  const original = await importOriginal<typeof import('../src/collab/collab-publish-watcher.js')>();
  return { ...original, createCollabPublishWatcher: (...args: Parameters<typeof original.createCollabPublishWatcher>) => {
    const watcher = original.createCollabPublishWatcher(...args);
    return { ...watcher, start: () => { background.publishStart(); return watcher.start(); } };
  } };
});
vi.mock('../src/collab/collab-cloud-service.js', async importOriginal => {
  const original = await importOriginal<typeof import('../src/collab/collab-cloud-service.js')>();
  return { ...original, createCollabCloudService: (...args: Parameters<typeof original.createCollabCloudService>) => {
    const service = original.createCollabCloudService(...args);
    return { ...service, start: () => { background.cloudStart(); return service.start(); } };
  } };
});

vi.mock('../src/storage/amr-terminal-report-outbox.js', async importOriginal => {
  const original = await importOriginal<typeof import('../src/storage/amr-terminal-report-outbox.js')>();
  return { ...original, createAmrTerminalReportDeliveryService: (...args: Parameters<typeof original.createAmrTerminalReportDeliveryService>) => {
    const delivery = original.createAmrTerminalReportDeliveryService(...args);
    return { ...delivery, start: () => { background.terminalStart(); return delivery.start(); } };
  } };
});

vi.mock('../src/collab/workspace-hub-subscriptions.js', async importOriginal => {
  const original = await importOriginal<typeof import('../src/collab/workspace-hub-subscriptions.js')>();
  return { ...original, createWorkspaceHubSubscriptionManager: (...args: Parameters<typeof original.createWorkspaceHubSubscriptionManager>) => {
    background.hubCreate();
    return original.createWorkspaceHubSubscriptionManager(...args);
  } };
});

import { startServer, type StartServerResult } from '../src/server.js';

describe('local-only daemon startup', () => {
  let started: StartServerResult;
  const intervals = vi.spyOn(globalThis, 'setInterval');
  beforeAll(async () => {
    vi.stubEnv('OD_LOCAL_ONLY', '1');
    vi.stubEnv('OD_WORKSPACE_CONTEXT_SOURCE', 'vela');
    vi.stubEnv('OD_COLLAB_CLOUD_URL', 'https://cloud.example.test');
    started = await startServer({ port: 0, returnServer: true }) as StartServerResult;
  }, 30_000);
  afterAll(async () => {
    await started?.shutdown();
    if (started) await new Promise<void>(resolve => started.server.close(() => resolve()));
    intervals.mockRestore();
    vi.unstubAllEnvs();
  });

  it('does not start cloud synchronization or publish file watching', () => {
    expect(background.cloudStart).not.toHaveBeenCalled();
    expect(background.publishStart).not.toHaveBeenCalled();
    expect(background.terminalStart).not.toHaveBeenCalled();
    expect(background.hubCreate).not.toHaveBeenCalled();
    expect(intervals.mock.calls.filter(([, delay]) => delay === 15_000)).toEqual([]);
  });

  it('reports the cloud terminal reporter as disabled', async () => {
    const response = await fetch(`${started.url}/api/health`);
    expect(await response.json()).toMatchObject({ ok: true, amrTerminalReporter: { status: 'disabled' } });
  });

  it('keeps local project creation, files and templates available without cloud identity', async () => {
    const id = `local-${randomUUID()}`;
    const response = await fetch(`${started.url}/api/projects`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, name: 'Local project' }),
    });
    expect(response.status).toBe(200);
    const projects = await fetch(`${started.url}/api/projects`);
    expect(projects.status).toBe(200);
    const body = await projects.json() as { projects: Array<{ id: string }> };
    expect(body.projects.some(project => project.id === id)).toBe(true);
    expect((await fetch(`${started.url}/api/projects/${id}/files`)).status).toBe(200);
    expect((await fetch(`${started.url}/api/templates`)).status).toBe(200);
  });
});
