export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** exponent;
  const decimals = exponent === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;

  return `${value.toFixed(decimals)} ${units[exponent]}`;
}

export function formatDate(timestamp: number): string {
  if (!timestamp) return "Unknown date";

  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(timestamp));
}

export function formatDateTime(timestamp: number): string {
  if (!timestamp) return "Unknown date";

  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

export function formatDimensions(width: number, height: number): string {
  if (!width || !height) return "Unknown size";
  const megapixels = (width * height) / 1_000_000;
  return `${width} × ${height}${megapixels >= 1 ? ` · ${megapixels.toFixed(1)} MP` : ""}`;
}

export function formatCount(
  value: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${value.toLocaleString()} ${value === 1 ? singular : plural}`;
}

export function shortPath(filePath: string, maxLength = 64): string {
  if (filePath.length <= maxLength) return filePath;
  const head = filePath.slice(0, Math.floor(maxLength / 2) - 2);
  const tail = filePath.slice(-Math.floor(maxLength / 2) + 2);
  return `${head}…${tail}`;
}
