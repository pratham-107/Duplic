'use strict';

const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');

async function scene(width, height, variant) {
  const palette =
    variant === 'city'
      ? { sky: '#2a1e45', sun: '#ffc857', hill: '#4a2d6b', hill2: '#24173d', sunX: 160 }
      : variant === 'forest'
        ? { sky: '#12302d', sun: '#c3f56a', hill: '#1d4c4c', hill2: '#102e2e', sunX: 700 }
        : { sky: '#1c3b52', sun: '#d8ff8a', hill: '#1d4c4c', hill2: '#173638', sunX: 620 };

  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${palette.sky}"/>
          <stop offset="100%" stop-color="#0e1720"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#sky)"/>
      <circle cx="${palette.sunX}" cy="120" r="62" fill="${palette.sun}"/>
      <path d="M-60 ${height * 0.72} Q ${width * 0.28} ${height * 0.45} ${width * 0.62} ${height * 0.75} T ${width + 80} ${height * 0.62} V ${height} H -60 Z" fill="${palette.hill}"/>
      <path d="M-40 ${height * 0.86} Q ${width * 0.4} ${height * 0.58} ${width + 40} ${height * 0.82} V ${height} H -40 Z" fill="${palette.hill2}"/>
      <rect x="${width * 0.1}" y="${height * 0.12}" width="${width * 0.1}" height="${height * 0.06}" rx="10" fill="#ffffff" opacity="0.75"/>
    </svg>
  `;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function main() {
  const root = path.join(os.tmpdir(), 'duplic-samples');
  await fsp.rm(root, { recursive: true, force: true });
  await fsp.mkdir(root, { recursive: true });

  const mainScene = await scene(1200, 800, 'main');
  const cityScene = await scene(1200, 800, 'city');
  const forestScene = await scene(1200, 800, 'forest');

  await sharp(mainScene).jpeg({ quality: 92 }).toFile(path.join(root, 'beach-original.jpg'));
  await sharp(mainScene).jpeg({ quality: 92 }).toFile(path.join(root, 'beach-copy.jpg'));
  await sharp(mainScene).resize(600, 400).jpeg({ quality: 70 }).toFile(path.join(root, 'beach-small.jpg'));
  await sharp(mainScene).modulate({ brightness: 1.04 }).blur(0.8).jpeg({ quality: 75 }).toFile(path.join(root, 'beach-soft.jpg'));

  await sharp(cityScene).jpeg({ quality: 90 }).toFile(path.join(root, 'city-night.jpg'));
  await sharp(cityScene).resize(600, 400).jpeg({ quality: 60 }).toFile(path.join(root, 'city-small.jpg'));

  await sharp(forestScene).jpeg({ quality: 90 }).toFile(path.join(root, 'forest.jpg'));
  await sharp(forestScene).jpeg({ quality: 90 }).toFile(path.join(root, 'forest-copy.jpg'));

  console.log(root);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
