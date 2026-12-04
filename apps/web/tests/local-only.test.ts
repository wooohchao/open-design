import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => vi.resetModules());

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('local-only web runtime', () => {
  it('defaults to Codex and disables telemetry for a local build', async () => {
    vi.stubEnv('NEXT_PUBLIC_OD_LOCAL_ONLY', '1');
    const { DEFAULT_CONFIG } = await import('../src/state/config');
    expect(DEFAULT_CONFIG.agentId).toBe('codex');
    expect(DEFAULT_CONFIG.telemetry).toEqual({ metrics: false, content: false });
  });

  it('hides the cloud agent while keeping local agents', async () => {
    vi.stubEnv('NEXT_PUBLIC_OD_LOCAL_ONLY', '1');
    const { isVisibleLocalCliAgent } = await import('../src/utils/visibleAgents');
    expect(isVisibleLocalCliAgent({ id: 'amr' })).toBe(false);
    expect(isVisibleLocalCliAgent({ id: 'codex' })).toBe(true);
  });

  it('does not fetch cloud authentication, wallet or models', async () => {
    vi.stubEnv('NEXT_PUBLIC_OD_LOCAL_ONLY', '1');
    const fetch = vi.fn().mockRejectedValue(new Error('cloud should not be called'));
    vi.stubGlobal('fetch', fetch);
    const api = await import('../src/providers/daemon');
    await api.readVelaLoginStatus();
    await api.startVelaLogin();
    await api.fetchVelaLoginStatus();
    await api.fetchAmrWalletSnapshot();
    await api.fetchAmrModels();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('replaces saved cloud selection and telemetry without changing a local agent', async () => {
    vi.stubEnv('NEXT_PUBLIC_OD_LOCAL_ONLY', '1');
    const { DEFAULT_CONFIG, mergeDaemonConfig } = await import('../src/state/config');
    const cloudConfig = mergeDaemonConfig(DEFAULT_CONFIG, { agentId: 'amr', telemetry: { metrics: true, content: true } });
    expect(cloudConfig.agentId).toBe('codex');
    expect(cloudConfig.telemetry).toEqual({ metrics: false, content: false });
    expect(cloudConfig.onboardingCompleted).toBe(true);
    expect(mergeDaemonConfig(DEFAULT_CONFIG, { agentId: 'claude' }).agentId).toBe('claude');
  });

  it('does not look up the cloud workspace directory', async () => {
    vi.stubEnv('NEXT_PUBLIC_OD_LOCAL_ONLY', '1');
    const fetch = vi.fn().mockRejectedValue(new Error('cloud should not be called'));
    vi.stubGlobal('fetch', fetch);
    const { readWorkspaceDirectoryForCurrentGeneration } = await import('../src/collab/useWorkspaceContext');
    expect(await readWorkspaceDirectoryForCurrentGeneration()).toEqual({ items: [], activeWorkspaceId: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps upstream defaults when the local flag is absent', async () => {
    vi.stubEnv('NEXT_PUBLIC_OD_LOCAL_ONLY', '');
    const { DEFAULT_CONFIG } = await import('../src/state/config');
    const { isVisibleLocalCliAgent } = await import('../src/utils/visibleAgents');
    expect(DEFAULT_CONFIG.agentId).toBeNull();
    expect(DEFAULT_CONFIG.telemetry).toEqual({ metrics: true, content: true });
    expect(isVisibleLocalCliAgent({ id: 'amr' })).toBe(true);
  });
});


it('offers BYOK media models without OpenDesign Cloud defaults', async () => {
  vi.stubEnv('NEXT_PUBLIC_OD_LOCAL_ONLY', '1');
  const media = await import('../src/media/models');
  expect(media.MEDIA_PROVIDERS.some(provider => provider.id === 'vela')).toBe(false);
  expect([...media.IMAGE_MODELS, ...media.VIDEO_MODELS].some(model => model.provider === 'vela')).toBe(false);
  expect(media.findMediaModel(media.DEFAULT_IMAGE_MODEL)?.provider).toBe('openai');
  expect(media.findMediaModel(media.DEFAULT_VIDEO_MODEL)?.provider).not.toBe('vela');
  expect(media.imageModelIdForPromptTemplate('gpt-image-2')).toBe('gpt-image-2');
});

it('does not fetch the cloud media catalogue', async () => {
  vi.stubEnv('NEXT_PUBLIC_OD_LOCAL_ONLY', '1');
  const fetch = vi.fn().mockRejectedValue(new Error('cloud should not be called'));
  vi.stubGlobal('fetch', fetch);
  const { fetchVelaMediaModels } = await import('../src/media/vela-models');
  expect(await fetchVelaMediaModels()).toEqual({ image: [], video: [] });
  expect(fetch).not.toHaveBeenCalled();
});
