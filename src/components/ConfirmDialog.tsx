import { useRestoreFocus } from "../lib/useRestoreFocus";
import { formatBytes, formatCount } from "../lib/format";
import { Trash2, TriangleAlert } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "./ui/alert-dialog";

interface ConfirmDialogProps {
  count: number;
  bytes: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  count,
  bytes,
  busy,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  useRestoreFocus();

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <AlertDialogContent
        onEscapeKeyDown={(event) => {
          if (busy) {
            event.preventDefault();
            return;
          }
          onCancel();
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <TriangleAlert />
          </AlertDialogMedia>
          <AlertDialogTitle>
            Move {formatCount(count, "photo")} to the Recycle Bin?
          </AlertDialogTitle>
          <AlertDialogDescription>
            This will free up about <strong>{formatBytes(bytes)}</strong>. The files are moved to
            the Windows Recycle Bin, not permanently deleted, so you can restore them later if
            needed.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex items-center justify-between rounded-2xl border border-border/70 bg-muted/40 px-3 py-2 text-sm">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Trash2 className="size-4" />
            {formatCount(count, "file")} selected
          </span>
          <span className="font-medium tabular-nums">{formatBytes(bytes)}</span>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} onClick={onCancel}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={busy}
            className="gap-2"
            onClick={(event) => {
              // Keep the dialog open while the move is in progress.
              event.preventDefault();
              if (!busy) onConfirm();
            }}
          >
            <Trash2 className="size-4" />
            {busy ? "Moving…" : "Move to Recycle Bin"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
