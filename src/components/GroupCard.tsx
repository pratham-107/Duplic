import type { DuplicateGroup, Photo } from "../types";
import { formatBytes, formatCount } from "../lib/format";
import { cn } from "../lib/utils";
import { Check, Copy, Layers, X } from "lucide-react";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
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
  const isExact = group.kind === "exact";

  return (
    <Card>
      <CardHeader className="items-start gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-2xl",
              isExact ? "bg-brand/15 text-brand" : "bg-muted text-muted-foreground",
            )}
          >
            {isExact ? <Copy className="size-4.5" /> : <Layers className="size-4.5" />}
          </span>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle role="heading" aria-level={3} className="text-base">
                {isExact ? "Exact duplicates" : "Similar photos"}
              </CardTitle>
              <Badge variant={isExact ? "secondary" : "outline"} className="gap-1">
                {isExact ? "100% match" : "Visual match"}
              </Badge>
            </div>
            <CardDescription className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{formatCount(group.members.length, "photo")}</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(group.totalSize)} total</span>
              <span aria-hidden="true">·</span>
              <span>up to {formatBytes(group.reclaimableBytes)} reclaimable</span>
            </CardDescription>
          </div>
        </div>

        <CardAction>
          {selectedCount > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onClearGroup(group)}
              className="gap-1.5"
            >
              <X className="size-3.5" />
              Clear {selectedCount}
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onSelectDuplicates(group)}
              className="gap-1.5"
            >
              <Check className="size-3.5" />
              Select duplicates
            </Button>
          )}
        </CardAction>
      </CardHeader>

      <CardContent>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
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
      </CardContent>
    </Card>
  );
}
