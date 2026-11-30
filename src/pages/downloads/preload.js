'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('downloads', {
  onList: (cb) => ipcRenderer.on('downloads:list', (e, data) => cb(data)),
  open: (id) => ipcRenderer.send('downloads:open', id),
  show: (id) => ipcRenderer.send('downloads:show', id),
  remove: (id) => ipcRenderer.send('downloads:remove', id),
  folder: () => ipcRenderer.send('downloads:folder'),
  clear: () => ipcRenderer.send('downloads:clear'),
  close: () => ipcRenderer.send('downloads:close'),
});
