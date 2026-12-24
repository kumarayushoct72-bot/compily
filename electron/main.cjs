const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');

const PORT = 3000;
let mainWindow = null;

function waitForServer(url, retries = 40) {
  return new Promise((resolve, reject) => {
    const attempt = (left) => {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on('error', () => {
          if (left <= 0) reject(new Error('Local server did not start in time.'));
          else setTimeout(() => attempt(left - 1), 250);
        });
    };
    attempt(retries);
  });
}

async function startEmbeddedServer() {
  process.env.NODE_ENV = 'production';
  process.env.PORT = String(PORT);
  const serverEntry = path.join(__dirname, '..', 'dist', 'server.js');
  await import(pathToFileURL(serverEntry).href);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#05070e',
    title: 'Kinetix',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.loadURL(`http://127.0.0.1:${PORT}`);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    await startEmbeddedServer();
    await waitForServer(`http://127.0.0.1:${PORT}/api/analytics`);
  } catch (err) {
    console.error('Failed to start embedded server:', err);
  }
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
