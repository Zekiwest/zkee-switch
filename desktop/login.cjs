'use strict'
const { contextBridge, ipcRenderer } = require('electron')
// The website receives a public installation ID and a digest, never the
// management secret. The main process checks the frame and URL on every call.
if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('zkeeConnect', {
    device: () => ipcRenderer.invoke('switch:device'),
    finish: () => ipcRenderer.invoke('switch:authorized'),
    cancel: () => ipcRenderer.invoke('switch:cancel'),
  })
}
