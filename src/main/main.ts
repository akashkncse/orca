import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { closeAllPools } from './services/connectionManager';
import { registerIpcHandlers } from './ipc/registerHandlers';
import { getLogFilePath, logError, logInfo } from './services/logger';

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 780,
    minHeight: 520,
    backgroundColor: '#08090a',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 16, y: 16 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
    show: false,
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level >= 2) {
      const levelName = level >= 3 ? 'error' : 'warning';
      logError('renderer', `${levelName}: ${message} (${sourceId}:${line})`);
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logError('renderer', 'Render process gone', details);
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

process.on('uncaughtException', (err) => {
  logError('main', 'Uncaught exception', err);
});

process.on('unhandledRejection', (reason) => {
  logError('main', 'Unhandled rejection', reason);
});

app.whenReady().then(() => {
  logInfo('main', `PostgreSQL Studio started. Log file: ${getLogFilePath()}`);
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  void closeAllPools();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
