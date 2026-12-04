/** Prepare the single-user deployment without modifying host Codex settings. */
import { chmod, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const local = path.join(root, '.local');
const design = '/Users/huangchao/workspace/codes/projects/design';
for (const name of ['data', 'home', 'codex']) {
  await mkdir(path.join(local, name), { recursive: true, mode: 0o700 });
  await chmod(path.join(local, name), 0o700);
}
await copyFile(path.join(os.homedir(), '.codex/auth.json'), path.join(local, 'codex/auth.json'));
await chmod(path.join(local, 'codex/auth.json'), 0o600);
const codexConfig = path.join(local, 'codex/config.toml');
try {
  await writeFile(codexConfig, [
    'model = "gpt-6.1-sol"',
    'model_reasoning_effort = "high"',
    'approval_policy = "never"',
    'sandbox_mode = "danger-full-access"',
    '',
    '[features]',
    'plugins = false',
    '',
  ].join('\n'), { mode: 0o600, flag: 'wx' });
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
}
const configFile = path.join(local, 'data/app-config.json');
let config: Record<string, unknown> = {};
try {
  config = JSON.parse(await readFile(configFile, 'utf8'));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
await writeFile(configFile, JSON.stringify({
  ...config,
  onboardingCompleted: true,
  agentId: 'codex',
  telemetry: { metrics: false, content: false, artifactManifest: false },
  projectLocations: [{ id: 'local-design', name: '本地设计项目', path: design }],
  defaultProjectLocationId: 'local-design',
}, null, 2) + '\n', { mode: 0o600 });
console.log('本地部署已准备：已复制 Codex 认证，原有认证与设计项目保持原位。');
