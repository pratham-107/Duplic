import { useState } from "react";
import type { Photo } from "../types";
import { formatBytes, formatDate, formatDimensions } from "../lib/format";
import { CheckIcon, ImageIcon } from "./Icons";

interface PhotoTileProps {
  photo: Photo;
  selected: boolean;
  recommended: boolean;
  onToggle: (photoId: string) => void;
  onPreview: (photo: Photo) => void;
}

export function PhotoTile({
  photo,
  selected,
  recommended,
  onToggle,
  onPreview,
}: PhotoTileProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <article
      className={`photo-tile${selected ? " is-selected" : ""}`}
      role="button"
      tabIndex={0}
      title={photo.path}
      onClick={() => onPreview(photo)}
      onKeyDown={(event) => {
        // Let the checkbox keep Space/Enter when it has focus; only the tile
        // itself should open the preview.
        if (event.target !== event.currentTarget) return;

        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onPreview(photo);
        }
      }}
    >
      <div className="photo-tile__media">
        {imageFailed ? (
          <div className="photo-tile__fallback">
            <ImageIcon width={28} height={28} />
          </div>
        ) : (
          <img
            src={photo.thumbUrl}
            alt={photo.name}
            loading="lazy"
            draggable={false}
            onError={() => setImageFailed(true)}
          />
        )}

        <label
          className="photo-check"
          title={
            selected
              ? "Do not remove this photo"
              : "Mark this photo for removal"
          }
          onClick={(event) => event.stopPropagation()}
        >
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggle(photo.id)}
            aria-label={`Select ${photo.name}`}
          />
          <span className="photo-check__box">
            <CheckIcon width={13} height={13} />
          </span>
        </label>

        {recommended && (
          <span className="recommended-badge">
            <CheckIcon width={12} height={12} />
            Keep
          </span>
        )}

        {selected && <span className="selected-wash" />}
      </div>

      <div className="photo-tile__meta">
        <div className="photo-tile__name" title={photo.name}>
          {photo.name}
        </div>
        <div className="photo-tile__details">
          <span>{formatDimensions(photo.width, photo.height)}</span>
          <span>{formatBytes(photo.size)}</span>
        </div>
        <div className="photo-tile__date">{formatDate(photo.takenAt)}</div>
      </div>
    </article>
  );
}
