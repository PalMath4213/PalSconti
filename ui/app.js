const $ = s => document.querySelector(s);
// Crea un elemento; i testi non passano mai da innerHTML.
function el(tipo, attributi = {}, ...figli) {
  const n = document.createElement(tipo);
  for (const [k, v] of Object.entries(attributi)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...figli.flat().filter(f => f != null && f !== false));
  return n;
}
const euro = c => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
const circa = o => (o.esatto ? '' : 'circa ') + euro(o.prezzo);
const giorno = d => new Date(d).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
const conAnno = d => new Date(d).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const esterno = (link, testo, classe) => el('a', { href: link, target: '_blank', rel: 'noreferrer', class: classe }, testo);

async function api(percorso, opzioni) {
  let r;
  try { r = await fetch('/api/' + percorso, opzioni); } catch { throw new Error('L’app non risponde. Chiudila e riaprila.'); }
  const d = await r.json();
  if (!r.ok) throw new Error(d.errore);
  return d;
}
let timer;
function avvisa(testo) {
  $('#messaggio').textContent = testo; $('#messaggio').classList.add('su');
  clearTimeout(timer); timer = setTimeout(() => $('#messaggio').classList.remove('su'), 3500);
}
const errore = (e, riprova) => el('div', { class: 'vuoto' }, el('p', {}, e.message), el('button', { onclick: riprova }, 'Riprova'));

// ---------- lista ----------
let lista = [], listaPronta = false;
const nellaLista = id => lista.some(g => g.id === id);
async function cambia(g) {
  if (!listaPronta) return avvisa('La lista non è ancora stata caricata.');
  const prima = lista;
  lista = nellaLista(g.id) ? lista.filter(x => x.id !== g.id) : [...lista, g];
  aggiornaTasti();
  if (!$('#lista').hidden) disegnaLista();
  try {
    await api('lista', { method: 'PUT', body: JSON.stringify(lista.map(x => x.id)) });
  } catch { lista = prima; aggiornaTasti(); if (!$('#lista').hidden) disegnaLista(); avvisa('Lista non salvata. Riprova.'); }
}
function aggiornaTasti() {
  $('#conta').textContent = lista.length;
  for (const b of document.querySelectorAll('[data-gioco]')) segna(b);
}
function segna(b) {
  const si = nellaLista(Number(b.dataset.gioco));
  b.setAttribute('aria-pressed', si);
  if (b.classList.contains('piu')) { b.textContent = si ? '−' : '+'; b.setAttribute('aria-label', (si ? 'Togli dalla lista: ' : 'Aggiungi alla lista: ') + b.dataset.nome); }
  else b.textContent = si ? 'Togli dalla lista' : 'Aggiungi alla lista';
}
function tastoLista(g, classe) {
  const b = el('button', { class: classe, 'data-gioco': g.id, 'data-nome': g.nome, onclick: () => cambia(g) });
  segna(b); return b;
}

