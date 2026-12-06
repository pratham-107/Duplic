import { useRef } from "react";
import type { ScanProgress } from "../types";
import { useModalFocus } from "../lib/useModalFocus";
import { formatCount } from "../lib/format";
import { CloseIcon, SparkleIcon } from "./Icons";

interface ProgressOverlayProps {
  progress: ScanProgress;
  onCancel: () => void;
}

export function ProgressOverlay({ progress, onCancel }: ProgressOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  useModalFocus(overlayRef);

  const hasTotal = progress.total > 0;
  const percent = hasTotal
    ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
    : 0;

  return (
    <div
      ref={overlayRef}
      className="overlay overlay--progress"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-progress-title"
      tabIndex={-1}
    >
      <div className="progress-card">
        <div className="progress-card__icon">
          <SparkleIcon width={26} height={26} />
        </div>

        <div className="progress-card__copy">
          <span className="eyebrow">Scanning locally</span>
          <h2 id="scan-progress-title">{progress.phase}</h2>
          <p>
            {hasTotal
              ? `${formatCount(progress.processed, "photo")} of ${formatCount(
                  progress.total,
                  "photo",
                )}`
              : "Looking through your folders…"}
          </p>
        </div>

        <div
          className={`progress-track${hasTotal ? "" : " progress-track--indeterminate"}`}
        >
          <div
            className="progress-track__fill"
            style={{ width: `${percent}%` }}
          />
        </div>

        <div className="progress-card__footer">
          <span>
            {hasTotal ? `${percent}% complete` : "This may take a moment"}
          </span>
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={onCancel}
          >
            <CloseIcon width={14} height={14} />
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
