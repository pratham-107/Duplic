"use strict";

const fs = require("node:fs");
const fsp = fs.promises;
const os = require("node:os");
const path = require("node:path");
const sharp = require("sharp");
const { scanFolder } = require("../electron/photo-core.cjs");

async function makeScene(width, height, variant) {
  const sunX = variant === "other" ? 150 : 620;
  const sunY = variant === "other" ? 130 : 120;
  const hillOne = variant === "other" ? "#4a2d6b" : "#1d4c4c";
  const hillTwo = variant === "other" ? "#2d1b4d" : "#173638";
  const skyTop = variant === "other" ? "#3a2354" : "#1c3b52";

  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${skyTop}"/>
          <stop offset="100%" stop-color="#0e1720"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#sky)"/>
      <circle cx="${sunX}" cy="${sunY}" r="62" fill="#d8ff8a"/>
      <path d="M-60 ${height * 0.72} Q ${width * 0.28} ${height * 0.45} ${width * 0.62} ${height * 0.75} T ${width + 80} ${height * 0.62} V ${height} H -60 Z" fill="${hillOne}"/>
      <path d="M-40 ${height * 0.86} Q ${width * 0.4} ${height * 0.58} ${width + 40} ${height * 0.82} V ${height} H -40 Z" fill="${hillTwo}"/>
      <rect x="${width * 0.1}" y="${height * 0.12}" width="${width * 0.1}" height="${height * 0.06}" rx="10" fill="#ffffff" opacity="0.75"/>
    </svg>
  `;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function main() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "duplic-test-"));
  const photos = path.join(root, "photos");
  const cacheDir = path.join(root, "cache");
  const thumbDir = path.join(cacheDir, "thumbs");
  await fsp.mkdir(photos, { recursive: true });
  await fsp.mkdir(thumbDir, { recursive: true });

  const scene = await makeScene(900, 650, "main");
  const otherScene = await makeScene(900, 650, "other");

  await sharp(scene)
    .jpeg({ quality: 90 })
    .toFile(path.join(photos, "beach-original.jpg"));
  await sharp(scene)
    .jpeg({ quality: 90 })
    .toFile(path.join(photos, "beach-copy.jpg"));
  await sharp(scene)
    .resize(450, 325)
    .jpeg({ quality: 65 })
    .toFile(path.join(photos, "beach-small.jpg"));
  await sharp(scene)
    .modulate({ brightness: 1.04 })
    .blur(0.8)
    .jpeg({ quality: 72 })
    .toFile(path.join(photos, "beach-soft.jpg"));
  await sharp(otherScene)
    .jpeg({ quality: 90 })
    .toFile(path.join(photos, "city.jpg"));

  const options = {
    threshold: 10,
    thumbDir,
    cacheFile: path.join(cacheDir, "cache.json"),
    concurrency: 2,
  };

  const first = await scanFolder(photos, options);
  const second = await scanFolder(photos, options);

  console.log(
    "First scan:",
    first.items.length,
    "photos,",
    first.groups.length,
    "groups",
  );
  for (const group of first.groups) {
    console.log(
      `  ${group.kind}:`,
      group.members.map((item) => item.name).join(", "),
      "| keep:",
      group.members.find((item) => item.id === group.recommendedId).name,
    );
  }
  console.log(
    "Second scan:",
    second.items.length,
    "photos,",
    second.groups.length,
    "groups",
  );

  const exactGroup = first.groups.find((group) => group.kind === "exact");
  if (!exactGroup) throw new Error("Expected an exact duplicate group.");
  if (exactGroup.members.length !== 2)
    throw new Error("Exact group should have two members.");

  const similarGroup = first.groups.find((group) => group.kind === "similar");
  if (!similarGroup) throw new Error("Expected a similar-photo group.");
  if (!similarGroup.members.some((item) => item.name === "beach-small.jpg")) {
    throw new Error("Expected the resized photo to be grouped as similar.");
  }

  if (second.groups.length !== first.groups.length) {
    throw new Error("Cached scan produced different groups.");
  }

  // Compare actual group membership, not only counts: a regression that drops
  // a member could keep the group count identical.
  const signature = (group) =>
    `${group.kind}:${group.members
      .map((item) => item.name)
      .sort()
      .join("|")}`;
  const firstGroups = first.groups.map(signature).sort();
  const secondGroups = second.groups.map(signature).sort();

  if (JSON.stringify(firstGroups) !== JSON.stringify(secondGroups)) {
    throw new Error(
      `Cached scan produced different group membership.\n  first:  ${firstGroups.join(
        ", ",
      )}\n  second: ${secondGroups.join(", ")}`,
    );
  }

  console.log("\nCore test passed.");
  await fsp.rm(root, { recursive: true, force: true });
}

main().catch((error) => {
  console.error("\nCore test failed:", error);
  process.exitCode = 1;
});