// ---------- account Steam ----------
let steam = null, miei = new Set();
const segnoMio = id => el('span', { class: 'mio', 'data-mio': id, hidden: !miei.has(id) }, 'Ce l’hai');
function mostraSteam(dati) {
  steam = dati; miei = new Set(dati?.giochi);
  $('#tasto-steam').textContent = dati ? 'Steam: ' + dati.nome : 'Accedi a Steam';
  $('#filtro-miei').hidden = !dati;
  if (!dati) $('#nascondi').checked = false;
  nascondiMiei();
  for (const s of document.querySelectorAll('[data-mio]')) s.hidden = !miei.has(Number(s.dataset.mio));
}
function nascondiMiei() {
  $('#griglia').classList.toggle('senza-miei', $('#nascondi').checked);
  for (const c of document.querySelectorAll('[data-carta]')) c.classList.toggle('posseduta', miei.has(Number(c.dataset.carta)));
}
$('#nascondi').onchange = nascondiMiei;
async function accediSteam() {
  const b = $('#tasto-steam');
  b.disabled = true;
  try { const d = await window.steam.chiedi('accedi'); if (d) mostraSteam(d); } catch { avvisa('Steam non risponde. Riprova.'); }
  b.disabled = false;
}
function apriAccount() {
  const d = $('#account'), stato = el('p', { class: 'nota', role: 'status' });
  const quanti = el('p', {});
  const scrivi = () => { quanti.textContent = `Steam segna come tuoi ${steam.giochi.length.toLocaleString('it-IT')} tra giochi e contenuti aggiuntivi. Nel catalogo hanno la scritta “Ce l’hai”.`; };
  scrivi();
  const aggiorna = el('button', { class: 'primo', onclick: async () => {
    aggiorna.disabled = true; stato.textContent = 'Leggo i tuoi giochi…';
    try {
      const r = await window.steam.chiedi('aggiorna');
      if (r.valido) { mostraSteam(r.dati); scrivi(); stato.textContent = 'Aggiornato.'; }
      else { d.close(); await accediSteam(); }
    } catch { stato.textContent = 'Steam non risponde. Riprova.'; }
    aggiorna.disabled = false;
  } }, 'Aggiorna i miei giochi');
  d.replaceChildren(el('button', { class: 'chiudi', 'aria-label': 'Chiudi', onclick: () => d.close() }, '×'),
    el('div', { class: 'dentro' }, el('h2', { id: 'account-nome' }, steam.nome), quanti, stato,
      el('div', { class: 'azioni' }, aggiorna, el('button', { onclick: async () => { await window.steam.chiedi('esci'); d.close(); mostraSteam(null); avvisa('Account Steam scollegato'); } }, 'Esci da Steam'))));
  d.showModal();
}
if (window.steam) {
  $('#tasto-steam').hidden = false;
  $('#tasto-steam').onclick = () => steam ? apriAccount() : accediSteam();
  window.steam.cambiato(d => { mostraSteam(d); avvisa('Collegato a Steam come ' + d.nome); });
  window.steam.chiedi('stato').then(mostraSteam);
}

// ---------- catalogo ----------
function cartellino(g, o) {
  if (o) return el('span', { class: 'prezzo' },
    el('span', { class: 'cartellino' + (o.sconto ? ' scontato' : '') }, o.sconto ? el('b', {}, `-${o.sconto}%`) : null, el('strong', {}, (o.esatto ? '' : '~') + euro(o.prezzo))),
    el('span', { class: 'nota', title: o.esatto ? null : 'Prezzo stimato dal listino USA' }, 'su ' + o.negozio));
  if (g.prezzo != null && !g.gratis) return el('span', { class: 'cartellino' + (g.sconto ? ' scontato' : '') },
    g.sconto ? el('b', {}, `-${g.sconto}%`) : null, g.sconto ? el('s', {}, euro(g.pieno)) : null, el('strong', {}, euro(g.prezzo)));
  return el('span', { class: 'cartellino spento' }, el('strong', {}, g.gratis ? 'Gratis' : g.inArrivo ? 'In arrivo' : 'Non in vendita'));
}
function immagine(...fonti) {
  fonti = fonti.filter(Boolean);
  const i = el('img', { alt: '', loading: 'lazy' });
  i.addEventListener('error', () => { const f = fonti.shift(); if (f) i.src = f; else i.remove(); });
  const f = fonti.shift(); if (f) i.src = f;
  return i;
}
function carta(g) {
  return el('article', { class: 'carta' + (miei.has(g.id) ? ' posseduta' : ''), 'data-carta': g.id },
    el('div', { class: 'sopra' }, el('button', { class: 'copertina', onclick: () => apri(g), 'aria-label': 'Apri ' + g.nome }, el('span', { class: 'titolo-finto' }, g.nome), immagine(g.copertina, g.banner)),
    segnoMio(g.id), tastoLista(g, 'piu')), el('h3', {}, g.nome), cartellino(g, g.migliore));
}
// Prima compaiono i prezzi di Steam, poi quelli migliori trovati negli altri negozi.
async function migliora(giochi, mio) {
  const id = giochi.filter(g => !g.gratis && !g.migliore).map(g => g.id);
  if (!id.length) return;
  let m;
  try { m = await api('migliori?id=' + id.join(',')); } catch { return; } // resta il prezzo di Steam
  if (mio !== giro) return;
  for (const g of giochi) if (m[g.id]) $(`[data-carta="${g.id}"]`)?.lastElementChild.replaceWith(cartellino(g, m[g.id]));
}
let giro = 0, prossimo = 0, occupato = false;
async function carica(daCapo) {
  if (daCapo) { giro++; prossimo = 0; occupato = false; $('#griglia').replaceChildren(); $('#totale').textContent = 'Cerco…'; }
  if (occupato || prossimo == null) return;
  occupato = true;
  const mio = giro;
  $('#fondo').replaceChildren(el('p', { class: 'attesa' }, 'Carico i giochi…'));
  try {
    const d = await api('catalogo?' + new URLSearchParams({
      q: $('#q').value, tag: $('#tag').value, max: $('#max').value, ordine: $('#ordine').value, sconti: $('#sconti').checked ? 1 : 0, inizio: prossimo }));
    if (mio !== giro) return;
    $('#griglia').append(...d.giochi.map(carta));
    migliora(d.giochi, mio);
    $('#totale').textContent = d.totale == null ? 'Sconti di tutti i negozi' : d.totale === 1 ? '1 gioco' : d.totale.toLocaleString('it-IT') + ' giochi';
    prossimo = d.prossimo; occupato = false;
    const mancano = d.totale == null && prossimo != null && !d.giochi.length;
    if (mancano) return $('#fondo').replaceChildren(el('div', { class: 'vuoto' }, el('p', {}, 'Tra gli ultimi giochi controllati non ci sono sconti.'), el('button', { onclick: () => carica() }, 'Continua a cercare')));
    $('#fondo').replaceChildren($('#griglia').children.length ? '' : el('div', { class: 'vuoto' }, el('p', {}, 'Nessun gioco trovato. Prova un altro nome o togli qualche filtro.')));
    if (visibile && !$('#catalogo').hidden) carica();
  } catch (e) {
    if (mio !== giro) return;
    if (daCapo) $('#totale').textContent = '';
    $('#fondo').replaceChildren(errore(e, () => { occupato = false; carica(); })); // resta fermo finché non si riprova
  }
}
let visibile = false;
new IntersectionObserver(v => { visibile = v.at(-1).isIntersecting; if (visibile && $('#griglia').children.length) carica(); }, { rootMargin: '800px' }).observe($('#fondo'));

