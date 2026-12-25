'use strict'
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('switchApp', {
  run: (op, ...args) => ipcRenderer.invoke('switch:command', op, ...args),
})
