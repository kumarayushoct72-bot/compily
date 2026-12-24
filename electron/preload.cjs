const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('kinetixDesktop', {
  isDesktop: true,
  platform: process.platform,
});
