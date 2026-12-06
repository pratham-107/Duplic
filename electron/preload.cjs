"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("duplic", {
  selectFolder: () => ipcRenderer.invoke("dialog:selectFolder"),
  scanFolder: (root, threshold) =>
    ipcRenderer.invoke("scan:start", { root, threshold }),
  cancelScan: () => ipcRenderer.invoke("scan:cancel"),
  regroup: (threshold) => ipcRenderer.invoke("scan:regroup", threshold),
  getState: () => ipcRenderer.invoke("state:get"),
  trashFiles: (paths) => ipcRenderer.invoke("photos:trash", paths),
  openOriginal: (filePath) => ipcRenderer.invoke("photos:open", filePath),
  showInFolder: (filePath) =>
    ipcRenderer.invoke("photos:showInFolder", filePath),
  onProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on("scan:progress", listener);
    return () => ipcRenderer.removeListener("scan:progress", listener);
  },
});
