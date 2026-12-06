import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { DuplicateGroup, Photo, ScanProgress, ScanResult } from './types';
import { formatBytes, formatCount, shortPath } from './lib/format';
import {
  CheckIcon,
  CopyIcon,
  FolderIcon,
  ImageIcon,
  LayersIcon,
  LogoMark,
  ShieldIcon,
  SlidersIcon,
  SparkleIcon,
  TrashIcon,
  WarningIcon,
} from './components/Icons';
import { GroupCard } from './components/GroupCard';
import { ProgressOverlay } from './components/ProgressOverlay';
import { PreviewModal } from './components/PreviewModal';
import { ConfirmDialog } from './components/ConfirmDialog';

type Filter = 'all' | 'exact' | 'similar';
type Toast = { message: string; tone: 'default' | 'error' };

function App() {
  const [state, setState] = useState<ScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [threshold, setThreshold] = useState(10);
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewPhoto, setPreviewPhoto] = useState<Photo | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [regrouping, setRegrouping] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const regroupRequest = useRef(0);
  const didAutoScan = useRef(false);

  const showToast = useCallback((message: string, tone: Toast['tone'] = 'default') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    const api = window.duplic;
    if (!api) return;

    let mounted = true;

    api
      .getState()
      .then((savedState) => {
        if (mounted && savedState) {
          setState(savedState);
          setThreshold(savedState.threshold);
        }
      })
      .catch(() => {
        // A fresh install simply has no previous scan.
      });

    const unsubscribe = api.onProgress((nextProgress) => {
      setProgress(nextProgress);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!state || scanning) return;
    if (threshold === state.threshold) return;

    const timer = window.setTimeout(async () => {
      const requestId = ++regroupRequest.current;
      setRegrouping(true);

      try {
        const nextState = await window.duplic.regroup(threshold);
        if (nextState && requestId === regroupRequest.current) {
          setState(nextState);
          // Only photos that still belong to a duplicate group can be deleted.
          // A stricter threshold may remove a selected photo from every group.
          const validIds = new Set(
            nextState.groups.flatMap((group) => group.members.map((member) => member.id))
          );
          setSelectedIds((previous) => {
            const next = new Set<string>();
            for (const id of previous) {
              if (validIds.has(id)) next.add(id);
            }
            return next;
          });
        }
      } catch {
        showToast('Could not update the duplicate groups.', 'error');
      } finally {
        if (requestId === regroupRequest.current) {
          setRegrouping(false);
        }
      }
    }, 280);

    return () => window.clearTimeout(timer);
  }, [threshold, state, scanning, showToast]);

  const visibleGroups = useMemo(() => {
    if (!state) return [];
    if (filter === 'all') return state.groups;
    return state.groups.filter((group) => group.kind === filter);
  }, [state, filter]);

  const selectedPhotos = useMemo(() => {
    if (!state) return [];
    return state.items.filter((item) => selectedIds.has(item.id));
  }, [state, selectedIds]);

  const selectedBytes = useMemo(
    () => selectedPhotos.reduce((sum, photo) => sum + photo.size, 0),
    [selectedPhotos]
  );

  const fullySelectedGroups = useMemo(() => {
    if (!state) return [];
    return state.groups.filter((group) =>
      group.members.every((member) => selectedIds.has(member.id))
    );
  }, [state, selectedIds]);

  const totalReclaimable = useMemo(
    () => (state ? state.groups.reduce((sum, group) => sum + group.reclaimableBytes, 0) : 0),
    [state]
  );

  const exactGroupCount = state ? state.groups.filter((group) => group.kind === 'exact').length : 0;
  const similarGroupCount = state
    ? state.groups.filter((group) => group.kind === 'similar').length
    : 0;

  const startScan = useCallback(
    async (folder: string) => {
      regroupRequest.current += 1;
      setScanning(true);
      setProgress({ phase: 'Finding photos', processed: 0, total: 0 });
      setFilter('all');

      try {
        const result = await window.duplic.scanFolder(folder, threshold);

        if ('cancelled' in result) {
          showToast('Scan cancelled. Your previous results are still here.');
          return;
        }

        setState(result);
        setThreshold(result.threshold);
        setSelectedIds(new Set());

        if (result.items.length === 0) {
          showToast('No supported images were found in that folder.', 'error');
        } else if (result.errors.length > 0) {
          showToast(
            `Scanned ${formatCount(result.items.length, 'photo')}. ${formatCount(
              result.errors.length,
              'file'
            )} could not be read.`
          );
        } else {
          showToast(`Scanned ${formatCount(result.items.length, 'photo')}.`);
        }
      } catch (error) {
        showToast(
          error instanceof Error ? error.message : 'Something went wrong while scanning.',
          'error'
        );
      } finally {
        setScanning(false);
        setProgress(null);
      }
    },
    [threshold, showToast]
  );

  const handleChooseFolder = useCallback(async () => {
    if (scanning) return;

    const folder = await window.duplic.selectFolder();
    if (folder) await startScan(folder);
  }, [scanning, startScan]);

  useEffect(() => {
    if (didAutoScan.current) return;

    const folder = new URLSearchParams(window.location.search).get('folder');
    if (!folder) return;

    didAutoScan.current = true;
    void startScan(folder);
  }, [startScan]);

  const handleCancelScan = useCallback(async () => {
    await window.duplic.cancelScan();
    showToast('Cancelling scan…');
  }, [showToast]);

  const handleTogglePhoto = useCallback((photoId: string) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(photoId)) next.delete(photoId);
      else next.add(photoId);
      return next;
    });
  }, []);

  const handleSelectDuplicates = useCallback((group: DuplicateGroup) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      for (const member of group.members) {
        if (member.id !== group.recommendedId) next.add(member.id);
      }
      return next;
    });
  }, []);

  const handleClearGroup = useCallback((group: DuplicateGroup) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      for (const member of group.members) next.delete(member.id);
      return next;
    });
  }, []);

  const handleSelectAllVisible = useCallback(() => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      for (const group of visibleGroups) {
        for (const member of group.members) {
          if (member.id !== group.recommendedId) next.add(member.id);
        }
      }
      return next;
    });
  }, [visibleGroups]);

  const handleClearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const handleRequestTrash = useCallback(() => {
    if (selectedPhotos.length === 0) return;

    if (fullySelectedGroups.length > 0) {
      showToast('Keep at least one photo in every group before deleting.', 'error');
      return;
    }

    setConfirmOpen(true);
  }, [fullySelectedGroups.length, selectedPhotos.length, showToast]);

  const handleConfirmTrash = useCallback(async () => {
    if (selectedPhotos.length === 0 || trashing) return;

    regroupRequest.current += 1;
    setTrashing(true);

    try {
      const result = await window.duplic.trashFiles(selectedPhotos.map((photo) => photo.path));

      if (result.state) setState(result.state);
      setSelectedIds(new Set());
      setPreviewPhoto(null);
      setConfirmOpen(false);

      if (result.failed.length > 0) {
        showToast(
          `Moved ${formatCount(result.trashed.length, 'photo')} to the Recycle Bin. ${formatCount(
            result.failed.length,
            'file'
          )} could not be moved.`,
          'error'
        );
      } else {
        showToast(
          `Moved ${formatCount(result.trashed.length, 'photo')} to the Recycle Bin.`
        );
      }
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Could not move the selected photos.',
        'error'
      );
    } finally {
      setTrashing(false);
    }
  }, [selectedPhotos, showToast, trashing]);

  const handleOpenOriginal = useCallback(
    async (photo: Photo) => {
      const result = await window.duplic.openOriginal(photo.path);
      if (typeof result === 'string') {
        showToast(result, 'error');
      }
    },
    [showToast]
  );

  const handleShowInFolder = useCallback(async (photo: Photo) => {
    await window.duplic.showInFolder(photo.path);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand__mark">
            <LogoMark width={22} height={22} />
          </span>
          <span className="brand__copy">
            <strong>Duplic</strong>
            <span>Local photo cleanup</span>
          </span>
        </div>

        <div className="topbar__right">
          {state && (
            <div className="folder-chip" title={state.root}>
              <FolderIcon width={15} height={15} />
              <span>{shortPath(state.root, 46)}</span>
            </div>
          )}

          <button
            type="button"
            className="button button--primary"
            onClick={handleChooseFolder}
            disabled={scanning}
          >
            <FolderIcon width={16} height={16} />
            {state ? 'Scan another folder' : 'Choose a folder'}
          </button>
        </div>
      </header>

      <main className="main">
        {!state ? (
          <EmptyState onChoose={handleChooseFolder} />
        ) : (
          <>
            <section className="summary">
              <div className="summary__copy">
                <span className="eyebrow">
                  <SparkleIcon width={14} height={14} />
                  Scan complete
                </span>
                <h1>
                  {state.groups.length > 0
                    ? 'A cleaner photo library is a few clicks away.'
                    : 'No duplicates found. Your library is already tidy.'}
                </h1>
                <p>
                  {state.groups.length > 0
                    ? 'Review each group, keep the best shot, and send the rest to the Recycle Bin.'
                    : 'Duplic compared every photo locally. Nothing is uploaded anywhere.'}
                </p>
              </div>

              <div className="stat-grid">
                <StatCard
                  icon={<ImageIcon width={18} height={18} />}
                  label="Photos scanned"
                  value={state.items.length.toLocaleString()}
                  note={formatBytes(state.totalBytes)}
                />
                <StatCard
                  icon={<CopyIcon width={18} height={18} />}
                  label="Duplicate groups"
                  value={state.groups.length.toLocaleString()}
                  note={`${exactGroupCount} exact · ${similarGroupCount} similar`}
                />
                <StatCard
                  icon={<TrashIcon width={18} height={18} />}
                  label="Space reclaimable"
                  value={formatBytes(totalReclaimable)}
                  note={state.errors.length > 0 ? `${state.errors.length} files skipped` : 'Safe to review'}
                  accent
                />
              </div>
            </section>

            <section className="toolbar">
              <div className="filter-tabs" role="tablist" aria-label="Duplicate type">
                <FilterTab
                  active={filter === 'all'}
                  label="All groups"
                  count={state.groups.length}
                  onClick={() => setFilter('all')}
                />
                <FilterTab
                  active={filter === 'exact'}
                  label="Exact"
                  count={exactGroupCount}
                  onClick={() => setFilter('exact')}
                />
                <FilterTab
                  active={filter === 'similar'}
                  label="Similar"
                  count={similarGroupCount}
                  onClick={() => setFilter('similar')}
                />
              </div>

              <div className="toolbar__actions">
                <div className="sensitivity">
                  <div className="sensitivity__label">
                    <SlidersIcon width={14} height={14} />
                    <span>Match sensitivity</span>
                    <strong>{threshold}</strong>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={20}
                    step={1}
                    value={threshold}
                    onChange={(event) => setThreshold(Number(event.target.value))}
                    aria-label="Match sensitivity"
                  />
                  <div className="sensitivity__scale">
                    <span>Strict</span>
                    <span>{regrouping ? 'Updating…' : 'Loose'}</span>
                  </div>
                </div>

                <button
                  type="button"
                  className="button button--soft"
                  onClick={handleSelectAllVisible}
                  disabled={visibleGroups.length === 0}
                >
                  <CheckIcon width={16} height={16} />
                  Select duplicates
                </button>
              </div>
            </section>

            <section className="groups">
              {visibleGroups.length === 0 ? (
                <NoResults filter={filter} hasGroups={state.groups.length > 0} onShowAll={() => setFilter('all')} />
              ) : (
                visibleGroups.map((group) => (
                  <GroupCard
                    key={group.id}
                    group={group}
                    selectedIds={selectedIds}
                    onToggle={handleTogglePhoto}
                    onSelectDuplicates={handleSelectDuplicates}
                    onClearGroup={handleClearGroup}
                    onPreview={setPreviewPhoto}
                  />
                ))
              )}
            </section>
          </>
        )}
      </main>

      {selectedPhotos.length > 0 && (
        <div className={`selection-bar${fullySelectedGroups.length > 0 ? ' selection-bar--warning' : ''}`}>
          <div className="selection-bar__summary">
            {fullySelectedGroups.length > 0 ? (
              <>
                <WarningIcon width={18} height={18} />
                <span>Keep at least one photo in every group before deleting.</span>
              </>
            ) : (
              <>
                <span className="selection-bar__count">
                  {formatCount(selectedPhotos.length, 'photo')} selected
                </span>
                <span className="selection-bar__size">{formatBytes(selectedBytes)}</span>
              </>
            )}
          </div>

          <div className="selection-bar__actions">
            <button type="button" className="button button--ghost" onClick={handleClearSelection}>
              Clear
            </button>
            <button
              type="button"
              className="button button--danger"
              onClick={handleRequestTrash}
              disabled={fullySelectedGroups.length > 0}
            >
              <TrashIcon width={16} height={16} />
              Move to Recycle Bin
            </button>
          </div>
        </div>
      )}

      {scanning && progress && <ProgressOverlay progress={progress} onCancel={handleCancelScan} />}

      {previewPhoto && (
        <PreviewModal
          photo={previewPhoto}
          onClose={() => setPreviewPhoto(null)}
          onOpenOriginal={handleOpenOriginal}
          onShowInFolder={handleShowInFolder}
        />
      )}

      {confirmOpen && (
        <ConfirmDialog
          count={selectedPhotos.length}
          bytes={selectedBytes}
          busy={trashing}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={handleConfirmTrash}
        />
      )}

      {toast && (
        <div className={`toast${toast.tone === 'error' ? ' toast--error' : ''}`} role="status">
          {toast.tone === 'error' ? (
            <WarningIcon width={16} height={16} />
          ) : (
            <CheckIcon width={16} height={16} />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

function EmptyState({ onChoose }: { onChoose: () => void }) {
  return (
    <section className="empty-state">
      <div className="empty-state__visual" aria-hidden="true">
        <div className="photo-stack photo-stack--back">
          <span />
        </div>
        <div className="photo-stack photo-stack--middle">
          <span />
        </div>
        <div className="photo-stack photo-stack--front">
          <div className="photo-stack__sun" />
          <div className="photo-stack__hill photo-stack__hill--one" />
          <div className="photo-stack__hill photo-stack__hill--two" />
          <div className="photo-stack__badge">
            <CheckIcon width={15} height={15} />
          </div>
        </div>
      </div>

      <span className="eyebrow">
        <ShieldIcon width={14} height={14} />
        Private by design
      </span>
      <h1>Find the photos you don't need.</h1>
      <p>
        Scan a folder of photos, review exact and near-duplicates side by side, and move the extra
        copies to the Recycle Bin. Everything happens on your PC.
      </p>

      <button type="button" className="button button--primary button--large" onClick={onChoose}>
        <FolderIcon width={18} height={18} />
        Choose a photo folder
      </button>

      <div className="feature-row">
        <span>
          <CopyIcon width={15} height={15} />
          Exact duplicates
        </span>
        <span>
          <LayersIcon width={15} height={15} />
          Near duplicates
        </span>
        <span>
          <ShieldIcon width={15} height={15} />
          Recycle Bin safe
        </span>
      </div>

      <p className="empty-state__note">
        Built for large libraries — 5,000+ photos supported. No uploads, no cloud, no account.
      </p>
    </section>
  );
}

function StatCard({
  icon,
  label,
  value,
  note,
  accent = false,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  note: string;
  accent?: boolean;
}) {
  return (
    <div className={`stat-card${accent ? ' stat-card--accent' : ''}`}>
      <span className="stat-card__icon">{icon}</span>
      <span className="stat-card__label">{label}</span>
      <strong>{value}</strong>
      <span className="stat-card__note">{note}</span>
    </div>
  );
}

function FilterTab({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={`filter-tab${active ? ' is-active' : ''}`}
      onClick={onClick}
    >
      {label}
      <span>{count}</span>
    </button>
  );
}

function NoResults({
  filter,
  hasGroups,
  onShowAll,
}: {
  filter: Filter;
  hasGroups: boolean;
  onShowAll: () => void;
}) {
  if (!hasGroups) {
    return (
      <div className="no-results">
        <span className="no-results__icon">
          <CheckIcon width={28} height={28} />
        </span>
        <h2>No duplicates found</h2>
        <p>
          Duplic couldn't find any matching photos at this sensitivity. Try moving the slider toward
          “Loose” to catch more near-duplicates.
        </p>
      </div>
    );
  }

  return (
    <div className="no-results">
      <span className="no-results__icon">
        <ImageIcon width={28} height={28} />
      </span>
      <h2>No {filter === 'exact' ? 'exact' : 'similar'} groups</h2>
      <p>There are other duplicate groups in this scan.</p>
      <button type="button" className="button button--soft" onClick={onShowAll}>
        Show all groups
      </button>
    </div>
  );
}

export default App;
