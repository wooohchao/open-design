// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProjectDeleteConfirmDialog } from '../../src/components/project-actions/ProjectDeleteConfirmDialog';
import { useProjectDeleteFlow } from '../../src/components/project-actions/useProjectDeleteFlow';
import { useBatchProjectShareCount } from '../../src/components/project-actions/useBatchProjectShareCount';
import type { Project } from '../../src/types';

const mode = vi.hoisted(() => ({ local: true }));
vi.mock('../../src/runtime/local-only', () => ({ get LOCAL_ONLY() { return mode.local; } }));
const project: Project = { id: 'local-project', name: 'Local project', skillId: null, designSystemId: null, createdAt: 1, updatedAt: 1 };
const remove = vi.fn(async () => true);
const request = vi.fn<typeof fetch>();
function Harness() {
  const flow = useProjectDeleteFlow({ onDelete: remove, analyticsPage: 'home', workspaceContext: null });
  return <><button onClick={() => flow.request(project)}>Request delete</button>{flow.target ? <ProjectDeleteConfirmDialog projectName={flow.target.name} activeShareCount={flow.activeShareCount} shareReadStatus={flow.shareReadStatus} pending={flow.pending} failed={flow.failed} onCancel={flow.cancel} onConfirm={() => void flow.commit()} /> : null}</>;
}
beforeEach(() => { mode.local = true; remove.mockClear(); request.mockReset(); vi.stubGlobal('fetch', request); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('confirms and deletes a local project without a cloud workspace or share request', async () => {
  render(<Harness />);
  fireEvent.click(screen.getByText('Request delete'));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByTestId('project-delete-confirm-accept')).toBeEnabled();
  fireEvent.click(screen.getByTestId('project-delete-confirm-accept'));
  await waitFor(() => expect(remove).toHaveBeenCalledExactlyOnceWith('local-project'));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(request).not.toHaveBeenCalled();
});

it('keeps local cancellation non-destructive', () => {
  render(<Harness />);
  fireEvent.click(screen.getByText('Request delete'));
  fireEvent.click(screen.getByTestId('project-delete-confirm-cancel'));
  expect(remove).not.toHaveBeenCalled();
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it('allows local batch confirmation without querying cloud share history', () => {
  const { result } = renderHook(() => useBatchProjectShareCount(['first', 'second'], null));
  expect(result.current).toMatchObject({ count: 0, pending: false, failed: false });
  expect(result.current.generation).not.toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it('retains the missing-workspace block outside local-only mode', () => {
  mode.local = false;
  render(<Harness />);
  fireEvent.click(screen.getByText('Request delete'));
  expect(screen.getByRole('alert')).toBeVisible();
  expect(screen.getByTestId('project-delete-confirm-accept')).toBeDisabled();
  fireEvent.click(screen.getByTestId('project-delete-confirm-accept'));
  expect(remove).not.toHaveBeenCalled();
});