// ---------- scheda ----------
let aperta = 0;
function apri(g) {
  const mia = ++aperta;
  const offerte = el('div', { class: 'offerte' });
  const d = $('#scheda');
  const info = [g.autori, g.uscita && conAnno(g.uscita * 1000), g.voto != null && g.recensioni && `${g.voto}% di ${g.recensioni.toLocaleString('it-IT')} recensioni positive`].filter(Boolean);
  d.replaceChildren(
    el('button', { class: 'chiudi', 'aria-label': 'Chiudi', onclick: () => d.close() }, '×'),
    el('div', { class: 'banner' }, immagine(g.banner)),
    el('div', { class: 'dentro' },
      el('h2', { id: 'scheda-nome' }, g.nome), segnoMio(g.id), el('p', { class: 'nota' }, info.join(' · ')), el('p', {}, g.descrizione), offerte,
      el('div', { class: 'azioni' }, tastoLista(g, 'primo'), el('button', { onclick: () => apriAI([g]) }, 'Cerca buoni con l’AI'))));
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  const cerca = async () => {
    offerte.replaceChildren(el('p', { class: 'attesa' }, 'Confronto i negozi…'));
    try {
      const p = await api('prezzi?id=' + g.id);
      if (mia !== aperta) return;
      mostraOfferte(offerte, p);
    } catch (e) { if (mia === aperta) offerte.replaceChildren(errore(e, cerca)); }
  };
  cerca();
}
function mostraOfferte(dove, p) {
  const { gioco: g, offerte } = p;
  const parti = [el('h3', {}, 'Dove costa meno')];
  if (g.gratis) parti.push(el('p', {}, 'Questo gioco è gratis. ', esterno(g.link, 'Aprilo su Steam')));
  else if (!offerte.length) parti.push(el('p', {}, g.inArrivo ? 'Non è ancora uscito. ' : 'Nessuna offerta trovata. ', esterno(g.link, 'Guardalo su Steam')));
  else parti.push(el('ul', {}, offerte.map((o, i) => el('li', {}, el('a', { href: o.link, target: '_blank', rel: 'noreferrer', class: i ? '' : 'migliore' },
    el('span', {}, o.negozio, o.rivenditore ? el('small', {}, ` rivenditore, ${o.dettaglio}`) : null), el('span', { class: 'meno' }, o.sconto > 0 ? `-${o.sconto}%` : ''), el('strong', {}, circa(o)))))));
  if (offerte.some(o => !o.esatto)) parti.push(el('p', { class: 'nota' }, 'I prezzi con “circa” sono stimati dal listino USA: quello italiano lo vedi aprendo il negozio.'));
  if (offerte.some(o => o.rivenditore)) parti.push(el('p', { class: 'nota' }, 'I rivenditori sono privati che vendono chiavi: costano spesso meno, ma alla cassa può aggiungersi una commissione e la garanzia è minore. Controlla venditore, paese e programma di attivazione.'));
  if (p.avviso) parti.push(el('p', { class: 'nota' }, p.avviso));
  if (g.sconto && g.fine) parti.push(el('p', { class: 'nota' }, `Lo sconto su Steam finisce il ${giorno(g.fine * 1000)}.`));
  if (p.minimo && offerte.length) parti.push(el('p', { class: 'nota' }, `Prezzo più basso mai visto: circa ${euro(p.minimo.prezzo)} (${conAnno(p.minimo.data * 1000)}).`));
  if (!g.gratis) parti.push(el('p', { class: 'nota' }, esterno(p.confronto, 'Altri negozi e storico su IsThereAnyDeal')));
  if (!g.gratis) parti.push(el('p', { class: 'nota' }, 'Cerca anche su ', p.ricerche.flatMap((r, i) => [i ? ', ' : '', esterno(r.link, r.nome)]), '. Questi siti non lasciano leggere i prezzi all’app.'));
  dove.replaceChildren(...parti);
}

