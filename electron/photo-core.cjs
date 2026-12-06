'use strict';

const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const exifr = require('exifr');

const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.jfif',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.tif',
  '.tiff',
  '.avif',
  '.heic',
  '.heif',
]);

const SKIP_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.svn',
  '$RECYCLE.BIN',
  'System Volume Information',
  'Windows',
  'Program Files',
  'Program Files (x86)',
  'ProgramData',
  'AppData',
]);

const THUMB_SIZE = 480;
const CACHE_VERSION = 1;

class CancelledError extends Error {
  constructor() {
    super('Scan cancelled');
    this.code = 'CANCELLED';
  }
}

function isSupportedImage(filePath) {
  return IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function signatureFor(stat) {
  return `${stat.size}:${Math.floor(stat.mtimeMs)}`;
}

function thumbNameFor(filePath, signature) {
  // Include the file signature (size + mtime) so an edited photo gets a new
  // thumbnail URL instead of serving stale immutable bytes from the renderer.
  const seed = signature ? `${filePath}|${signature}` : filePath;
  return crypto.createHash('sha1').update(seed).digest('hex') + '.webp';
}

function idFor(filePath) {
  return crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 20);
}

async function ensureDir(dir) {
  await fsp.mkdir(dir, { recursive: true });
}

async function walkImages(root, isCancelled = () => false) {
  const found = [];

  async function walk(dir, isRoot) {
    if (isCancelled()) throw new CancelledError();

    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch (error) {
      // The chosen root must be readable, otherwise the scan would silently
      // replace previous results with an empty library. Subdirectories are
      // allowed to fail so one protected folder doesn't abort the scan.
      if (isRoot) throw error;
      return;
    }

    if (isCancelled()) throw new CancelledError();

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;

      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        if (SKIP_DIRECTORIES.has(entry.name)) continue;
        await walk(fullPath, false);
      } else if (entry.isFile() && isSupportedImage(entry.name)) {
        found.push(fullPath);
      }
    }
  }

  await walk(root, true);
  return found;
}

async function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);

    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function readTakenAt(buffer, fallback) {
  try {
    const data = await exifr.parse(buffer, {
      pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate'],
    });

    const value = data && (data.DateTimeOriginal || data.CreateDate || data.ModifyDate);
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value.getTime();
    }
  } catch {
    // EXIF is optional; fall back to the file timestamp.
  }

  return fallback;
}

async function computeDhash(image) {
  const { data } = await image
    .resize(9, 8, { fit: 'fill' })
    .removeAlpha()
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let hex = '';

  for (let y = 0; y < 8; y += 1) {
    let nibble = 0;

    for (let x = 0; x < 8; x += 1) {
      const left = data[y * 9 + x];
      const right = data[y * 9 + x + 1];
      nibble = (nibble << 1) | (left > right ? 1 : 0);

      if (x % 4 === 3) {
        hex += nibble.toString(16);
        nibble = 0;
      }
    }
  }

  return hex;
}

async function computeSharpness(image) {
  const { data, info } = await image
    .resize(256, 256, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;

  if (width < 3 || height < 3) return 0;

  let sum = 0;
  let sumSquares = 0;
  let count = 0;

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const laplacian =
        4 * data[index] -
        data[index - 1] -
        data[index + 1] -
        data[index - width] -
        data[index + width];

      sum += laplacian;
      sumSquares += laplacian * laplacian;
      count += 1;
    }
  }

  if (count === 0) return 0;

  const mean = sum / count;
  return Math.max(0, sumSquares / count - mean * mean);
}

function qualityScoreFor(width, height, sharpness) {
  const pixels = Math.max(1, width * height);
  return Math.log2(pixels) * 8 + Math.min(sharpness, 2000) / 50;
}

