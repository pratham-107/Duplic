'use strict';

const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, screen, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { buildGroups, scanFolder } = require('./photo-core.cjs');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'duplic-thumb',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

let mainWindow = null;
let currentState = null;
let scanGeneration = 0;
let thumbDir = null;
let cacheFile = null;
let trashQueue = Promise.resolve();
let regroupQueue = Promise.resolve();

// Folders the user explicitly chose through the native picker, plus the
// development/auto-scan folder. Scans are rejected for anything else.
const approvedRoots = new Set();
// Paths moved to the Recycle Bin while a scan is running, so the scan cannot
// republish them from its older filesystem snapshot.
const trashedPaths = new Set();

function normalizeRoot(root) {
  return path.resolve(root).toLowerCase();
}

function approveRoot(root) {
  if (typeof root === 'string' && root) approvedRoots.add(normalizeRoot(root));
}

function createWindow() {
  const display = screen.getPrimaryDisplay();
  const scaleFactor = display.scaleFactor || 1;
  const workAreaWidth = display.workAreaSize.width / scaleFactor;
  const workAreaHeight = display.workAreaSize.height / scaleFactor;
  const width = Math.round(Math.max(900, Math.min(1280, workAreaWidth - 32)));
  const height = Math.round(Math.max(600, Math.min(820, workAreaHeight - 32)));

  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: Math.min(960, width),
    minHeight: Math.min(620, height),
    backgroundColor: '#080b10',
    title: 'Duplic',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  mainWindow.webContents.on('did-fail-load', (_event, code, description, url) => {
    console.error(`Failed to load ${url}: ${code} ${description}`);
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('Renderer process stopped:', details);
  });

  mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error(`Preload error (${preloadPath}):`, error);
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  const startFolder = process.env.DUPLIC_START_FOLDER;
  const query = startFolder ? { folder: startFolder } : undefined;

  const loadPromise = devServerUrl
    ? mainWindow.loadURL(
        query ? `${devServerUrl}?folder=${encodeURIComponent(startFolder)}` : devServerUrl
      )
    : mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { query });

  loadPromise.catch((error) => {
    console.error('Could not load the Duplic window:', error);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function sendProgress(progress) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('scan:progress', progress);
  }
}

function allowedPaths() {
  return new Set((currentState ? currentState.items : []).map((item) => item.path));
}

