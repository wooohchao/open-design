// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { InstalledPluginRecord } from '@open-design/contracts';
import { DEFAULT_CONFIG } from '../src/state/config';
import { PrivacySection } from '../src/components/PrivacySection';
import { PreviewModal } from '../src/components/PreviewModal';
import { PluginCard } from '../src/components/plugins-home/PluginCard';

vi.mock('../src/runtime/local-only', () => ({ LOCAL_ONLY: true }));
vi.mock('../src/analytics/provider', () => ({ useAnalytics: () => ({ track: () => {} }) }));
afterEach(cleanup);

it('keeps local plugin actions while hiding publishing actions', () => {
  const record: InstalledPluginRecord = {
    id: 'local-template', title: 'Local template', version: '1.0.0',
    sourceKind: 'local', source: '/tmp/local-template', trust: 'trusted',
    capabilitiesGranted: ['prompt:inject'],
    manifest: { name: 'local-template', version: '1.0.0', title: 'Local template', od: { kind: 'scenario' } },
    fsPath: '/tmp/local-template', installedAt: 0, updatedAt: 0,
  };
  render(<PluginCard record={record} isActive={false} isPending={false} pendingAny={false}
    isDuplicatePending={false} pendingDuplicateAny={false} isFeatured={false} isSaved={false}
    onSave={() => {}} onUse={() => {}} onOpenDetails={() => {}} onShareAction={() => {}} />);
  expect(screen.queryByTestId('plugins-home-publish-github-local-template')).not.toBeInTheDocument();
  expect(screen.queryByTestId('plugins-home-contribute-open-design-local-template')).not.toBeInTheDocument();
  expect(screen.getByTestId('plugins-home-details-local-template')).toBeInTheDocument();
});


it('keeps template file export without cloud share links', () => {
  render(<PreviewModal title="Local preview" views={[{ id: 'preview', label: 'Preview', html: '<h1>Local</h1>' }]}
    exportTitleFor={() => 'local-preview'} onClose={() => {}}
    shareTarget={{ title: 'Local preview', url: 'https://open-design.ai/templates/local-preview' }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));
  expect(screen.getByRole('menuitem', { name: /PDF/i })).toBeInTheDocument();
  expect(screen.getByRole('menuitem', { name: /HTML/i })).toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: /Copy template link/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: /LinkedIn/i })).not.toBeInTheDocument();
});


it('does not offer cloud telemetry opt-in in local settings', () => {
  render(<PrivacySection cfg={DEFAULT_CONFIG} setCfg={() => {}} />);
  expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
});