async function analyzeImage(file, needExactHash, ctx) {
  const thumbName = thumbNameFor(file.path, file.signature);
  const thumbPath = path.join(ctx.thumbDir, thumbName);
  const cached = ctx.cache.entries[file.path];

  if (
    cached &&
    cached.signature === file.signature &&
    cached.item &&
    fs.existsSync(thumbPath)
  ) {
    let item = cached.item;

    if (needExactHash && !item.sha256) {
      const sha256 = await hashFile(file.path);
      item = { ...item, sha256 };
      ctx.cache.entries[file.path] = { signature: file.signature, item };
    }

    return item;
  }

  const buffer = await fsp.readFile(file.path);
  const metadata = await sharp(buffer, { failOn: 'none', limitInputPixels: 268402689 }).metadata();

  if (!metadata.width || !metadata.height) {
    throw new Error('Could not read image dimensions');
  }

  const base = sharp(buffer, { failOn: 'none', limitInputPixels: 268402689 }).rotate();
  const thumbTempPath = `${thumbPath}.${process.pid}.${crypto
    .randomBytes(6)
    .toString('hex')}.tmp`;

  try {
    await base
      .clone()
      .resize(THUMB_SIZE, THUMB_SIZE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(thumbTempPath);

    await fsp.rename(thumbTempPath, thumbPath);
  } finally {
    // Each writer owns its staging file; never leave partial thumbnails behind.
    await fsp.rm(thumbTempPath, { force: true }).catch(() => {});
  }

  const dhash = await computeDhash(base.clone());
  const sharpness = await computeSharpness(base.clone());
  const takenAt = await readTakenAt(buffer, file.mtimeMs);

  let width = metadata.width;
  let height = metadata.height;
  if (metadata.orientation && metadata.orientation >= 5) {
    [width, height] = [height, width];
  }

  const sha256 = needExactHash
    ? crypto.createHash('sha256').update(buffer).digest('hex')
    : null;

  const item = {
    id: idFor(file.path),
    path: file.path,
    name: path.basename(file.path),
    dir: path.dirname(file.path),
    size: file.size,
    mtimeMs: file.mtimeMs,
    takenAt,
    width,
    height,
    sha256,
    dhash,
    sharpness: Math.round(sharpness * 10) / 10,
    qualityScore: Math.round(qualityScoreFor(width, height, sharpness) * 100) / 100,
    thumbUrl: `duplic-thumb://local/${thumbName}`,
  };

  ctx.cache.entries[file.path] = { signature: file.signature, item };
  return item;
}

function dhashToWords(hex) {
  return [
    Number.parseInt(hex.slice(0, 8), 16) >>> 0,
    Number.parseInt(hex.slice(8, 16), 16) >>> 0,
  ];
}

function popcount32(value) {
  let n = value >>> 0;
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  n = (n + (n >>> 4)) & 0x0f0f0f0f;
  return (n * 0x01010101) >>> 24;
}

function hammingDistance(a, b) {
  return popcount32(a[0] ^ b[0]) + popcount32(a[1] ^ b[1]);
}

function makeGroup(members, kind) {
  const sorted = [...members].sort(
    (a, b) => b.qualityScore - a.qualityScore || a.path.length - b.path.length
  );

  const recommended = sorted[0];
  const totalSize = sorted.reduce((sum, item) => sum + item.size, 0);

  return {
    id: '',
    kind,
    members: sorted,
    recommendedId: recommended.id,
    totalSize,
    reclaimableBytes: Math.max(0, totalSize - recommended.size),
  };
}

async function buildGroups(items, threshold, options = {}) {
  const { isCancelled = () => false } = options;
  const usable = items.filter(
    (item) =>
      typeof item.dhash === 'string' &&
      item.dhash.length === 16 &&
      item.width > 0 &&
      item.height > 0
  );

  // Exact duplicates are grouped first. They are excluded from the near-duplicate
  // pass so the two result tabs stay clean and don't show the same files twice.
  const exactBuckets = new Map();

  for (const item of usable) {
    if (!item.sha256) continue;
    if (!exactBuckets.has(item.sha256)) exactBuckets.set(item.sha256, []);
    exactBuckets.get(item.sha256).push(item);
  }

  const exactGroups = [];
  const exactIds = new Set();

  for (const members of exactBuckets.values()) {
    if (members.length < 2) continue;
    exactGroups.push(makeGroup(members, 'exact'));
    for (const member of members) exactIds.add(member.id);
  }

  const nearItems = usable.filter((item) => !exactIds.has(item.id));
  const count = nearItems.length;
  const parent = Array.from({ length: count }, (_, index) => index);
  const rank = new Uint8Array(count);
  const words = nearItems.map((item) => dhashToWords(item.dhash));
  const aspects = nearItems.map((item) => item.width / item.height);

  function find(index) {
    let root = index;
    while (parent[root] !== root) {
      parent[root] = parent[parent[root]];
      root = parent[root];
    }
    return root;
  }

  function union(a, b) {
    let rootA = find(a);
    let rootB = find(b);
    if (rootA === rootB) return;

    if (rank[rootA] < rank[rootB]) {
      [rootA, rootB] = [rootB, rootA];
    }

    parent[rootB] = rootA;
    if (rank[rootA] === rank[rootB]) rank[rootA] += 1;
  }

  for (let i = 0; i < count; i += 1) {
    if (isCancelled()) throw new CancelledError();

    for (let j = i + 1; j < count; j += 1) {
      const maxAspect = Math.max(aspects[i], aspects[j]);
      if (maxAspect <= 0) continue;

      const aspectDifference = Math.abs(aspects[i] - aspects[j]) / maxAspect;
      if (aspectDifference > 0.18) continue;

      if (hammingDistance(words[i], words[j]) <= threshold) {
        union(i, j);
      }
    }

    // The pair search is O(n^2). Yield regularly so the Electron main process
    // can still service IPC and observe cancellation on large libraries.
    if ((i & 255) === 255) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  const buckets = new Map();

  for (let i = 0; i < count; i += 1) {
    const root = find(i);
    if (!buckets.has(root)) buckets.set(root, []);
    buckets.get(root).push(nearItems[i]);
  }

  const nearGroups = [];

  for (const members of buckets.values()) {
    if (members.length < 2) continue;
    nearGroups.push(makeGroup(members, 'similar'));
  }

  const groups = [...exactGroups, ...nearGroups];
  groups.sort(
    (a, b) =>
      b.reclaimableBytes - a.reclaimableBytes || b.members.length - a.members.length
  );

  groups.forEach((group, index) => {
    group.id = `group-${index}`;
  });

  return groups;
}

async function loadCache(cacheFile) {
  try {
    const raw = await fsp.readFile(cacheFile, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.version === CACHE_VERSION && parsed.entries) {
      return parsed;
    }
  } catch {
    // A missing or corrupt cache is not fatal.
  }

  return { version: CACHE_VERSION, entries: {} };
}

async function saveCache(cacheFile, cache) {
  const tempFile = `${cacheFile}.${process.pid}.${crypto
    .randomBytes(6)
    .toString('hex')}.tmp`;

  try {
    await fsp.writeFile(tempFile, JSON.stringify(cache), 'utf8');
    await fsp.rename(tempFile, cacheFile);
  } finally {
    await fsp.rm(tempFile, { force: true }).catch(() => {});
  }
}

async function mapLimit(items, limit, worker) {
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, limit), Math.max(1, items.length));

  async function run() {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      await worker(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, run));
}

