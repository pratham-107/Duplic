'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { scanFolder } = require('../electron/photo-core.cjs');

const COUNT = Number(process.env.PHOTOS || 5000);
const CONCURRENCY = Number(process.env.PHOTO_CONCURRENCY || 6);

async function mapLimit(items, limit, worker) {
  let next = 0;

  async function run() {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      await worker(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: limit }, run));
}

async function main() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'duplic-perf-'));
  const photos = path.join(root, 'photos');
  const thumbDir = path.join(root, 'thumbs');
  await fsp.mkdir(photos, { recursive: true });
  await fsp.mkdir(thumbDir, { recursive: true });

  const startedGeneration = Date.now();

  await mapLimit(Array.from({ length: COUNT }, (_, index) => index), CONCURRENCY, async (index) => {
    const width = 320;
    const height = 240;
    const raw = crypto.randomBytes(width * height * 3);

    await sharp(raw, { raw: { width, height, channels: 3 } })
      .jpeg({ quality: 70 })
      .toFile(path.join(photos, `photo-${String(index).padStart(5, '0')}.jpg`));

    if ((index + 1) % 500 === 0) {
      process.stdout.write(`Generated ${index + 1}/${COUNT}\r`);
    }
  });

  console.log(`\nGenerated ${COUNT} photos in ${((Date.now() - startedGeneration) / 1000).toFixed(1)}s`);

  const startedScan = Date.now();
  let lastPhase = '';

  const result = await scanFolder(photos, {
    threshold: 10,
    thumbDir,
    cacheFile: path.join(root, 'cache.json'),
    concurrency: 4,
    onProgress: (progress) => {
      if (progress.phase !== lastPhase || progress.processed === progress.total) {
        lastPhase = progress.phase;
      }
      if (progress.total > 0 && progress.processed % 500 === 0) {
        process.stdout.write(
          `${progress.phase}: ${progress.processed}/${progress.total}\r`
        );
      }
    },
  });

  const scanSeconds = (Date.now() - startedScan) / 1000;
  console.log(
    `\nScanned ${result.items.length} photos in ${scanSeconds.toFixed(1)}s ` +
      `(${(result.items.length / scanSeconds).toFixed(1)} photos/sec)`
  );
  console.log(`Groups: ${result.groups.length}, skipped: ${result.errors.length}`);

  const startedCached = Date.now();
  const cached = await scanFolder(photos, {
    threshold: 10,
    thumbDir,
    cacheFile: path.join(root, 'cache.json'),
    concurrency: 4,
  });
  console.log(
    `Cached rescan: ${((Date.now() - startedCached) / 1000).toFixed(1)}s, ` +
      `${cached.groups.length} groups`
  );

  await fsp.rm(root, { recursive: true, force: true });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
