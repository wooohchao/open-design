// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FileViewer } from '../../src/components/FileViewer';
import { resetConsumedActionRequestsForTests } from '../../src/runtime/action-request';
import type { ProjectFile } from '../../src/types';

vi.mock('../../src/runtime/local-only', () => ({ LOCAL_ONLY: true }));

const file: ProjectFile = {
  name: 'index.html', path: 'index.html', type: 'file', size: 100, mtime: 1,
  kind: 'html', mime: 'text/html',
  artifactManifest: { version: 1, kind: 'html', title: 'Page', entry: 'index.html', renderer: 'html', exports: ['html'] },
};
beforeEach(() => {
  resetConsumedActionRequestsForTests();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ deployments: [] })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('opens local export beside the remaining toolbar button while Share is hidden', async () => {
  render(<FileViewer projectId="local-export" projectKind="prototype" file={file} liveHtml="<h1>Local</h1>" />);
  const exportButton = await screen.findByRole('button', { name: 'Export' });
  expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
  fireEvent.click(exportButton);
  expect(screen.queryByRole('menuitem', { name: /Export as standalone HTML/i })).toBeVisible();
  const anchorId = exportButton.getAttribute('data-artifact-anchor');
  expect(anchorId).toBeTruthy();
  expect(document.querySelectorAll('[data-artifact-anchor]')).toHaveLength(1);
  fireEvent.click(exportButton);
  expect(screen.queryByRole('menuitem', { name: /Export as standalone HTML/i })).toBeNull();
});

it('uses the local toolbar anchor for a download request without a card anchor', async () => {
  render(<FileViewer projectId="local-request" projectKind="prototype" file={file} liveHtml="<h1>Local</h1>" downloadRequest={{ nonce: 1 }} />);
  expect(await screen.findByRole('menuitem', { name: /Export as standalone HTML/i })).toBeVisible();
});
