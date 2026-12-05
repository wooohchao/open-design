import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { LocalDirectoriesResponse } from '@open-design/contracts';
import { Button, Dialog, DialogFooter, DialogTitle } from '@open-design/components';
import { I18nProvider, useT } from '../i18n';
import { Icon } from './Icon';
import styles from './BrowserFolderDialog.module.css';

export function BrowserFolderDialog({ onSelect }: { onSelect: (path: string | null) => void }) {
  const t = useT();
  const [requestedPath, setRequestedPath] = useState<string>();
  const [draft, setDraft] = useState('');
  const [listing, setListing] = useState<LocalDirectoriesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    void (async () => {
      try {
        const query = requestedPath === undefined ? '' : '?path=' + encodeURIComponent(requestedPath);
        const response = await fetch('/api/dialog/directories' + query, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('directory is not accessible');
        const next = await response.json() as LocalDirectoriesResponse;
        if (controller.signal.aborted) return;
        setListing(next);
        setDraft(next.path);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [requestedPath, revision]);

  function navigate(path: string) {
    setRequestedPath(path);
    setRevision(value => value + 1);
  }

  return (
    <Dialog as="form" className={styles.dialog} ariaLabelledBy="browser-folder-title"
      onClose={() => onSelect(null)} closeOnEscape
      onSubmit={event => { event.preventDefault(); if (draft.trim()) navigate(draft.trim()); }}>
      <DialogTitle id="browser-folder-title">{t('homeWorkingDir.pick')}</DialogTitle>
      <label className={styles.path}>
        <span>{t('folderBrowser.path')}</span>
        <div className={styles.pathRow}>
          <input autoFocus value={draft} disabled={loading} onChange={event => setDraft(event.target.value)} />
          <Button type="submit" disabled={loading || !draft.trim()}>{t('folderBrowser.open')}</Button>
        </div>
      </label>
      {listing ? <p className={styles.scope}>{t('folderBrowser.scope', { root: listing.root })}</p> : null}
      {error ? <p role="alert">{t('folderBrowser.loadFailed')}</p> : null}
      <Button type="button" className={styles.parent} disabled={loading || !listing?.parent}
        onClick={() => { if (listing?.parent) navigate(listing.parent); }}>{t('folderBrowser.parent')}</Button>
      <div className={styles.directories} aria-busy={loading}>
        {loading ? <p role="status">{t('common.loading')}</p> : listing?.directories.map(directory => (
          <Button key={directory.path} type="button" variant="ghost" className={styles.directory}
            onClick={() => navigate(directory.path)}>
            <Icon name="folder-2" size={18} /><span>{directory.name}</span>
          </Button>
        ))}
        {!loading && !error && listing?.directories.length === 0 ? <p>{t('folderBrowser.empty')}</p> : null}
      </div>
      <DialogFooter>
        <Button type="button" onClick={() => onSelect(null)}>{t('common.cancel')}</Button>
        <Button type="button" variant="primary" data-testid="browser-folder-select"
          disabled={loading || error || !listing || draft.trim() !== listing.path}
          onClick={() => { if (listing) onSelect(listing.path); }}>{t('homeWorkingDir.pick')}</Button>
      </DialogFooter>
    </Dialog>
  );
}

/** Promise adapter shared by existing browser-only folder-picker callers. */
export function openBrowserFolderDialog(): Promise<string | null> {
  return new Promise(resolve => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    let settled = false;
    const finish = (path: string | null) => {
      if (settled) return;
      settled = true;
      resolve(path);
      queueMicrotask(() => { root.unmount(); container.remove(); });
    };
    root.render(<I18nProvider><BrowserFolderDialog onSelect={finish} /></I18nProvider>);
  });
}