async function scanFolder(root, options) {
  const {
    threshold = 10,
    thumbDir,
    cacheFile,
    concurrency = 4,
    onProgress = () => {},
    isCancelled = () => false,
  } = options;

  await ensureDir(thumbDir);
  const cache = await loadCache(cacheFile);

  onProgress({ phase: 'Finding photos', processed: 0, total: 0 });
  const paths = await walkImages(root, isCancelled);

  if (isCancelled()) throw new CancelledError();

  onProgress({ phase: 'Reading file details', processed: 0, total: paths.length });

  const files = [];
  let statDone = 0;

  await mapLimit(paths, 32, async (filePath) => {
    if (isCancelled()) return;

    try {
      const stat = await fsp.stat(filePath);
      files.push({
        path: filePath,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        signature: signatureFor(stat),
      });
    } catch {
      // Unreadable files are skipped.
    }

    statDone += 1;
    if (statDone % 25 === 0 || statDone === paths.length) {
      onProgress({
        phase: 'Reading file details',
        processed: statDone,
        total: paths.length,
      });
    }
  });

  if (isCancelled()) throw new CancelledError();

  const sizeCounts = new Map();
  for (const file of files) {
    sizeCounts.set(file.size, (sizeCounts.get(file.size) || 0) + 1);
  }

  const items = [];
  const errors = [];
  let analyzed = 0;
  let lastReport = 0;

  onProgress({ phase: 'Analyzing photos', processed: 0, total: files.length });

  try {
    await mapLimit(files, concurrency, async (file) => {
      if (isCancelled()) return;

      try {
        const item = await analyzeImage(file, (sizeCounts.get(file.size) || 0) > 1, {
          thumbDir,
          cache,
        });
        items.push(item);
      } catch (error) {
        errors.push({
          path: file.path,
          error: error instanceof Error ? error.message : String(error),
        });
      }

      analyzed += 1;
      const now = Date.now();
      if (now - lastReport > 100 || analyzed === files.length) {
        lastReport = now;
        onProgress({
          phase: 'Analyzing photos',
          processed: analyzed,
          total: files.length,
        });
      }
    });
  } finally {
    // A cache write failure must not discard usable scan results or mask a
    // cancellation. The scan can always be re-analyzed next time.
    try {
      await saveCache(cacheFile, cache);
    } catch {
      // Intentionally ignored; caching is an optimization.
    }
  }

  if (isCancelled()) throw new CancelledError();

  onProgress({ phase: 'Grouping duplicates', processed: files.length, total: files.length });
  const groups = await buildGroups(items, threshold, { isCancelled });
  const totalBytes = items.reduce((sum, item) => sum + item.size, 0);

  return {
    root,
    scannedAt: Date.now(),
    threshold,
    items,
    groups,
    errors,
    totalBytes,
  };
}

module.exports = {
  CancelledError,
  IMAGE_EXTENSIONS,
  buildGroups,
  hashFile,
  isSupportedImage,
  loadCache,
  saveCache,
  scanFolder,
  thumbNameFor,
  walkImages,
};
