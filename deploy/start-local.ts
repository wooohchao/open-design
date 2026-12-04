/** Keep the daemon loopback-only while forwarding local browser SSE/WebSockets. */
import { spawn } from 'node:child_process';

const daemon = spawn(process.execPath, ['apps/daemon/dist/cli.js', '--no-open'], { stdio: 'inherit' });
const proxy = spawn('nginx', ['-c', '/app/deploy/nginx.local.conf', '-g', 'daemon off;'], { stdio: 'inherit' });
let stopping = false;
function stop(code: number): void {
  if (stopping) return;
  stopping = true;
  daemon.kill('SIGTERM');
  proxy.kill('SIGTERM');
  process.exitCode = code;
}
for (const child of [daemon, proxy]) {
  child.on('error', (error) => { console.error(error.message); stop(1); });
  child.on('exit', (code) => stop(code ?? 1));
}
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
