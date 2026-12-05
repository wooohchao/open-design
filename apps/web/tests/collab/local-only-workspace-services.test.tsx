// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTeamProjects, useWorkspaceBillingResponse, useWorkspaceContext } from '../../src/collab/useWorkspaceContext';
import { projectIsSharedWithWorkspace } from '../../src/collab/project-shared-status';
import { useCollab } from '../../src/collab/useCollab';
import { useWorkspaceInvalidation } from '../../src/collab/workspace-events';
import { workspaceContextFixture } from '../helpers/workspace-context';

vi.hoisted(() => { vi.resetModules(); });
vi.mock('../../src/runtime/local-only', () => ({ LOCAL_ONLY: true }));
const context = workspaceContextFixture({ workspaceId: 'old-team', workspaceMemberId: 'old-member' });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

it('does not keep workspace or billing pollers alive in a local shell', async () => {
  const interval = vi.spyOn(globalThis, 'setInterval');
  renderHook(() => { useWorkspaceContext(); useTeamProjects(); useWorkspaceBillingResponse(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(fetch).not.toHaveBeenCalled();
  expect(interval).not.toHaveBeenCalled();
});

it('does not declare cloud billing interests for a retained project identity', async () => {
  const { result } = renderHook(() => useWorkspaceBillingResponse({ context, revision: 0 }));
  await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
  expect(result.current).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it('does not open workspace event streams even with a retained identity', () => {
  const eventSource = vi.fn(function () { return { addEventListener: vi.fn(), removeEventListener: vi.fn(), close: vi.fn() }; });
  vi.stubGlobal('EventSource', eventSource);
  const { result } = renderHook(() => useWorkspaceInvalidation({}, { workspaceContext: context }));
  expect(result.current.connected).toBe(false);
  expect(eventSource).not.toHaveBeenCalled();
});

it('does not query project sharing or run collaboration with a retained identity', async () => {
  await expect(projectIsSharedWithWorkspace('local-project', null)).resolves.toBe(false);
  await expect(projectIsSharedWithWorkspace('local-project', context, { event: new Event('change') })).resolves.toBe(false);
  renderHook(() => useCollab({ projectId: 'local-project', member: { memberId: 'old-member', name: 'Owner' }, workspaceContext: context }));
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(fetch).not.toHaveBeenCalled();
});