// ---------- pagina lista ----------
let giroLista = 0;
async function disegnaLista() {
  const mio = ++giroLista, righe = $('#righe'), giochi = lista;
  $('#conto').hidden = !giochi.length;
  if (!giochi.length) {
    righe.replaceChildren(el('div', { class: 'vuoto' }, el('p', {}, listaPronta ? 'Non hai ancora scelto giochi. Premi + su una copertina e qui trovi il link più conveniente per ognuno.' : 'Carico la lista…'),
      el('button', { onclick: () => vista('catalogo') }, 'Vai al catalogo')));
    return;
  }
  const posti = giochi.map(g => {
    const offerta = el('div', { class: 'offerta' }, el('span', { class: 'attesa' }, 'Confronto i negozi…'));
    return { g, offerta, riga: el('article', { class: 'riga' }, el('button', { class: 'mini', 'aria-label': 'Apri ' + g.nome, onclick: () => apri(g) }, immagine(g.banner)),
      el('h3', {}, g.nome, ' ', segnoMio(g.id)), offerta, el('button', { class: 'togli', 'aria-label': 'Togli dalla lista: ' + g.nome, onclick: () => cambia(g) }, '×')) };
  });
  righe.replaceChildren(...posti.map(p => p.riga));
  const scelte = new Map(); let fatti = 0, falliti = 0;
  const conto = () => {
    const o = [...scelte.values()].filter(Boolean);
    const somma = o.reduce((t, x) => t + x.prezzo, 0), pieno = o.reduce((t, x) => t + Math.max(x.pieno, x.prezzo), 0);
    $('#somma').textContent = (o.some(x => !x.esatto) ? 'circa ' : '') + euro(somma);
    $('#risparmio').textContent = pieno > somma ? `Risparmi ${euro(pieno - somma)} sul prezzo pieno` : '';
    const senza = fatti - falliti - o.length;
    $('#stato-lista').textContent = [fatti < giochi.length && `Confrontati ${fatti} giochi su ${giochi.length}…`,
      senza && `${senza} senza prezzo, non ${senza === 1 ? 'contato' : 'contati'}.`, falliti && `${falliti} non ${falliti === 1 ? 'caricato' : 'caricati'}.`].filter(Boolean).join(' ');
    $('#copia').disabled = fatti < giochi.length || !o.length;
  };
  conto();
  $('#copia').onclick = async () => {
    const testo = giochi.filter(g => scelte.get(g.id)).map(g => { const o = scelte.get(g.id); return `${g.nome}: ${o.prezzo ? circa(o) : 'gratis'} su ${o.negozio}\n${o.link}`; }).join('\n\n');
    try { await navigator.clipboard.writeText(testo); avvisa('Link copiati'); } catch { avvisa('Copia non riuscita'); }
  };
  await Promise.all(posti.map(async ({ g, offerta }) => {
    try {
      const p = await api('prezzi?id=' + g.id);
      if (mio !== giroLista) return;
      const o = p.offerte[0] || (p.gioco.gratis ? { negozio: 'Steam', prezzo: 0, pieno: 0, esatto: true, link: g.link } : null);
      scelte.set(g.id, o);
      offerta.replaceChildren(...(o ? [el('span', { class: 'cartellino' }, el('strong', {}, o.prezzo ? circa(o) : 'Gratis')), esterno(o.link, `Apri ${o.negozio}`, 'vai')]
        : [el('span', { class: 'nota' }, p.gioco.inArrivo ? 'Non ancora uscito' : 'Nessuna offerta')]));
    } catch (e) { if (mio !== giroLista) return; falliti++; offerta.replaceChildren(el('span', { class: 'nota' }, e.message)); }
    fatti++; conto();
  }));
}
$('#ai-lista').onclick = () => apriAI(lista);

