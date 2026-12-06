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

function registerIpc() {
  ipcMain.handle('dialog:selectFolder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose a folder of photos',
      properties: ['openDirectory'],
    });

    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('scan:start', async (_event, payload) => {
    const root = payload && payload.root;
    const threshold = Math.max(0, Math.min(32, Number(payload && payload.threshold) || 10));

    if (!root || typeof root !== 'string') {
      throw new Error('No folder was selected.');
    }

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

      currentState = result;
      return result;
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

  ipcMain.handle('scan:regroup', async (_event, nextThreshold) => {
    if (!currentState) return null;

    const threshold = Math.max(0, Math.min(32, Number(nextThreshold) || 10));
    const groups = buildGroups(currentState.items, threshold);
    currentState = { ...currentState, threshold, groups };
    return currentState;
  });

  ipcMain.handle('state:get', async () => currentState);

  ipcMain.handle('photos:trash', async (_event, paths) => {
    if (!currentState) {
      return { state: null, trashed: [], failed: [] };
    }

    const allowed = allowedPaths();
    const itemsByPath = new Map(currentState.items.map((item) => [item.path, item]));
    const trashed = [];
    const failed = [];

    for (const filePath of Array.isArray(paths) ? paths : []) {
      if (typeof filePath !== 'string' || !allowed.has(filePath)) {
        failed.push({ path: String(filePath), error: 'File is not part of the current scan.' });
        continue;
      }

      const item = itemsByPath.get(filePath);

      try {
        const stat = await fs.promises.stat(filePath);

        if (
          !item ||
          stat.size !== item.size ||
          Math.floor(stat.mtimeMs) !== Math.floor(item.mtimeMs)
        ) {
          failed.push({
            path: filePath,
            error: 'This file changed since the scan. Rescan before deleting it.',
          });
          continue;
        }

        await shell.trashItem(filePath);
        trashed.push(filePath);
      } catch (error) {
        failed.push({
          path: filePath,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    if (trashed.length > 0) {
      const trashedSet = new Set(trashed);
      const items = currentState.items.filter((item) => !trashedSet.has(item.path));
      const groups = buildGroups(items, currentState.threshold);
      currentState = {
        ...currentState,
        items,
        groups,
        totalBytes: items.reduce((sum, item) => sum + item.size, 0),
      };
    }

    return { state: currentState, trashed, failed };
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
