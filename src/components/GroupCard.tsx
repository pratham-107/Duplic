import type { DuplicateGroup, Photo } from "../types";
import { formatBytes, formatCount } from "../lib/format";
import { CopyIcon, LayersIcon } from "./Icons";
import { PhotoTile } from "./PhotoTile";

interface GroupCardProps {
  group: DuplicateGroup;
  selectedIds: Set<string>;
  onToggle: (photoId: string) => void;
  onSelectDuplicates: (group: DuplicateGroup) => void;
  onClearGroup: (group: DuplicateGroup) => void;
  onPreview: (photo: Photo) => void;
}

export function GroupCard({
  group,
  selectedIds,
  onToggle,
  onSelectDuplicates,
  onClearGroup,
  onPreview,
}: GroupCardProps) {
  const selectedCount = group.members.reduce(
    (count, member) => count + (selectedIds.has(member.id) ? 1 : 0),
    0,
  );

  return (
    <section className={`group-card group-card--${group.kind}`}>
      <header className="group-card__header">
        <div className="group-card__identity">
          <span className={`kind-icon kind-icon--${group.kind}`}>
            {group.kind === "exact" ? (
              <CopyIcon width={18} height={18} />
            ) : (
              <LayersIcon width={18} height={18} />
            )}
          </span>

          <div>
            <div className="group-card__title-row">
              <h3>
                {group.kind === "exact" ? "Exact duplicates" : "Similar photos"}
              </h3>
              <span className={`kind-pill kind-pill--${group.kind}`}>
                {group.kind === "exact" ? "100% match" : "Visual match"}
              </span>
            </div>
            <p>
              {formatCount(group.members.length, "photo")}
              <span className="dot-separator">·</span>
              {formatBytes(group.totalSize)} total
              <span className="dot-separator">·</span>
              up to {formatBytes(group.reclaimableBytes)} reclaimable
            </p>
          </div>
        </div>

        <div className="group-card__actions">
          {selectedCount > 0 ? (
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => onClearGroup(group)}
            >
              Clear {selectedCount}
            </button>
          ) : (
            <button
              type="button"
              className="button button--soft button--small"
              onClick={() => onSelectDuplicates(group)}
            >
              Select duplicates
            </button>
          )}
        </div>
      </header>

      <div className="photo-grid">
        {group.members.map((photo) => (
          <PhotoTile
            key={photo.id}
            photo={photo}
            selected={selectedIds.has(photo.id)}
            recommended={photo.id === group.recommendedId}
            onToggle={onToggle}
            onPreview={onPreview}
          />
        ))}
      </div>
    </section>
  );
}