// ---------- AI ----------
// Google AI (Gemini) risponde senza chiavi né account; si apre dentro l'app come i negozi.
function apriAI(giochi) {
  const nomi = giochi.slice(0, 25).map(g => '- ' + g.nome).join('\n');
  const domanda = `Cerca sul web il modo più economico per comprare oggi in Italia, su PC:\n${nomi}\n\nVoglio codici sconto e buoni ancora validi, cashback, bundle e abbonamenti che li includono. Confronta sia i negozi ufficiali sia i rivenditori come Eldorado, G2A, Kinguin, Eneba e Instant Gaming, e indica quali sono rivenditori. Per ogni proposta dammi il link diretto, il prezzo finale in euro, la scadenza e la fonte. Se non riesci a verificare un codice, scrivilo chiaramente.`;
  window.open('https://www.google.com/search?udm=50&q=' + encodeURIComponent(domanda), '_blank', 'noreferrer');
}

// ---------- gratis ----------
async function caricaGratis() {
  const dove = $('#elenco-gratis');
  dove.replaceChildren(el('p', { class: 'attesa' }, 'Carico…'));
  try {
    const d = await api('gratis');
    dove.replaceChildren(...(d.length ? d.map(g => el('a', { href: g.link, target: '_blank', rel: 'noreferrer', class: g.adesso ? '' : 'dopo' }, immagine(g.immagine),
      el('h3', {}, g.nome), el('span', { class: 'cartellino' + (g.adesso ? '' : ' spento') }, el('strong', {}, g.adesso ? `Gratis fino al ${giorno(g.al)}` : `Dal ${giorno(g.dal)}`)))) : [el('p', {}, 'In questo momento non ci sono giochi gratis.')]));
  } catch (e) { dove.replaceChildren(errore(e, caricaGratis)); }
}

// ---------- comandi ----------
function vista(nome) {
  for (const s of ['catalogo', 'gratis', 'lista']) $('#' + s).hidden = s !== nome;
  for (const b of document.querySelectorAll('nav [data-vista]')) b.dataset.vista === nome ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  scrollTo(0, 0);
  if (nome === 'gratis') caricaGratis();
  if (nome === 'lista') disegnaLista();
}
for (const b of document.querySelectorAll('nav [data-vista]')) b.onclick = () => vista(b.dataset.vista);
let attesa;
const cerca = () => { clearTimeout(attesa); if ($('#catalogo').hidden) vista('catalogo'); carica(true); };
$('#q').addEventListener('input', () => { clearTimeout(attesa); attesa = setTimeout(cerca, 450); });
$('#ricerca').addEventListener('submit', e => { e.preventDefault(); cerca(); });
for (const s of ['#tag', '#max', '#ordine', '#sconti']) $(s).addEventListener('change', cerca);
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d) d.close(); });
$('#scheda').addEventListener('close', () => aperta++);

carica(true);
api('generi').then(g => $('#tag').append(...g.map(t => el('option', { value: t.id }, t.nome)))).catch(() => avvisa('Generi non disponibili'));
(async function leggiLista() {
  try { lista = await api('lista'); listaPronta = true; aggiornaTasti(); if (!$('#lista').hidden) disegnaLista(); }
  catch { avvisa('Lista non caricata, riprovo…'); setTimeout(leggiLista, 5000); }
})();
