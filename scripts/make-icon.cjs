'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const svg = `
  <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#111a13"/>
        <stop offset="100%" stop-color="#070a0f"/>
      </linearGradient>
      <linearGradient id="lime" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#d8ff83"/>
        <stop offset="100%" stop-color="#9fe44c"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" rx="112" fill="url(#bg)"/>
    <rect x="92" y="112" width="240" height="240" rx="52" fill="none" stroke="#c3f56a" stroke-width="26" opacity="0.5"/>
    <rect x="170" y="176" width="250" height="250" rx="52" fill="#0b1119" stroke="url(#lime)" stroke-width="26"/>
    <path d="M224 300h120M224 356h82" stroke="#c3f56a" stroke-width="26" stroke-linecap="round"/>
  </svg>
`;

const outDir = path.join(__dirname, '..', 'build');
fs.mkdirSync(outDir, { recursive: true });

sharp(Buffer.from(svg))
  .png()
  .toFile(path.join(outDir, 'icon.png'))
  .then(() => console.log(path.join(outDir, 'icon.png')))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