async function trashFiles(paths) {
  if (!currentState) {
    return { state: null, trashed: [], failed: [] };
  }

  // A trash batch invalidates any scan already in flight so it cannot publish
  // a snapshot that still contains the files we are about to move.
  scanGeneration += 1;

  const allowed = allowedPaths();
  const itemsByPath = new Map(currentState.items.map((item) => [item.path, item]));
  const groupedIds = new Set(
    currentState.groups.flatMap((group) => group.members.map((member) => member.id))
  );
  const trashed = [];
  const failed = [];
  const candidates = [];

  for (const filePath of Array.isArray(paths) ? paths : []) {
    if (typeof filePath !== 'string' || !allowed.has(filePath)) {
      failed.push({ path: String(filePath), error: 'File is not part of the current scan.' });
      continue;
    }

    const item = itemsByPath.get(filePath);

    if (!item || !groupedIds.has(item.id)) {
      failed.push({
        path: filePath,
        error: 'Photo is no longer part of a duplicate group.',
      });
      continue;
    }

    candidates.push(item);
  }

  // Enforce "keep at least one photo per group" in the main process, not only
  // in the renderer where the selection UI happens to live.
  const requestedIds = new Set(candidates.map((item) => item.id));
  for (const group of currentState.groups) {
    if (group.members.every((member) => requestedIds.has(member.id))) {
      throw new Error('Keep at least one photo in every group before deleting.');
    }
  }

  for (const item of candidates) {
    try {
      const stat = await fs.promises.stat(item.path);

      if (
        stat.size !== item.size ||
        Math.floor(stat.mtimeMs) !== Math.floor(item.mtimeMs)
      ) {
        failed.push({
          path: item.path,
          error: 'This file changed since the scan. Rescan before deleting it.',
        });
        continue;
      }

      await shell.trashItem(item.path);
      trashed.push(item.path);
      trashedPaths.add(item.path);
    } catch (error) {
      failed.push({
        path: item.path,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (trashed.length > 0) {
    const trashedSet = new Set(trashed);

    // Threshold changes can publish new groups while we rebuild. Retry against
    // the latest snapshot so the committed groups and threshold always agree.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const base = currentState;
      const items = base.items.filter((item) => !trashedSet.has(item.path));
      const groups = await buildGroups(items, base.threshold);

      if (currentState !== base) continue;

      currentState = {
        ...base,
        items,
        groups,
        totalBytes: items.reduce((sum, item) => sum + item.size, 0),
      };
      break;
    }

    // Guarantee the moved paths are gone even if the state never stayed still.
    if (currentState.items.some((item) => trashedSet.has(item.path))) {
      const items = currentState.items.filter((item) => !trashedSet.has(item.path));
      const groups = await buildGroups(items, currentState.threshold);
      currentState = {
        ...currentState,
        items,
        groups,
        totalBytes: items.reduce((sum, item) => sum + item.size, 0),
      };
    }
  }

  return { state: currentState, trashed, failed };
}

async function regroup(nextThreshold) {
  if (!currentState) return null;

  const threshold = Math.max(0, Math.min(32, Number(nextThreshold) || 10));
  let base = currentState;

  // A trash batch may publish newer items while grouping runs. Retry against
  // the newer snapshot so the requested threshold is still applied.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const groups = await buildGroups(base.items, threshold);

    if (currentState !== base) {
      base = currentState;
      continue;
    }

    currentState = { ...base, threshold, groups };
    return currentState;
  }

  const groups = await buildGroups(currentState.items, threshold);
  currentState = { ...currentState, threshold, groups };
  return currentState;
}

function registerIpc() {
  ipcMain.handle('dialog:selectFolder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose a folder of photos',
      properties: ['openDirectory'],
    });

    if (result.canceled || !result.filePaths[0]) return null;

    approveRoot(result.filePaths[0]);
    return result.filePaths[0];
  });

  ipcMain.handle('scan:start', async (_event, payload) => {
    const root = payload && payload.root;
    const threshold = Math.max(0, Math.min(32, Number(payload && payload.threshold) || 10));

    if (!root || typeof root !== 'string') {
      throw new Error('No folder was selected.');
    }

    if (!approvedRoots.has(normalizeRoot(root))) {
      throw new Error('Choose a folder with the folder picker before scanning.');
    }

    trashedPaths.clear();
    const generation = ++scanGeneration;

    try {
      const result = await scanFolder(root, {
        threshold,
        thumbDir,
        cacheFile,
        onProgress: sendProgress,
        isCancelled: () => generation !== scanGeneration,
      });

      if (generation !== scanGeneration) {
        return { cancelled: true };
      }

      let items = result.items;
      let groups = result.groups;
      let totalBytes = result.totalBytes;

      if (trashedPaths.size > 0) {
        const filtered = items.filter((item) => !trashedPaths.has(item.path));

        if (filtered.length !== items.length) {
          items = filtered;
          totalBytes = items.reduce((sum, item) => sum + item.size, 0);
          groups = await buildGroups(items, result.threshold);

          if (generation !== scanGeneration) {
            return { cancelled: true };
          }
        }
      }

      currentState = { ...result, items, groups, totalBytes };
      return currentState;
    } catch (error) {
      if (error && error.code === 'CANCELLED') {
        return { cancelled: true };
      }
      throw error;
    }
  });

  ipcMain.handle('scan:cancel', async () => {
    scanGeneration += 1;
    return true;
  });

  ipcMain.handle('scan:regroup', (_event, nextThreshold) => {
    // Serialize regroup requests so threshold changes are applied in order.
    const run = regroupQueue.then(() => regroup(nextThreshold));
    regroupQueue = run.catch(() => {});
    return run;
  });

  ipcMain.handle('state:get', async () => currentState);

  ipcMain.handle('photos:trash', (_event, paths) => {
    // Serialize trash batches so two requests cannot each remove the copy the
    // other request relies on.
    const run = trashQueue.then(() => trashFiles(paths));
    trashQueue = run.catch(() => {});
    return run;
  });

  ipcMain.handle('photos:open', async (_event, filePath) => {
    if (!allowedPaths().has(filePath)) return false;
    const error = await shell.openPath(filePath);
    return error || true;
  });

  ipcMain.handle('photos:showInFolder', async (_event, filePath) => {
    if (!allowedPaths().has(filePath)) return false;
    shell.showItemInFolder(filePath);
    return true;
  });
}

app.whenReady().then(async () => {
  thumbDir = path.join(app.getPath('userData'), 'thumbnails');
  cacheFile = path.join(app.getPath('userData'), 'cache.json');
  await fs.promises.mkdir(thumbDir, { recursive: true });

  // Development/auto-scan folders are explicit grants, like the native picker.
  const startFolder = process.env.DUPLIC_START_FOLDER;
  if (startFolder) approveRoot(startFolder);

  protocol.handle('duplic-thumb', async (request) => {
    try {
      const url = new URL(request.url);
      const name = path.basename(decodeURIComponent(url.pathname));

      if (!/^[a-f0-9]{40}\.webp$/.test(name)) {
        return new Response('Not found', { status: 404 });
      }

      const data = await fs.promises.readFile(path.join(thumbDir, name));
      return new Response(data, {
        headers: {
          'Content-Type': 'image/webp',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  Menu.setApplicationMenu(null);
  registerIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch((error) => {
  console.error('Duplic failed to start:', error);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
