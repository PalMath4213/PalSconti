const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('barra', {
  fai: cosa => ipcRenderer.send('barra', cosa),
  stato: f => ipcRenderer.on('stato', (_, s) => f(s)),
});
