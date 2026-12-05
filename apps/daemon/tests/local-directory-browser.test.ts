import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { startServer, type StartServerResult } from '../src/server.js';
let started: StartServerResult;
let root: string;
let outside: string;
beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'od-directory-root-')));
  outside = await realpath(await mkdtemp(path.join(tmpdir(), 'od-directory-outside-')));
  await mkdir(path.join(root, '项目 with spaces'));
  await writeFile(path.join(root, 'not-a-directory.txt'), 'file');
  await symlink(outside, path.join(root, 'escape'));
  vi.stubEnv('OD_LOCAL_ONLY', '1');
  vi.stubEnv('OD_LOCAL_DIRECTORY_ROOT', root);
  started = await startServer({ port: 0, returnServer: true }) as StartServerResult;
}, 30_000);
afterAll(async () => {
  await started?.shutdown();
  if (started) await new Promise<void>(resolve => started.server.close(() => resolve()));
  await Promise.all([root, outside].filter(Boolean).map(dir => rm(dir, { recursive: true, force: true })));
  vi.unstubAllEnvs();
});
function browse(dir?: string, init?: RequestInit) {
  return fetch(started.url + '/api/dialog/directories' + (dir === undefined ? '' : '?path=' + encodeURIComponent(dir)), init);
}
it('lists only directories within the explicitly mounted root', async () => {
  const response = await browse();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ root, path: root, parent: null, directories: [{ name: '项目 with spaces', path: path.join(root, '项目 with spaces') }] });
});
it('navigates directories with spaces and Unicode and exposes a bounded parent', async () => {
  const dir = path.join(root, '项目 with spaces');
  const response = await browse(dir);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ path: dir, parent: root, directories: [] });
});
it('rejects traversal and symlink escapes and distinguishes inaccessible paths', async () => {
  for (const dir of [outside, path.join(root, '..'), path.join(root, 'escape')]) expect((await browse(dir)).status).toBe(403);
  expect((await browse('relative/path')).status).toBe(400);
  expect((await browse(path.join(root, 'not-a-directory.txt'))).status).toBe(400);
  expect((await browse(path.join(root, 'missing'))).status).toBe(404);
});
it('rejects foreign origins and keeps the route disabled outside local mode', async () => {
  expect((await browse(root, { headers: { Origin: 'https://foreign.example' } })).status).toBe(403);
  vi.stubEnv('OD_LOCAL_ONLY', '0');
  try { expect((await browse()).status).toBe(404); } finally { vi.stubEnv('OD_LOCAL_ONLY', '1'); }
});

it('exposes the same Unicode listing through the JSON CLI', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    fileURLToPath(new URL('../../../node_modules/tsx/dist/cli.mjs', import.meta.url)),
    fileURLToPath(new URL('../src/cli.ts', import.meta.url)),
    'directories', '--daemon-url', started.url, '--path', path.join(root, '项目 with spaces'), '--json',
  ], { timeout: 15_000 });
  expect(JSON.parse(stdout)).toMatchObject({ root, path: path.join(root, '项目 with spaces'), parent: root, directories: [] });
});
