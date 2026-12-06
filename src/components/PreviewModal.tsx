import type { Photo } from "../types";
import { useRestoreFocus } from "../lib/useRestoreFocus";
import {
  formatBytes,
  formatDateTime,
  formatDimensions,
  shortPath,
} from "../lib/format";
import { ArrowUpRight, FolderOpen, ShieldCheck } from "lucide-react";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";

interface PreviewModalProps {
  photo: Photo;
  onClose: () => void;
  onOpenOriginal: (photo: Photo) => void;
  onShowInFolder: (photo: Photo) => void;
}

export function PreviewModal({
  photo,
  onClose,
  onOpenOriginal,
  onShowInFolder,
}: PreviewModalProps) {
  useRestoreFocus();

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] max-w-4xl gap-0 overflow-y-auto p-0 sm:max-w-4xl"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <div className="grid md:grid-cols-[1.5fr_1fr]">
          <div className="relative flex min-h-[240px] items-center justify-center bg-muted/50 md:min-h-[460px]">
            <img
              src={photo.thumbUrl}
              alt={photo.name}
              draggable={false}
              className="h-full max-h-[70vh] w-full object-contain"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-5 p-6">
            <DialogHeader>
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="gap-1">
                  <ShieldCheck className="size-3" />
                  Quality {photo.qualityScore.toFixed(0)}
                </Badge>
              </div>
              <DialogTitle className="break-all text-lg leading-snug">
                {photo.name}
              </DialogTitle>
              <DialogDescription className="break-all">
                {shortPath(photo.path, 72)}
              </DialogDescription>
            </DialogHeader>

            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Dimensions</dt>
                <dd className="mt-0.5 font-medium">
                  {formatDimensions(photo.width, photo.height)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">File size</dt>
                <dd className="mt-0.5 font-medium">{formatBytes(photo.size)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Date taken</dt>
                <dd className="mt-0.5 font-medium">{formatDateTime(photo.takenAt)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Sharpness</dt>
                <dd className="mt-0.5 font-medium tabular-nums">
                  {photo.sharpness.toFixed(0)}
                </dd>
              </div>
              <div className="col-span-2 min-w-0">
                <dt className="text-xs text-muted-foreground">Location</dt>
                <dd className="mt-0.5 break-all font-medium" title={photo.path}>
                  {shortPath(photo.path, 82)}
                </dd>
              </div>
              {photo.sha256 && (
                <div className="col-span-2 min-w-0">
                  <dt className="text-xs text-muted-foreground">
                    Exact-match fingerprint
                  </dt>
                  <dd className="mt-0.5 break-all font-mono text-xs">
                    {photo.sha256.slice(0, 32)}…
                  </dd>
                </div>
              )}
            </dl>

            <DialogFooter className="mt-auto sm:justify-start">
              <Button
                variant="secondary"
                onClick={() => onOpenOriginal(photo)}
                className="gap-2"
              >
                <ArrowUpRight className="size-4" />
                Open original
              </Button>
              <Button
                variant="outline"
                onClick={() => onShowInFolder(photo)}
                className="gap-2"
              >
                <FolderOpen className="size-4" />
                Show in folder
              </Button>
            </DialogFooter>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
