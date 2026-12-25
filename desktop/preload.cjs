const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('pocraft', (op, arg) => ipcRenderer.invoke('pocraft', op, arg))
