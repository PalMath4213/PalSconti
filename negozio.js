// Apre i negozi dentro la finestra di PalSconti, sotto una barra con indietro, indirizzo e chiudi.
import { WebContentsView, ipcMain, session, shell } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const QUI = path.dirname(fileURLToPath(import.meta.url));
const ALTA = 56;
const web = url => /^https?:\/\//.test(url);
const host = url => { try { return new URL(url).host; } catch { return ''; } };

export function preparaNegozi(finestra, casa) {
  // I siti stanno in uno spazio separato dall'app: gli accessi restano salvati, ma non vedono nulla di PalSconti.
  const spazio = session.fromPartition('persist:negozi');
  const permessi = new Set(['clipboard-sanitized-write', 'fullscreen']);
  spazio.setPermissionRequestHandler((_, permesso, rispondi) => rispondi(permessi.has(permesso)));
  spazio.setPermissionCheckHandler((_, permesso) => permessi.has(permesso));

  const ascolto = {}; // un solo ascoltatore per evento: basta a steam.js
  let barra, sito, errore = '', intero = false;

  const disponi = () => {
    if (!sito) return;
    const { width, height } = finestra.getContentBounds();
    barra.setBounds({ x: 0, y: 0, width, height: ALTA });
    sito.setBounds(intero ? { x: 0, y: 0, width, height } : { x: 0, y: ALTA, width, height: Math.max(0, height - ALTA) });
  };
  const stato = () => {
    if (!sito || barra.webContents.isDestroyed()) return;
    const w = sito.webContents, url = w.getURL();
    barra.webContents.send('stato', { host: host(url), sicuro: url.startsWith('https://'), carica: w.isLoadingMainFrame(), indietro: w.navigationHistory.canGoBack(), errore });
  };
  const vai = url => { errore = ''; sito.webContents.loadURL(url).catch(() => {}); };

  function chiudi() {
    if (!sito) return;
    const viste = [sito, barra];
    sito = barra = undefined; intero = false; errore = '';
    for (const v of viste) { finestra.contentView.removeChildView(v); v.webContents.close(); }
    finestra.webContents.focus();
    ascolto.chiudi?.();
  }

  function regole(w, apriQui) {
    w.setWindowOpenHandler(({ url, disposition }) => {
      // Accessi e pagamenti (Google, PayPal) usano finestrelle che devono restare collegate al sito.
      if (url === 'about:blank' || (disposition === 'new-window' && web(url))) {
        return { action: 'allow', overrideBrowserWindowOptions: { parent: finestra, width: 560, height: 720, autoHideMenuBar: true, webPreferences: { partition: 'persist:negozi', sandbox: true } } };
      }
      if (web(url)) apriQui(url);
      return { action: 'deny' };
    });
    w.on('did-create-window', figlia => {
      const titolo = () => { if (!figlia.isDestroyed()) figlia.setTitle(host(figlia.webContents.getURL()) || 'PalSconti'); };
      figlia.on('page-title-updated', e => { e.preventDefault(); titolo(); });
      figlia.webContents.on('did-navigate', titolo);
      regole(figlia.webContents, url => figlia.loadURL(url).catch(() => {}));
    });
    w.on('will-navigate', (e, url) => { if (!web(url)) e.preventDefault(); });
  }

  function apri(url) {
    if (!sito) {
      barra = new WebContentsView({ webPreferences: { preload: path.join(QUI, 'barra.cjs'), sandbox: true } });
      barra.setBackgroundColor('#ffdc3a');
      sito = new WebContentsView({ webPreferences: { session: spazio, sandbox: true } });
      sito.setBackgroundColor('#ffffff');
      const w = sito.webContents;
      regole(w, vai);
      for (const evento of ['did-navigate', 'did-navigate-in-page', 'did-start-loading', 'did-stop-loading']) w.on(evento, stato);
      w.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) { errore = ''; stato(); } });
      w.on('did-navigate', (_, url, codice) => {
        if (web(url)) ascolto.naviga?.(url);
        if (codice === 403) { errore = `Se ${host(url)} resta bloccato, premi "Apri nel browser".`; stato(); }
      });
      w.on('did-fail-load', (_, codice, testo, indirizzo, principale) => {
        if (principale && codice !== -3) { errore = `${host(indirizzo)} non si è aperto. Riprova o usa il browser.`; stato(); }
      });
      w.on('enter-html-full-screen', () => { intero = true; disponi(); });
      w.on('leave-html-full-screen', () => { intero = false; disponi(); });
      barra.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      barra.webContents.on('will-navigate', e => e.preventDefault());
      barra.webContents.on('did-finish-load', stato);
      finestra.contentView.addChildView(sito);
      finestra.contentView.addChildView(barra);
      disponi();
      barra.webContents.loadURL(casa + '/barra.html');
    }
    vai(url);
    sito.webContents.focus();
  }

  finestra.on('resize', disponi);
  ipcMain.on('barra', (e, cosa) => {
    if (!sito || e.sender !== barra.webContents) return;
    const w = sito.webContents;
    if (cosa === 'indietro' && w.navigationHistory.canGoBack()) w.navigationHistory.goBack();
    if (cosa === 'ricarica') w.reload();
    if (cosa === 'browser' && web(w.getURL())) shell.openExternal(w.getURL());
    if (cosa === 'chiudi') chiudi();
  });
  return { apri, chiudi, spazio, quando: (evento, f) => { ascolto[evento] = f; } };
}
