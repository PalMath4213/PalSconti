const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('steam', {
  chiedi: cosa => ipcRenderer.invoke('steam', cosa),
  cambiato: f => ipcRenderer.on('steam', (_, dati) => f(dati)),
});
