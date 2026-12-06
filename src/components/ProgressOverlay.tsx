import type { ScanProgress } from "../types";
import { useRestoreFocus } from "../lib/useRestoreFocus";
import { formatCount } from "../lib/format";
import { Sparkles, X } from "lucide-react";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Progress } from "./ui/progress";

interface ProgressOverlayProps {
  progress: ScanProgress;
  onCancel: () => void;
}

export function ProgressOverlay({ progress, onCancel }: ProgressOverlayProps) {
  useRestoreFocus();

  const hasTotal = progress.total > 0;
  const percent = hasTotal
    ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
    : 0;

  return (
    <Dialog open onOpenChange={() => undefined}>
      <DialogContent
        showCloseButton={false}
        className="max-w-md"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader className="items-center text-center">
          <span className="mb-2 grid size-14 place-items-center rounded-full bg-brand/15 text-brand">
            <Sparkles className="size-6" />
          </span>
          <DialogTitle className="text-lg">Scanning locally</DialogTitle>
          <DialogDescription>{progress.phase}</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Progress
            value={hasTotal ? percent : null}
            aria-label="Scan progress"
            className={hasTotal ? "" : "animate-pulse"}
          />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {hasTotal
                ? `${formatCount(progress.processed, "photo")} of ${formatCount(
                    progress.total,
                    "photo",
                  )}`
                : "Looking through your folders…"}
            </span>
            <span className="tabular-nums">
              {hasTotal ? `${percent}%` : "Please wait"}
            </span>
          </div>
        </div>

        <DialogFooter className="sm:justify-center">
          <Button variant="ghost" size="sm" onClick={onCancel} className="gap-1.5">
            <X className="size-3.5" />
            Cancel scan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
