// Accesso a Steam: si fa sulla vera pagina di Steam, PalSconti legge solo nome e giochi posseduti.
import { app, ipcMain, shell } from 'electron';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { idSteam, leggiAccount, leggiPosseduti } from './server.js';

const NEGOZIO = 'https://store.steampowered.com/';
const RINNOVO = 'https://login.steampowered.com/jwt/refresh?redir=' + encodeURIComponent(NEGOZIO);
const DOMINI = /(^|\.)(steampowered\.com|steamcommunity\.com|steam\.tv)$/;

export async function preparaSteam(finestra, negozi, cartella) {
  const { spazio } = negozi, file = path.join(cartella, 'steam.json');
  let dati = null, inAttesa = false;
  try { const d = JSON.parse(await readFile(file, 'utf8')); if (Array.isArray(d.giochi)) dati = { nome: String(d.nome || ''), giochi: d.giochi }; } catch {}

  const chiedi = url => spazio.fetch(url, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  const pagina = async url => { const r = await chiedi(url); if (!r.ok) throw new Error('Steam ha risposto ' + r.status); return r.text(); };

  // Restituisce false se l'accesso manca o è scaduto; in quel caso i giochi già letti restano.
  async function aggiorna() {
    let account = leggiAccount(await pagina(NEGOZIO));
    // Steam fa scadere l'accesso ogni giorno e lo rinnova da questo indirizzo, come fa il suo sito.
    if (!account) account = leggiAccount(await pagina(RINNOVO));
    if (!account) return false;
    const giochi = leggiPosseduti(await (await chiedi(NEGOZIO + 'dynamicstore/userdata/?t=' + Date.now())).json());
    dati = { nome: account, giochi };
    await mkdir(cartella, { recursive: true });
    await writeFile(file + '.nuovo', JSON.stringify(dati));
    await rename(file + '.nuovo', file);
    return true;
  }
  const avvisa = () => { if (!finestra.isDestroyed()) finestra.webContents.send('steam', dati); };

  negozi.quando('naviga', async url => {
    const u = new URL(url);
    if (!inAttesa || u.host !== 'store.steampowered.com' || u.pathname.startsWith('/login')) return;
    try { if (await aggiorna() && inAttesa) { inAttesa = false; negozi.chiudi(); avvisa(); } } catch (e) { console.error('Steam', e.message); }
  });
  negozi.quando('chiudi', () => { inAttesa = false; });

  const comandi = {
    stato: () => dati,
    async accedi() {
      if (await aggiorna().catch(() => false)) return dati;
      negozi.apri(NEGOZIO + 'login/?l=italian');
      inAttesa = true;
      return null;
    },
    async aggiorna() { return { valido: await aggiorna(), dati }; },
    async esci() {
      for (const c of await spazio.cookies.get({})) {
        const dominio = c.domain.replace(/^\./, '');
        if (DOMINI.test(dominio)) await spazio.cookies.remove(`https://${dominio}${c.path}`, c.name);
      }
      dati = null;
      await rm(file, { force: true });
    },
  };
  ipcMain.handle('steam', (e, cosa) => {
    if (e.sender !== finestra.webContents || !Object.hasOwn(comandi, cosa)) throw new Error('Vietato');
    return comandi[cosa]();
  });
}

// Se Steam è installato apre lì la pagina del gioco; altrimenti risponde false.
export async function apriInSteam(url) {
  const id = idSteam(url);
  if (!id || !app.getApplicationNameForProtocol('steam://')) return false;
  try { await shell.openExternal('steam://store/' + id); return true; } catch { return false; }
}
