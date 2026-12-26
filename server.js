// Server locale di PalSconti: legge catalogo e prezzi e li passa alla finestra.
import http from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const QUI = path.dirname(fileURLToPath(import.meta.url));
const AGENTE = 'PalSconti/1.0';
const MINUTO = 60_000;
const PER_PAGINA = 48;
const TIPI = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };

// ---------- richieste e memoria temporanea ----------
const memoria = new Map();
function conMemoria(chiave, durata, fai) {
  const c = memoria.get(chiave);
  if (c && c.scade > Date.now()) return c.valore;
  const valore = fai();
  if (memoria.size > 1500) memoria.delete(memoria.keys().next().value);
  memoria.set(chiave, { scade: Date.now() + durata, valore });
  valore.catch(() => memoria.delete(chiave)); // gli errori non si conservano
  return valore;
}

async function prendi(url) {
  const r = await fetch(url, { headers: { 'User-Agent': AGENTE }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw Object.assign(new Error(`${new URL(url).hostname} ha risposto ${r.status}`), { risposta: r.status });
  return r.json();
}

// CheapShark limita le richieste: una alla volta, con una piccola pausa.
let coda = Promise.resolve();
function cheapshark(percorso) {
  const turno = coda.then(() => prendi('https://www.cheapshark.com/api/1.0/' + percorso));
  coda = turno.catch(() => {}).then(() => new Promise(ok => setTimeout(ok, 300)));
  return turno;
}

// ---------- Steam ----------
export function leggiIdRisultati(html) {
  const righe = html.match(/<a [^>]*search_result_row[^>]*>/g) || [];
  const id = righe.map(r => r.match(/data-ds-appid="(\d+)"/)?.[1]).filter(Boolean).map(Number);
  return { righe: righe.length, id: [...new Set(id)] };
}

export function semplifica(v) {
  const a = v.assets || {};
  const img = nome => nome && a.asset_url_format
    ? 'https://shared.akamai.steamstatic.com/store_item_assets/' + a.asset_url_format.replace('${FILENAME}', nome) : null;
  const p = v.best_purchase_option;
  const finale = p?.final_price_in_cents != null ? Number(p.final_price_in_cents) : null;
  const uscita = v.release?.steam_release_date || null;
  return {
    id: v.appid,
    nome: v.name,
    copertina: img(a.library_capsule),
    banner: img(a.header) || img(a.main_capsule),
    prezzo: finale,
    pieno: p?.original_price_in_cents != null ? Number(p.original_price_in_cents) : finale,
    sconto: p?.discount_pct || 0,
    fine: p?.active_discounts?.[0]?.discount_end_date || null,
    gratis: Boolean(v.is_free) || finale === 0,
    uscita,
    inArrivo: Boolean(v.release?.is_coming_soon) || (uscita ? uscita * 1000 > Date.now() : false),
    voto: v.reviews?.summary_filtered?.percent_positive ?? null,
    recensioni: v.reviews?.summary_filtered?.review_count ?? 0,
    descrizione: v.basic_info?.short_description || '',
    autori: (v.basic_info?.developers || []).map(d => d.name).join(', '),
    link: `https://store.steampowered.com/app/${v.appid}/`,
  };
}

async function giochi(id) {
  if (!id.length) return [];
  const richiesta = {
    ids: id.map(appid => ({ appid })),
    context: { language: 'italian', country_code: 'IT' },
    data_request: { include_assets: true, include_reviews: true, include_release: true, include_basic_info: true },
  };
  const dati = await prendi('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + encodeURIComponent(JSON.stringify(richiesta)));
  const trovati = new Map((dati.response?.store_items || []).filter(v => v.success === 1 && v.name).map(v => [v.appid, semplifica(v)]));
  return id.map(i => trovati.get(i)).filter(Boolean);
}

async function giochiAGruppi(id) {
  const gruppi = [];
  for (let i = 0; i < id.length; i += 50) gruppi.push(id.slice(i, i + 50));
  return (await Promise.all(gruppi.map(giochi))).flat();
}

// Quelli a pagamento regalati per un periodo hanno un prezzo pieno e restano nel catalogo.
export const sempreGratis = g => g.gratis && !(g.pieno > 0);

const ORDINI = { voti: 'Reviews_DESC', nuovi: 'Released_DESC', prezzo: 'Price_ASC', nome: 'Name_ASC' };

async function paginaCatalogo(q, inizio) {
  const p = new URLSearchParams({ query: '', start: inizio, count: PER_PAGINA, infinite: 1, hidef2p: 1, cc: 'it', l: 'italian', category1: 998 });
  const testo = (q.get('q') || '').trim().slice(0, 100);
  if (testo) p.set('term', testo);
  if (/^\d+$/.test(q.get('tag') || '')) p.set('tags', q.get('tag'));
  if (/^\d+$/.test(q.get('max') || '')) p.set('maxprice', q.get('max'));
  if (ORDINI[q.get('ordine')]) p.set('sort_by', ORDINI[q.get('ordine')]);
  return conMemoria('catalogo?' + p, 10 * MINUTO, async () => {
    const r = await prendi('https://store.steampowered.com/search/results/?' + p);
    const { righe, id } = leggiIdRisultati(r.results_html || '');
    const prossimo = inizio + righe;
    const trovati = (await giochi(id)).filter(g => !sempreGratis(g));
    return { totale: r.total_count || 0, giochi: trovati, prossimo: righe && prossimo < r.total_count ? prossimo : null };
  });
}

async function catalogo(q) {
  const inizio = Math.max(0, parseInt(q.get('inizio')) || 0);
  if (q.get('sconti') !== '1') return paginaCatalogo(q, inizio);
  // "Solo scontati" vale per tutti i negozi, quindi non si può usare il filtro di Steam.
  const scelti = [];
  let prossimo = inizio;
  for (let giri = 0; giri < 3 && prossimo != null && scelti.length < 12; giri++) {
    const pagina = await paginaCatalogo(q, prossimo);
    const m = await migliori(pagina.giochi);
    scelti.push(...pagina.giochi.map(g => ({ ...g, migliore: m[g.id] })).filter(g => g.migliore?.sconto > 0));
    prossimo = pagina.prossimo;
  }
  return { totale: null, giochi: scelti, prossimo };
}

const generi = () => conMemoria('generi', 24 * 60 * MINUTO, async () =>
  (await prendi('https://store.steampowered.com/tagdata/populartags/italian')).filter(t => ![12095, 6650, 9130, 24904].includes(t.tagid)).slice(0, 80)
    .map(t => ({ id: t.tagid, nome: t.name })).sort((a, b) => a.nome.localeCompare(b.nome, 'it')));

// ---------- altri negozi ----------
const negozi = () => conMemoria('negozi', 24 * 60 * MINUTO, async () =>
  Object.fromEntries((await cheapshark('stores')).map(n => [n.storeID, n.storeName])));

const cambio = () => conMemoria('cambio', 12 * 60 * MINUTO, async () =>
  (await prendi('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR')).rates.EUR);

const NOMI = { Uplay: 'Ubisoft Store', GreenManGaming: 'Green Man Gaming' };

// CheapShark dà prezzi USA. Per stimare quello italiano si usa il rapporto tra
// i due listini Steam dello stesso gioco; se manca, il cambio del giorno.
export function calcolaOfferte(gioco, scheda, nomi, tasso, chiavi = []) {
  const offerte = [...chiavi];
  if (gioco.prezzo != null) offerte.push({ negozio: 'Steam', prezzo: gioco.prezzo, pieno: gioco.pieno, esatto: true, link: gioco.link });
  let minimo = null;
  if (scheda) {
    const steam = scheda.deals.find(d => d.storeID === '1');
    const listino = steam ? Number(steam.retailPrice) : Math.max(0, ...scheda.deals.map(d => Number(d.retailPrice)));
    const fattore = listino > 0 && gioco.pieno > 0 ? gioco.pieno / 100 / listino : tasso;
    const euro = dollari => Math.round(Number(dollari) * fattore * 100);
    for (const d of scheda.deals) {
      const nome = nomi[d.storeID];
      if (d.storeID === '1' || !nome || !fattore) continue;
      offerte.push({ negozio: NOMI[nome] || nome, prezzo: euro(d.price), pieno: euro(d.retailPrice), esatto: false, link: 'https://www.cheapshark.com/redirect?dealID=' + d.dealID });
    }
    const m = scheda.cheapestPriceEver;
    if (m && fattore) minimo = { prezzo: euro(m.price), data: m.date };
  }
  // Lo sconto si misura sempre sul prezzo pieno di Steam, così i negozi si confrontano alla pari.
  for (const o of offerte) {
    o.pieno = gioco.pieno || o.pieno || o.prezzo;
    o.sconto = Math.max(0, Math.round((1 - o.prezzo / o.pieno) * 100));
  }
  // A parità di prezzo viene prima il negozio ufficiale, poi il prezzo sicuro.
  offerte.sort((a, b) => a.prezzo - b.prezzo || Boolean(a.rivenditore) - Boolean(b.rivenditore) || b.esatto - a.esatto);
  return { offerte, minimo };
}

// ---------- rivenditori di chiavi ----------
export const normale = nome => nome.normalize('NFKD').toLowerCase().replace(/[™®©\u0300-\u036f'’]/g, '').replace(/\bgta\b/g, 'grand theft auto')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function prendiPagina(url) {
  const r = await fetch(url, { headers: { 'User-Agent': AGENTE }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} ha risposto ${r.status}`);
  return r.text();
}

// Eldorado: una sola pagina contiene tutte le chiavi, con il prezzo in euro.
export function leggiEldorado(html) {
  let dati;
  for (const m of html.matchAll(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) if (m[1].includes('topOffersPrices')) dati = JSON.parse(m[1]);
  if (!dati) throw new Error('Eldorado ha cambiato la pagina');
  const parte = fine => Object.values(dati).find(v => typeof v?.u === 'string' && v.u.endsWith(fine))?.b;
  const prezzi = new Map((parte('/283/topOffersPrices') || []).map(p => [p.tradeEnvironmentId, p.pricePerUnitWithDiscount || p.price]));
  const chiavi = new Map();
  const visita = rami => { for (const r of rami || []) {
    const m = r.value.match(/^(.+) \(PC\) - (.+) Key$/), p = prezzi.get(r.id);
    if (m && p?.currency === 'EUR' && p.amount > 0) chiavi.set(normale(m[1]), { negozio: 'Eldorado', dettaglio: `chiave ${m[2]}`, prezzo: Math.ceil(p.amount * 100 - 1e-6), esatto: true, rivenditore: true, link: 'https://www.eldorado.gg/cd-keys/v/283' });
    visita(r.childTradeEnvironments);
  } };
  visita(parte('/library/283/GiftCard')?.tradeEnvironments);
  if (!chiavi.size) throw new Error('Eldorado ha cambiato la pagina');
  return chiavi;
}
const eldorado = () => conMemoria('eldorado', 30 * MINUTO, async () => leggiEldorado(await prendiPagina('https://www.eldorado.gg/cd-keys/v/283')));

// Eneba: solo chiavi PC attivabili in Italia e con lo stesso identico nome del gioco.
const testoPulito = s => s.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&nbsp;|\s+/g, ' ');
export function leggiEneba(html, nome) {
  const pagina = html.split('id="__APOLLO_STATE__"')[0];
  let migliore = null;
  for (const pezzo of pagina.split(/(?=<a [^>]*title=")/).slice(1)) {
    const apertura = pezzo.match(/^<a ([^>]*)>/)?.[1] || '';
    const titolo = testoPulito(apertura.match(/title="([^"]*)"/)?.[1] || ''), href = apertura.match(/href="(\/it\/[\w-]+)"/)?.[1];
    const m = titolo.replace(/ ?\(PC\)/i, '').match(/^(.+?) (Steam|GOG\.COM|GOG|Epic Games|EA App|Origin|Uplay|Ubisoft Connect|Rockstar Games Launcher|Battle\.net) (?:CD )?Key (?:GLOBAL|EUROPE|ITALY)$/i);
    if (!href || !m || normale(m[1]) !== normale(nome)) continue;
    const euro = testoPulito(pezzo).split('Aggiungi al carrello')[0].match(/\d[\d.\s]*,\d{2}(?= ?€)/g);
    if (!euro || !pezzo.includes('Aggiungi al carrello')) continue; // senza prezzo o esaurito
    const prezzo = Number(euro.at(-1).replace(/\D/g, ''));
    if (prezzo > 0 && (!migliore || prezzo < migliore.prezzo)) migliore = { negozio: 'Eneba', dettaglio: `chiave ${m[2]}`, prezzo, esatto: true, rivenditore: true, link: 'https://www.eneba.com' + href };
  }
  return migliore;
}
let codaEneba = Promise.resolve();
const eneba = gioco => conMemoria('eneba' + gioco.id, 30 * MINUTO, () => {
  const turno = codaEneba.then(async () => {
    const html = await prendiPagina('https://www.eneba.com/it/store/all?text=' + encodeURIComponent(gioco.nome.replace(/[™®©]/g, '')));
    if (!html.includes('__APOLLO_STATE__')) throw new Error('Eneba ha cambiato la pagina');
    return leggiEneba(html, gioco.nome);
  });
  codaEneba = turno.catch(() => {}).then(() => new Promise(ok => setTimeout(ok, 300)));
  return turno;
});

// Questi siti non lasciano leggere i prezzi a un programma: si apre la loro ricerca.
const RICERCHE = [['G2A', 'https://www.g2a.com/search?query='], ['Kinguin', 'https://www.kinguin.net/listing?phrase='], ['Instant Gaming', 'https://www.instant-gaming.com/it/ricerca/?q='],
  ['Gamivo', 'https://www.gamivo.com/search/'], ['K4G', 'https://k4g.com/store?q='], ['Driffle', 'https://driffle.com/store?q='], ['Loaded (CDKeys)', 'https://www.loaded.com/catalogsearch/result/?q=']];

// ---------- account Steam ----------
export const idSteam = url => url.match(/^https:\/\/store\.steampowered\.com\/app\/(\d+)(?:[/?#]|$)/)?.[1] || null;
// Nome dell'account scritto da Steam nelle sue pagine, null se non si è collegati.
export function leggiAccount(html) {
  const t = html.match(/data-userinfo="([^"]*)"/)?.[1];
  if (!t) return null;
  try {
    const d = JSON.parse(t.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
    return d.logged_in ? String(d.account_name || 'collegato') : null;
  } catch { return null; }
}
export function leggiPosseduti(d) {
  if (!Array.isArray(d?.rgOwnedApps)) throw new Error('Steam non ha dato i giochi');
  return [...new Set(d.rgOwnedApps.filter(n => Number.isSafeInteger(n) && n > 0))];
}

// ---------- prezzo migliore per una pagina di catalogo ----------
async function migliori(giochi) {
  const daCercare = giochi.filter(g => !g.gratis);
  if (!daCercare.length) return {};
  const righe = [];
  const cerca = async () => {
    // Al massimo 60 offerte per risposta: pochi giochi alla volta, sconti più forti per primi.
    for (let i = 0; i < daCercare.length; i += 16) {
      const id = daCercare.slice(i, i + 16).map(g => g.id).sort((a, b) => a - b).join(',');
      righe.push(...await conMemoria('offerte' + id, 30 * MINUTO, () => cheapshark('deals?pageSize=60&sortBy=Savings&steamAppID=' + id)));
    }
  };
  const [, nomi, tasso, chiavi] = await Promise.all([cerca, negozi, cambio, eldorado].map(f => f().catch(e => { console.error('Prezzi migliori:', e.message); return null; })));
  return Object.fromEntries(daCercare.map(g => {
    const deals = righe.filter(r => r.steamAppID === String(g.id)).map(r => ({ storeID: r.storeID, dealID: r.dealID, price: r.salePrice, retailPrice: r.normalPrice }));
    const chiave = chiavi?.get(normale(g.nome));
    return [g.id, calcolaOfferte(g, deals.length ? { deals } : null, nomi || {}, tasso, chiave ? [{ ...chiave }] : []).offerte[0] || null];
  }));
}

async function schedaNegozi(id) {
  return conMemoria('scheda' + id, 30 * MINUTO, async () => {
    const trovati = await cheapshark('games?steamAppID=' + id).catch(e => { if (e.risposta === 404) return []; throw e; }); // 404 = gioco sconosciuto
    const g = trovati.find(t => t.steamAppID === String(id));
    return g ? cheapshark('games?id=' + g.gameID) : null;
  });
}

async function prezzi(id) {
  const [gioco] = await conMemoria('gioco' + id, 10 * MINUTO, () => giochi([id]));
  if (!gioco) throw Object.assign(new Error('Gioco non trovato'), { stato: 404 });
  const chiavi = [], guasti = [];
  let scheda = null, nomi = {}, tasso = 0, avviso = null;
  if (!gioco.gratis) {
    // Ogni fonte va per conto suo: se una non risponde, restano le altre.
    const prova = (nome, f) => f().catch(e => { console.error(nome + ':', e.message); guasti.push(nome); });
    await Promise.all([
      prova('gli altri negozi ufficiali', async () => { [scheda, nomi, tasso] = await Promise.all([schedaNegozi(id), negozi(), cambio()]); }),
      prova('Eldorado', async () => { const c = (await eldorado()).get(normale(gioco.nome)); if (c) chiavi.push({ ...c }); }),
      prova('Eneba', async () => { const c = await eneba(gioco); if (c) chiavi.push({ ...c }); }),
    ]);
    if (guasti.length) avviso = `In questo momento non rispondono: ${guasti.join(', ')}. Potrebbe esserci un prezzo più basso, riprova tra poco.`;
  }
  const cerca = encodeURIComponent(gioco.nome.replace(/[™®©]/g, ''));
  return { gioco, ...calcolaOfferte(gioco, scheda, nomi, tasso, chiavi), avviso, confronto: `https://isthereanydeal.com/steam/app/${id}/`, ricerche: RICERCHE.map(([nome, url]) => ({ nome, link: url + cerca })) };
}

// ---------- giochi gratis su Epic ----------
export function leggiGratis(elementi, adesso = Date.now()) {
  const fuori = [];
  for (const e of elementi) {
    const cerca = gruppi => (gruppi || []).flatMap(g => g.promotionalOffers).find(o => o.discountSetting?.discountPercentage === 0);
    const ora = cerca(e.promotions?.promotionalOffers), poi = cerca(e.promotions?.upcomingPromotionalOffers);
    const attiva = ora && Date.parse(ora.startDate) <= adesso && Date.parse(ora.endDate) > adesso;
    const offerta = attiva ? ora : poi;
    if (!offerta) continue;
    const slug = e.offerMappings?.[0]?.pageSlug || e.catalogNs?.mappings?.[0]?.pageSlug || (typeof e.productSlug === 'string' && e.productSlug !== '[]' ? e.productSlug.replace(/\/home$/, '') : null);
    const img = tipo => e.keyImages?.find(k => k.type === tipo)?.url;
    fuori.push({
      nome: e.title, immagine: img('OfferImageWide') || img('DieselStoreFrontWide') || img('Thumbnail') || null,
      adesso: Boolean(attiva), dal: offerta.startDate, al: offerta.endDate,
      link: attiva && slug ? `https://store.epicgames.com/it/p/${encodeURIComponent(slug)}` : 'https://store.epicgames.com/it/free-games',
    });
  }
  return fuori.sort((a, b) => b.adesso - a.adesso || Date.parse(a.dal) - Date.parse(b.dal));
}

const gratis = () => conMemoria('gratis', 15 * MINUTO, async () => {
  const d = await prendi('https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=it&country=IT&allowCountries=IT');
  return leggiGratis(d.data.Catalog.searchStore.elements);
});

// ---------- lista salvata ----------
function archivio(cartella) {
  const file = path.join(cartella, 'lista.json');
  let turno = Promise.resolve();
  return {
    async leggi() {
      try { return pulisci(JSON.parse(await readFile(file, 'utf8'))); }
      catch (e) { if (e.code === 'ENOENT') return []; throw new Error('La lista salvata non si legge: ' + file); }
    },
    scrivi(lista) {
      const fai = async () => {
        await mkdir(cartella, { recursive: true });
        await writeFile(file + '.nuovo', JSON.stringify(pulisci(lista)));
        await rename(file + '.nuovo', file);
      };
      const esito = turno.then(fai);
      turno = esito.catch(() => {});
      return esito;
    },
  };
}
const pulisci = l => Array.isArray(l) ? [...new Set(l.filter(n => Number.isSafeInteger(n) && n > 0))].slice(0, 500) : [];

async function corpo(req) {
  let testo = '';
  for await (const pezzo of req) { testo += pezzo; if (testo.length > 20_000) throw Object.assign(new Error('Troppi dati'), { stato: 413 }); }
  try { return JSON.parse(testo); } catch { throw Object.assign(new Error('Dati non validi'), { stato: 400 }); }
}

// ---------- server ----------
export function avvia({ porta = 0, dati = path.join(QUI, 'dati') } = {}) {
  const lista = archivio(dati);
  const server = http.createServer(async (req, res) => {
    const manda = (stato, oggetto) => { res.writeHead(stato, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(oggetto)); };
    try {
      const mio = `127.0.0.1:${server.address().port}`;
      // Solo la finestra dell'app può parlare con questo server, non altri siti.
      if (req.headers.host !== mio && req.headers.host !== mio.replace('127.0.0.1', 'localhost')) return manda(403, { errore: 'Vietato' });
      const url = new URL(req.url, 'http://' + mio);
      const q = url.searchParams;
      if (req.method === 'PUT' && url.pathname === '/api/lista') {
        if (req.headers.origin !== 'http://' + req.headers.host) return manda(403, { errore: 'Vietato' });
        await lista.scrivi(await corpo(req));
        return manda(200, { ok: true });
      }
      if (req.method !== 'GET') return manda(405, { errore: 'Metodo non ammesso' });
      switch (url.pathname) {
        case '/api/catalogo': return manda(200, await catalogo(q));
        case '/api/generi': return manda(200, await generi());
        case '/api/gratis': return manda(200, await gratis());
        case '/api/lista': return manda(200, await giochiAGruppi(await lista.leggi()));
        case '/api/migliori': {
          const id = pulisci((q.get('id') || '').split(',').map(Number)).slice(0, PER_PAGINA);
          return manda(200, await conMemoria('migliori' + id, 10 * MINUTO, async () => migliori(await giochi(id))));
        }
        case '/api/prezzi': {
          const id = Number(q.get('id'));
          if (!Number.isSafeInteger(id) || id <= 0) return manda(400, { errore: 'Gioco non valido' });
          return manda(200, await prezzi(id));
        }
      }
      const nome = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!/^[\w-]+\.(html|js|css|woff2|png)$/.test(nome)) return manda(404, { errore: 'Non trovato' });
      const dato = await readFile(path.join(QUI, 'ui', nome));
      res.writeHead(200, {
        'Content-Type': TIPI[path.extname(nome)] + (/(html|js|css)$/.test(nome) ? '; charset=utf-8' : ''),
        'Content-Security-Policy': "default-src 'self'; img-src 'self' https:; style-src 'self'; frame-ancestors 'none'",
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache',
      });
      res.end(dato);
    } catch (e) {
      if (e.code === 'ENOENT') return manda(404, { errore: 'Non trovato' });
      console.error(req.url, e.message);
      manda(e.stato || 502, { errore: e.stato ? e.message : 'Il servizio non risponde. Controlla la connessione e riprova.' });
    }
  });
  return new Promise((ok, no) => { server.once('error', no); server.listen(porta, '127.0.0.1', () => ok(server)); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await avvia({ porta: Number(process.env.PORT) || 4870 });
  console.log(`PalSconti: http://127.0.0.1:${s.address().port}`);
}
