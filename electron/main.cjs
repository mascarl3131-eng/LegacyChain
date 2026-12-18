const { app, BrowserWindow, shell } = require('electron');

const APP_URL = process.env.LEGACYCHAIN_ELECTRON_URL || 'https://thechainlegacy.com/';

function createWindow() {
  const window = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 360,
    minHeight: 640,
    title: 'LegacyChain',
    backgroundColor: '#091424',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const trusted = (target) => {
    if (!URL.canParse(target)) return false;
    const { origin, hostname, protocol } = new URL(target);
    return origin === new URL(APP_URL).origin ||
      (protocol === 'https:' && (hostname === 'accounts.google.com' ||
        hostname.endsWith('.supabase.co') || hostname === 'checkout.stripe.com' ||
        hostname === 'www.thechainlegacy.com' || hostname === 'thechainlegacy.com'));
  };
  const external = (target) => {
    if (URL.canParse(target) && new URL(target).protocol === 'https:') {
      void shell.openExternal(target).catch(() => {});
    }
  };
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (trusted(url)) return { action: 'allow' };
    external(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (trusted(url)) return;
    event.preventDefault();
    external(url);
  });

  void window.loadURL(APP_URL);
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
