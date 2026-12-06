export type GroupKind = "exact" | "similar";

export interface Photo {
  id: string;
  path: string;
  name: string;
  dir: string;
  size: number;
  mtimeMs: number;
  takenAt: number;
  width: number;
  height: number;
  sha256: string | null;
  dhash: string;
  sharpness: number;
  qualityScore: number;
  thumbUrl: string;
}

export interface DuplicateGroup {
  id: string;
  kind: GroupKind;
  members: Photo[];
  recommendedId: string;
  totalSize: number;
  reclaimableBytes: number;
}

export interface ScanError {
  path: string;
  error: string;
}

export interface ScanResult {
  root: string;
  scannedAt: number;
  threshold: number;
  items: Photo[];
  groups: DuplicateGroup[];
  errors: ScanError[];
  totalBytes: number;
}

export interface ScanProgress {
  phase: string;
  processed: number;
  total: number;
}

export interface TrashResult {
  state: ScanResult | null;
  trashed: string[];
  failed: ScanError[];
}

export interface DuplicApi {
  selectFolder: () => Promise<string | null>;
  scanFolder: (
    root: string,
    threshold: number,
  ) => Promise<ScanResult | { cancelled: true }>;
  cancelScan: () => Promise<boolean>;
  regroup: (threshold: number) => Promise<ScanResult | null>;
  getState: () => Promise<ScanResult | null>;
  trashFiles: (paths: string[]) => Promise<TrashResult>;
  openOriginal: (filePath: string) => Promise<string | boolean>;
  showInFolder: (filePath: string) => Promise<boolean>;
  onProgress: (callback: (progress: ScanProgress) => void) => () => void;
}

declare global {
  interface Window {
    duplic: DuplicApi;
  }
}
