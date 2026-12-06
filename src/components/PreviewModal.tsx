import { useEffect, useRef } from "react";
import type { Photo } from "../types";
import { useModalFocus } from "../lib/useModalFocus";
import {
  formatBytes,
  formatDateTime,
  formatDimensions,
  shortPath,
} from "../lib/format";
import {
  ArrowUpRightIcon,
  CloseIcon,
  FolderOpenIcon,
  ShieldIcon,
} from "./Icons";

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
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="overlay overlay--modal"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="preview-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Preview ${photo.name}`}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="icon-button preview-modal__close"
          onClick={onClose}
        >
          <CloseIcon width={18} height={18} />
          <span className="sr-only">Close preview</span>
        </button>

        <div className="preview-modal__image">
          <img src={photo.thumbUrl} alt={photo.name} draggable={false} />
        </div>

        <div className="preview-modal__body">
          <div className="preview-modal__heading">
            <div>
              <span className="eyebrow">Photo details</span>
              <h2>{photo.name}</h2>
            </div>
            <span className="quality-chip">
              <ShieldIcon width={14} height={14} />
              Quality {photo.qualityScore.toFixed(0)}
            </span>
          </div>

          <dl className="details-grid">
            <div>
              <dt>Dimensions</dt>
              <dd>{formatDimensions(photo.width, photo.height)}</dd>
            </div>
            <div>
              <dt>File size</dt>
              <dd>{formatBytes(photo.size)}</dd>
            </div>
            <div>
              <dt>Date taken</dt>
              <dd>{formatDateTime(photo.takenAt)}</dd>
            </div>
            <div>
              <dt>Sharpness</dt>
              <dd>{photo.sharpness.toFixed(0)}</dd>
            </div>
            <div className="details-grid__wide">
              <dt>Location</dt>
              <dd title={photo.path}>{shortPath(photo.path, 82)}</dd>
            </div>
            {photo.sha256 && (
              <div className="details-grid__wide">
                <dt>Exact-match fingerprint</dt>
                <dd className="mono">{photo.sha256.slice(0, 24)}…</dd>
              </div>
            )}
          </dl>

          <div className="preview-modal__actions">
            <button
              type="button"
              className="button button--soft"
              onClick={() => onOpenOriginal(photo)}
            >
              <ArrowUpRightIcon width={16} height={16} />
              Open original
            </button>
            <button
              type="button"
              className="button button--ghost"
              onClick={() => onShowInFolder(photo)}
            >
              <FolderOpenIcon width={16} height={16} />
              Show in folder
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
