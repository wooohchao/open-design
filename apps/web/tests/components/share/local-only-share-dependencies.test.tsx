// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { activeFileSharesBeforeDelete } from '../../../src/components/project-actions/activeFileSharesBeforeDelete';
import { useProjectShareHistoryState } from '../../../src/components/share/useProjectShareHistory';
import { useShareGuideAppUserId } from '../../../src/components/share/useShareGuideAppUserId';
import { useCommentSyncState } from '../../../src/components/share/useCommentSyncState';
import { AMR_LOGIN_STATUS_EVENT } from '../../../src/components/amrLoginPolling';

const mode = vi.hoisted(() => ({ local: true }));
vi.mock('../../../src/runtime/local-only', () => ({ get LOCAL_ONLY() { return mode.local; } }));
const request = vi.fn<typeof fetch>();
beforeEach(() => {
  mode.local = true;
  request.mockReset().mockImplementation(async () => Response.json({}));
  vi.stubGlobal('fetch', request);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('allows local HTML deletion without a workspace identity or share-state request', async () => {
  await expect(activeFileSharesBeforeDelete('local-project', ['index.html', 'notes.md'], null)).resolves.toBe(0);
  expect(request).not.toHaveBeenCalled();
});

it('retains the cloud identity requirement for HTML deletion outside local-only mode', async () => {
  mode.local = false;
  await expect(activeFileSharesBeforeDelete('local-project', ['index.html'], null)).rejects.toThrow('workspace identity unavailable');
  expect(request).not.toHaveBeenCalled();
});

it('leaves local share history idle across focus and login events without requesting cloud history', async () => {
  const { result } = renderHook(() => useProjectShareHistoryState('local-project', null, 'index.html'));
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event(AMR_LOGIN_STATUS_EVENT));
  });
  expect(result.current).toEqual({ history: null, status: 'idle' });
  expect(request).not.toHaveBeenCalled();
});

it('does not read a cloud account for the disabled local export share guide', async () => {
  const { result } = renderHook(useShareGuideAppUserId);
  await act(async () => { window.dispatchEvent(new Event(AMR_LOGIN_STATUS_EVENT)); });
  expect(result.current).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it('does not query cloud comment synchronization from a local comment panel', async () => {
  const { result } = renderHook(() => useCommentSyncState('local-project', null, { filePath: 'index.html' }));
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event(AMR_LOGIN_STATUS_EVENT));
  });
  expect(result.current).toBeNull();
  expect(request).not.toHaveBeenCalled();
});
