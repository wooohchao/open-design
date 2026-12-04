import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readAppConfig, readAppConfigSync, readMetricsConsent } from '../src/app-config.js';
import { readPosthogConfig } from '../src/analytics.js';
import { readLangfuseConfig, readRunTelemetrySinkConfig, readTelemetrySinkConfig } from '../src/langfuse-trace.js';

const optedOut = { metrics: false, content: false, artifactManifest: false };

afterEach(() => vi.unstubAllEnvs());

describe('local-only telemetry', () => {
  it('keeps cloud telemetry disabled even when a key or relay is configured', () => {
    const env = {
      OD_LOCAL_ONLY: '1',
      POSTHOG_KEY: 'test-key',
      LANGFUSE_PUBLIC_KEY: 'test-public',
      LANGFUSE_SECRET_KEY: 'test-secret',
      OPEN_DESIGN_TELEMETRY_RELAY_URL: 'https://example.com/telemetry',
    };
    expect(readPosthogConfig(env)).toBeNull();
    expect(readLangfuseConfig(env)).toBeNull();
    expect(readTelemetrySinkConfig(env)).toBeNull();
    expect(readRunTelemetrySinkConfig(env)).toBeNull();
  });

  it('disables saved consent as well as fresh-install defaults', async () => {
    vi.stubEnv('OD_LOCAL_ONLY', '1');
    const dir = await mkdtemp(path.join(os.tmpdir(), 'od-local-telemetry-'));
    try {
      expect((await readAppConfig(dir)).telemetry).toEqual(optedOut);
      await writeFile(path.join(dir, 'app-config.json'), JSON.stringify({
        agentId: 'codex', telemetry: { metrics: true, content: true, artifactManifest: true },
      }));
      expect((await readAppConfig(dir)).telemetry).toEqual(optedOut);
      expect(readAppConfigSync(dir).telemetry).toEqual(optedOut);
      expect(await readMetricsConsent(dir)).toEqual({ status: 'available', metrics: false });
      expect((await readAppConfig(dir)).agentId).toBe('codex');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('preserves upstream configuration when local-only mode is off', () => {
    expect(readPosthogConfig({ POSTHOG_KEY: 'test-key' })?.key).toBe('test-key');
    expect(readTelemetrySinkConfig({ OPEN_DESIGN_TELEMETRY_RELAY_URL: 'https://example.com/telemetry' })?.kind).toBe('relay');
  });
});
