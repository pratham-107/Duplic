import { useEffect, useRef } from "react";
import { useModalFocus } from "../lib/useModalFocus";
import { formatBytes, formatCount } from "../lib/format";
import { TrashIcon, WarningIcon } from "./Icons";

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
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onCancel]);

  return (
    <div
      className="overlay overlay--modal"
      role="presentation"
      onClick={busy ? undefined : onCancel}
    >
      <div
        ref={dialogRef}
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="confirm-dialog__icon">
          <WarningIcon width={24} height={24} />
        </div>

        <span className="eyebrow">Safe deletion</span>
        <h2 id="confirm-title">
          Move {formatCount(count, "photo")} to the Recycle Bin?
        </h2>
        <p>
          This will free up about <strong>{formatBytes(bytes)}</strong>. The
          files are moved to the Windows Recycle Bin, not permanently deleted,
          so you can restore them later if needed.
        </p>

        <div className="confirm-dialog__summary">
          <span>
            <TrashIcon width={16} height={16} />
            {formatCount(count, "file")} selected
          </span>
          <span>{formatBytes(bytes)}</span>
        </div>

        <div className="confirm-dialog__actions">
          <button
            type="button"
            className="button button--ghost"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="button button--danger"
            onClick={onConfirm}
            disabled={busy}
          >
            <TrashIcon width={16} height={16} />
            {busy ? "Moving…" : "Move to Recycle Bin"}
          </button>
        </div>
      </div>
    </div>
  );
}
