// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { buildWorkspacePermissions, buildWorkspaceSeatSummary, type WorkspaceCollabContext } from '@open-design/contracts';
import { CollabProvider, type CollabContextValue } from '../../src/collab/collab-context';
import { FileViewer } from '../../src/components/FileViewer';
import type { ProjectFile } from '../../src/types';

vi.mock('../../src/runtime/local-only', () => ({ LOCAL_ONLY: true }));
const file: ProjectFile = {
  name: 'index.html', path: 'index.html', type: 'file', size: 100, mtime: 1,
  kind: 'html', mime: 'text/html',
  artifactManifest: { version: 1, kind: 'html', title: 'Local page', entry: 'index.html', renderer: 'html', exports: ['html'] },
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('opens local HTML and its export menu without cloud share, login, collaboration or deployment probes', async () => {
  const request = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ deployments: [] }));
  vi.stubGlobal('fetch', request);
  render(<FileViewer projectId="local-project" projectKind="prototype" file={file} liveHtml="<html><body>Local page</body></html>" />);
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));
  await act(async () => {});
  const cloudRequests = request.mock.calls.map(([input]) => String(input)).filter(url =>
    /share-state|publish-public|integrations\/vela|collab\/status|deployments/.test(url));
  expect(cloudRequests).toEqual([]);
  expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled();
});

it('does not probe cloud publication even if a retained viewer still receives a workspace identity', async () => {
  const workspaceContext: WorkspaceCollabContext = {
    workspaceId: 'old-workspace', workspaceType: 'personal',
    workspaceMemberId: 'old-member', role: 'owner', memberStatus: 'active',
    lifecycleState: 'active', billingState: 'active', planId: null,
    providerMode: 'platform_credits',
    seatSummary: buildWorkspaceSeatSummary({ seatLimit: 1, usedSeats: 1 }),
    permissions: buildWorkspacePermissions({ role: 'owner', lifecycleState: 'active' }),
  };
  const collab: CollabContextValue = {
    workspaceContext, workspaceContextLoading: false, enabled: false,
    member: null, present: [], publishedVersion: null, syncState: null,
    viewerOnly: false, writerAuthority: 'allowed', isOwner: true,
    isEffectiveOwner: true, isSharedNonOwner: false, ownerDisplayName: null,
    ownerRole: null, downloadPending: false, materializationPending: false,
    reportChange: () => {}, requestPublish: () => {}, refreshPresence: () => {}, checkStatusNow: () => {},
  };
  const request = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ deployments: [] }));
  vi.stubGlobal('fetch', request);
  render(<CollabProvider value={collab}><FileViewer projectId="local-project" projectKind="prototype" file={file} liveHtml="<html><body>Local page</body></html>" /></CollabProvider>);
  await act(async () => {});
  expect(request.mock.calls.map(([input]) => String(input)).filter(url => /publish-public/.test(url))).toEqual([]);
});
