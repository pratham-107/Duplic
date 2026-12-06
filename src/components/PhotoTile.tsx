import { useState } from "react";
import type { Photo } from "../types";
import { formatBytes, formatDate, formatDimensions } from "../lib/format";
import { cn } from "../lib/utils";
import { Check, Image as ImageIcon } from "lucide-react";
import { Badge } from "./ui/badge";
import { Checkbox } from "./ui/checkbox";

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
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-3xl border bg-card text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
        selected
          ? "border-destructive/50 ring-2 ring-destructive/30"
          : "border-border/70",
      )}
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
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        {imageFailed ? (
          <div className="grid h-full w-full place-items-center text-muted-foreground">
            <ImageIcon className="size-8" />
          </div>
        ) : (
          <img
            src={photo.thumbUrl}
            alt={photo.name}
            loading="lazy"
            draggable={false}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            onError={() => setImageFailed(true)}
          />
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/10" />

        <div
          className="absolute left-2.5 top-2.5"
          onClick={(event) => event.stopPropagation()}
        >
          <Checkbox
            checked={selected}
            onCheckedChange={() => onToggle(photo.id)}
            aria-label={`Select ${photo.name}`}
            className="size-5 border-white/40 bg-black/40 backdrop-blur data-checked:border-brand data-checked:bg-brand data-checked:text-brand-foreground"
          />
        </div>

        {recommended && (
          <Badge className="absolute right-2.5 top-2.5 gap-1 bg-brand text-brand-foreground shadow-sm">
            <Check className="size-3" strokeWidth={3} />
            Keep
          </Badge>
        )}

        {selected && (
          <div className="pointer-events-none absolute inset-0 bg-destructive/15 ring-1 ring-inset ring-destructive/40" />
        )}

        <span className="absolute bottom-2.5 left-3 right-3 truncate text-xs font-medium text-white drop-shadow">
          {formatDimensions(photo.width, photo.height)}
        </span>
      </div>

      <div className="space-y-1 p-3">
        <div className="truncate text-sm font-medium" title={photo.name}>
          {photo.name}
        </div>
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{formatBytes(photo.size)}</span>
          <span>{formatDate(photo.takenAt)}</span>
        </div>
      </div>
    </article>
  );
}
