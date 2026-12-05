// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openFolderDialog } from '../../src/providers/registry';
import { openProjectLocationFolderDialog } from '../../src/state/project-locations';

vi.hoisted(() => { vi.resetModules(); });
const mode = vi.hoisted(() => ({ local: true }));
vi.mock('../../src/runtime/local-only', () => ({ get LOCAL_ONLY() { return mode.local; } }));
const listing = { root: '/codes', path: '/codes', parent: null, directories: [{ name: 'projects', path: '/codes/projects' }] };
beforeEach(() => {
  mode.local = true;
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === '/api/dialog/open-folder') return Response.json({ path: '/native' });
    const path = url.searchParams.get('path');
    if (!path || path === '/codes') return Response.json(listing);
    if (path === '/codes/projects') return Response.json({ ...listing, path, parent: '/codes', directories: [] });
    return Response.json({ error: 'not accessible' }, { status: 403 });
  }));
});
afterEach(async () => {
  if (screen.queryByRole('dialog')) {
    fireEvent.keyDown(document, { key: 'Escape' });
    await act(async () => {});
  }
  cleanup(); vi.unstubAllGlobals();
});
async function open(pick = openFolderDialog) {
  let result: Promise<string | null>;
  await act(async () => { result = pick(); });
  await screen.findByRole('button', { name: 'projects' });
  return { result: result! };
}
it('selects a daemon-visible directory without calling the native dialog', async () => {
  const { result } = await open();
  fireEvent.click(screen.getByTestId('browser-folder-select'));
  await expect(result).resolves.toBe('/codes');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes('/open-folder'))).toBe(false);
});
it('navigates into a directory and back without selecting it early', async () => {
  const { result } = await open();
  fireEvent.click(screen.getByRole('button', { name: 'projects' }));
  await screen.findByText('No subfolders');
  expect(screen.getByRole('textbox')).toHaveValue('/codes/projects');
  fireEvent.click(screen.getByRole('button', { name: 'Parent folder' }));
  await screen.findByRole('button', { name: 'projects' });
  fireEvent.click(screen.getByTestId('browser-folder-select'));
  await expect(result).resolves.toBe('/codes');
});
it('validates a typed path and leaves a rejected path open for correction', async () => {
  const { result } = await open();
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: '/outside' } });
  expect(screen.getByTestId('browser-folder-select')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  await screen.findByRole('alert');
  expect(screen.getByTestId('browser-folder-select')).toBeDisabled();
  fireEvent.change(input, { target: { value: '/codes/projects' } });
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  await screen.findByText('No subfolders');
  fireEvent.click(screen.getByTestId('browser-folder-select'));
  await expect(result).resolves.toBe('/codes/projects');
});
it('resolves cancellation without changing the selected directory', async () => {
  const { result } = await open();
  fireEvent.keyDown(document, { key: 'Escape' });
  await expect(result).resolves.toBeNull();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
it('uses the same browser picker for project-location settings', async () => {
  const { result } = await open(openProjectLocationFolderDialog);
  fireEvent.click(screen.getByTestId('browser-folder-select'));
  await expect(result).resolves.toBe('/codes');
});
it('retains native folder selection outside the private local build', async () => {
  mode.local = false;
  await expect(openFolderDialog()).resolves.toBe('/native');
  await expect(openProjectLocationFolderDialog()).resolves.toBe('/native');
  expect(screen.queryByRole('dialog')).toBeNull();
});
it.each(['zh-CN', 'ar'])('uses the current %s UI language', async locale => {
  localStorage.setItem('open-design:locale', locale);
  localStorage.setItem('open-design:locale-source', 'manual');
  const { result } = await open();
  expect(document.documentElement.lang).toBe(locale);
  expect(document.documentElement.dir).toBe(locale === 'ar' ? 'rtl' : 'ltr');
  expect(screen.getByTestId('browser-folder-select').textContent).not.toBe('Choose folder');
  fireEvent.click(screen.getByTestId('browser-folder-select'));
  await expect(result).resolves.toBe('/codes');
});
