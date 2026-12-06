import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Images,
  Layers,
  ScanSearch,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { DuplicateGroup, Photo, ScanProgress, ScanResult } from './types';
import { formatBytes, formatCount, shortPath } from './lib/format';
import { cn } from './lib/utils';
import { LogoMark } from './components/Icons';
import { GroupCard } from './components/GroupCard';
import { ProgressOverlay } from './components/ProgressOverlay';
import { PreviewModal } from './components/PreviewModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Card, CardContent } from './components/ui/card';
import { Slider } from './components/ui/slider';
import { Tabs, TabsList, TabsTrigger } from './components/ui/tabs';
import { Toaster } from './components/ui/sonner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './components/ui/tooltip';

type Filter = 'all' | 'exact' | 'similar';
type ToastTone = 'default' | 'error';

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
  const regroupRequest = useRef(0);
  const didAutoScan = useRef(false);

  const showToast = useCallback((message: string, tone: ToastTone = 'default') => {
    if (tone === 'error') {
      toast.error(message);
    } else {
      toast.success(message);
    }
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
    <div className="relative flex min-h-screen flex-col bg-background">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[28rem] bg-[radial-gradient(50rem_28rem_at_18%_-10%,color-mix(in_oklch,var(--brand)_12%,transparent),transparent),radial-gradient(42rem_24rem_at_88%_-6%,color-mix(in_oklch,var(--ring)_12%,transparent),transparent)]"
      />

      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-2xl bg-brand text-brand-foreground shadow-sm">
              <LogoMark width={20} height={20} />
            </span>
            <div className="leading-tight">
              <p className="text-sm font-semibold tracking-tight">Duplic</p>
              <p className="text-[11px] text-muted-foreground">Local photo cleanup</p>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            {state && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <div
                    tabIndex={0}
                    aria-label={`Scanned folder: ${state.root}`}
                    className="hidden min-w-0 items-center gap-2 rounded-full border border-border/70 bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 sm:flex"
                  >
                    <FolderOpen className="size-3.5 shrink-0" />
                    <span className="truncate">{shortPath(state.root, 44)}</span>
                  </div>
                </TooltipTrigger>
                <TooltipContent className="max-w-sm break-all">{state.root}</TooltipContent>
              </Tooltip>
            )}

            <Button
              onClick={handleChooseFolder}
              disabled={scanning}
              className="gap-2"
            >
              <FolderOpen className="size-4" />
              <span className="hidden sm:inline">
                {state ? 'Scan another folder' : 'Choose a folder'}
              </span>
              <span className="sm:hidden">Scan</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-5 pb-36 pt-8">
        {!state ? (
          <EmptyState onChoose={handleChooseFolder} />
        ) : (
          <>
            <section className="mb-6">
              <Badge
                variant="outline"
                className="gap-1.5 border-brand/30 bg-brand/10 text-brand"
              >
                <Sparkles className="size-3.5" />
                Scan complete
              </Badge>
              <h1 className="mt-3 max-w-3xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                {state.groups.length > 0
                  ? 'A cleaner photo library is a few clicks away.'
                  : 'No duplicates found. Your library is already tidy.'}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                {state.groups.length > 0
                  ? 'Review each group, keep the best shot, and send the rest to the Recycle Bin.'
                  : 'Duplic compared every photo locally. Nothing is uploaded anywhere.'}
              </p>
            </section>

            <section className="mb-6 grid gap-3 sm:grid-cols-3">
              <StatCard
                icon={<Images className="size-4" />}
                label="Photos scanned"
                value={state.items.length.toLocaleString()}
                note={formatBytes(state.totalBytes)}
              />
              <StatCard
                icon={<Copy className="size-4" />}
                label="Duplicate groups"
                value={state.groups.length.toLocaleString()}
                note={`${exactGroupCount} exact · ${similarGroupCount} similar`}
              />
              <StatCard
                icon={<HardDrive className="size-4" />}
                label="Space reclaimable"
                value={formatBytes(totalReclaimable)}
                note={
                  state.errors.length > 0
                    ? `${state.errors.length} files skipped`
                    : 'Safe to review'
                }
                accent
              />
            </section>

            <section className="mb-6">
              <Card size="sm">
                <CardContent className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <Tabs
                    value={filter}
                    onValueChange={(value) => setFilter(value as Filter)}
                  >
                    <TabsList>
                      <TabsTrigger value="all" className="gap-2">
                        All groups
                        <Badge variant="secondary" className="tabular-nums">
                          {state.groups.length}
                        </Badge>
                      </TabsTrigger>
                      <TabsTrigger value="exact" className="gap-2">
                        Exact
                        <Badge variant="secondary" className="tabular-nums">
                          {exactGroupCount}
                        </Badge>
                      </TabsTrigger>
                      <TabsTrigger value="similar" className="gap-2">
                        Similar
                        <Badge variant="secondary" className="tabular-nums">
                          {similarGroupCount}
                        </Badge>
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>

                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                    <div className="w-full sm:w-60">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="flex items-center gap-1.5 text-xs font-medium">
                          <SlidersHorizontal className="size-3.5 text-muted-foreground" />
                          Match sensitivity
                        </span>
                        <Badge variant="secondary" className="tabular-nums">
                          {threshold}
                        </Badge>
                      </div>
                      <Slider
                        value={[threshold]}
                        min={2}
                        max={20}
                        step={1}
                        onValueChange={([value]) => setThreshold(value)}
                        aria-label="Match sensitivity"
                      />
                      <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
                        <span>Strict</span>
                        <span>{regrouping ? 'Updating…' : 'Loose'}</span>
                      </div>
                    </div>

                    <Button
                      variant="secondary"
                      onClick={handleSelectAllVisible}
                      disabled={visibleGroups.length === 0}
                      className="gap-2"
                    >
                      <Check className="size-4" />
                      Select duplicates
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </section>

            <section className="space-y-4">
              {visibleGroups.length === 0 ? (
                <NoResults
                  filter={filter}
                  hasGroups={state.groups.length > 0}
                  onShowAll={() => setFilter('all')}
                />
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
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-4">
          <div
            className={cn(
              'mx-auto flex w-full max-w-3xl flex-col gap-3 rounded-4xl border bg-popover/95 p-3 shadow-2xl backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between',
              fullySelectedGroups.length > 0
                ? 'border-destructive/40'
                : 'border-border/70'
            )}
          >
            <div className="flex min-w-0 items-center gap-2 px-2">
              {fullySelectedGroups.length > 0 ? (
                <p className="flex items-center gap-2 text-sm text-destructive">
                  <AlertTriangle className="size-4 shrink-0" />
                  Keep at least one photo in every group before deleting.
                </p>
              ) : (
                <>
                  <span className="text-sm font-medium">
                    {formatCount(selectedPhotos.length, 'photo')} selected
                  </span>
                  <Badge variant="secondary">{formatBytes(selectedBytes)}</Badge>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={handleClearSelection}>
                Clear
              </Button>
              <Button
                variant="destructive"
                onClick={handleRequestTrash}
                disabled={fullySelectedGroups.length > 0}
                className="gap-2"
              >
                <Trash2 className="size-4" />
                Move to Recycle Bin
              </Button>
            </div>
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

      <Toaster theme="dark" position="bottom-right" />
    </div>
  );
}

function EmptyState({ onChoose }: { onChoose: () => void }) {
  const features = [
    {
      icon: <Copy className="size-4" />,
      title: 'Exact duplicates',
      description: 'Byte-for-byte matches found with SHA-256.',
    },
    {
      icon: <Layers className="size-4" />,
      title: 'Near duplicates',
      description: 'Resized and re-saved photos caught too.',
    },
    {
      icon: <ShieldCheck className="size-4" />,
      title: 'Recycle Bin safe',
      description: 'Nothing is permanently deleted.',
    },
  ];

  return (
    <section className="mx-auto flex max-w-3xl flex-col items-center py-6 text-center sm:py-8">
      <div className="relative mb-6 h-32 w-52" aria-hidden="true">
        <div className="absolute left-10 top-1 h-26 w-38 -rotate-6 rounded-3xl border border-border/70 bg-card shadow-xl" />
        <div className="absolute left-5 top-3 h-26 w-38 rotate-3 rounded-3xl border border-border/70 bg-card shadow-xl" />
        <div className="absolute left-1 top-6 grid h-26 w-38 place-items-center rounded-3xl border border-brand/40 bg-brand/10 shadow-2xl">
          <div className="grid size-12 place-items-center rounded-2xl bg-brand text-brand-foreground shadow-lg">
            <Check className="size-6" strokeWidth={2.4} />
          </div>
        </div>
      </div>

      <Badge variant="outline" className="gap-1.5 border-brand/30 bg-brand/10 text-brand">
        <ShieldCheck className="size-3.5" />
        Private by design
      </Badge>

      <h1 className="mt-3 max-w-2xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
        Find the photos you don&apos;t need.
      </h1>
      <p className="mt-3 max-w-xl text-pretty text-sm leading-6 text-muted-foreground">
        Scan a folder of photos, review exact and near-duplicates side by side, and move the extra
        copies to the Recycle Bin. Everything happens on your PC.
      </p>

      <Button size="lg" className="mt-6 gap-2" onClick={onChoose}>
        <FolderOpen className="size-4" />
        Choose a photo folder
      </Button>

      <div className="mt-8 grid w-full gap-3 sm:grid-cols-3">
        {features.map((feature) => (
          <Card key={feature.title} size="sm">
            <CardContent className="flex flex-col items-start gap-2 text-left">
              <span className="grid size-8 place-items-center rounded-xl bg-brand/15 text-brand">
                {feature.icon}
              </span>
              <span className="text-sm font-medium">{feature.title}</span>
              <span className="text-xs leading-5 text-muted-foreground">
                {feature.description}
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      <p className="mt-8 flex items-center gap-2 text-xs text-muted-foreground">
        <ScanSearch className="size-3.5" />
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
    <Card size="sm" className={cn('relative overflow-hidden', accent && 'ring-brand/25')}>
      <CardContent className="flex items-start gap-3">
        <span
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-2xl bg-muted text-muted-foreground',
            accent && 'bg-brand/15 text-brand'
          )}
        >
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{note}</p>
        </div>
      </CardContent>
    </Card>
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
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
            <Check className="size-6" />
          </span>
          <h2 className="text-lg font-semibold tracking-tight">No duplicates found</h2>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            Duplic couldn&apos;t find any matching photos at this sensitivity. Try moving the slider
            toward &ldquo;Loose&rdquo; to catch more near-duplicates.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
          <ImageIcon className="size-6" />
        </span>
        <h2 className="text-lg font-semibold tracking-tight">
          No {filter === 'exact' ? 'exact' : 'similar'} groups
        </h2>
        <p className="max-w-md text-sm leading-6 text-muted-foreground">
          There are other duplicate groups in this scan.
        </p>
        <Button variant="secondary" onClick={onShowAll}>
          Show all groups
        </Button>
      </CardContent>
    </Card>
  );
}

export default App;
