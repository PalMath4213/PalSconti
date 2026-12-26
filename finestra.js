import { app, BrowserWindow, Menu, shell, dialog } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { avvia } from './server.js';
import { preparaNegozi } from './negozio.js';
import { apriInSteam, preparaSteam } from './steam.js';

const QUI = path.dirname(fileURLToPath(import.meta.url));
// G2A e Kinguin rifiutano di aprirsi dentro l'app: vanno nel browser.
const NEL_BROWSER = new Set(['www.g2a.com', 'www.kinguin.net']);
let finestra;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (finestra) { if (finestra.isMinimized()) finestra.restore(); finestra.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    const server = await avvia({ dati: app.getPath('userData') });
    const casa = `http://127.0.0.1:${server.address().port}`;
    Menu.setApplicationMenu(null);
    finestra = new BrowserWindow({ width: 1280, height: 860, minWidth: 420, minHeight: 500, backgroundColor: '#16224a', icon: path.join(QUI, 'icona.png'), title: 'PalSconti', webPreferences: { preload: path.join(QUI, 'app.cjs'), sandbox: true } });
    const negozi = preparaNegozi(finestra, casa);
    await preparaSteam(finestra, negozi, app.getPath('userData'));
    finestra.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) {
        if (NEL_BROWSER.has(new URL(url).host)) shell.openExternal(url);
        else apriInSteam(url).then(fatto => { if (!fatto) negozi.apri(url); });
      }
      return { action: 'deny' };
    });
    finestra.webContents.on('will-navigate', (e, url) => { if (new URL(url).origin !== casa) e.preventDefault(); });
    await finestra.loadURL(casa);
  }).catch(e => { dialog.showErrorBox('PalSconti non si avvia', String(e.message || e)); app.quit(); });
}
