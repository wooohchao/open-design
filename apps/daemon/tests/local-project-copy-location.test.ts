import { randomUUID } from 'node:crypto';
import { chmod, mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startServer, type StartServerResult } from '../src/server.js';

type Project = { id: string; metadata: Record<string, unknown> };

describe('copy projects from an external project location', () => {
  let started: StartServerResult;
  let external: string;
  beforeAll(async () => {
    vi.stubEnv('OD_LOCAL_ONLY', '1');
    external = await realpath(await mkdtemp(path.join(tmpdir(), 'od-copy-location-')));
    started = await startServer({ port: 0, returnServer: true }) as StartServerResult;
    const response = await fetch(`${started.url}/api/project-locations`, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ locations: [{ id: 'local-designs', path: external }] }),
    });
    expect(response.status).toBe(200);
  }, 30_000);
  afterAll(async () => {
    await started?.shutdown();
    if (started) await new Promise<void>(resolve => started.server.close(() => resolve()));
    if (external) await rm(external, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  async function setDefault(id: string) {
    const response = await fetch(`${started.url}/api/app-config`, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ defaultProjectLocationId: id }),
    });
    expect(response.status).toBe(200);
  }

  async function post<T>(route: string, body: unknown): Promise<T> {
    const response = await fetch(started.url + route, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    expect(response.status, route).toBe(200);
    return await response.json() as T;
  }

  async function createSource() {
    const { project } = await post<{ project: Project }>('/api/projects', {
      id: randomUUID(), name: 'External source', projectLocationId: 'local-designs', metadata: { kind: 'prototype' },
    });
    await post(`/api/projects/${project.id}/files`, { name: 'index.html', content: '<main>Original local file</main>' });
    expect(project.metadata.importedFrom).toBe('project-location');
    return project;
  }

  it.each(['local-designs', 'default'])('keeps a duplicate readable in the configured %s location', async (defaultLocation) => {
    await setDefault(defaultLocation);
    const source = await createSource();
    const { project: copy } = await post<{ project: Project }>(`/api/projects/${source.id}/duplicate`, {});
    expect((await fetch(`${started.url}/api/projects/${copy.id}`)).status).toBe(200);
    const list = await (await fetch(`${started.url}/api/projects`)).json() as { projects: Project[] };
    expect(list.projects.map(project => project.id)).toContain(copy.id);
    expect((await (await fetch(`${started.url}/api/projects/${copy.id}/raw/index.html`)).text())).toContain('Original local file');
    if (defaultLocation === 'local-designs') {
      expect(copy.metadata).toMatchObject({ baseDir: path.join(external, copy.id), projectLocationId: 'local-designs', importedFrom: 'project-location' });
      const manifest = JSON.parse(await readFile(path.join(external, copy.id, '.open-design/project.json'), 'utf8'));
      expect(manifest.id).toBe(copy.id);
    } else {
      expect(copy.metadata).not.toHaveProperty('baseDir');
      expect(copy.metadata).not.toHaveProperty('projectLocationId');
      expect(copy.metadata.importedFrom).not.toBe('project-location');
    }
    await post(`/api/projects/${copy.id}/files`, { name: 'index.html', content: '<main>Edited copy</main>' });
    expect(await (await fetch(`${started.url}/api/projects/${source.id}/raw/index.html`)).text()).toContain('Original local file');
    await post('/api/project-locations/scan', {});
    expect((await fetch(`${started.url}/api/projects/${copy.id}`)).status).toBe(200);
    expect((await fetch(`${started.url}/api/projects/${source.id}`)).status).toBe(200);
  });

  it('removes the new external folder when copying a source file fails', async () => {
    await setDefault('local-designs');
    const source = await createSource();
    const folders = await readdir(external);
    const file = path.join(external, source.id, 'index.html');
    await chmod(file, 0o000);
    try {
      const response = await fetch(`${started.url}/api/projects/${source.id}/duplicate`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
      });
      expect(response.status).toBe(400);
      expect(await readdir(external)).toEqual(folders);
      expect((await fetch(`${started.url}/api/projects/${source.id}`)).status).toBe(200);
    } finally { await chmod(file, 0o600); }
  });

  it('keeps the separate design-system copy visible when its source uses an external location', async () => {
    const source = await createSource();
    const { project: copy } = await post<{ project: Project }>(`/api/projects/${source.id}/design-system-copy`, {});
    expect(copy.metadata.importedFrom).toBe('design-system');
    expect((await fetch(`${started.url}/api/projects/${copy.id}`)).status).toBe(200);
    expect((await fetch(`${started.url}/api/projects/${copy.id}/raw/index.html`)).status).toBe(200);
  });
});
