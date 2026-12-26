import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { avvia, calcolaOfferte, idSteam, leggiAccount, leggiPosseduti, leggiEldorado, leggiEneba, leggiGratis, leggiIdRisultati, normale, semplifica, sempreGratis } from '../server.js';

test('risultati di ricerca: salta le raccolte e i doppioni', () => {
  const r = id => `<a href="x" data-ds-appid="${id}" class="search_result_row x">`;
  assert.deepEqual(leggiIdRisultati(r('10') + r('10') + r('1,2') + r('20')), { righe: 4, id: [10, 20] });
});

const nomi = { 1: 'Steam', 7: 'GOG' };
const scheda = gog => ({ deals: [{ storeID: '1', dealID: 'a', price: '10', retailPrice: '50', savings: '80' }, { storeID: '7', dealID: 'b', price: gog, retailPrice: '50', savings: '80' }], cheapestPriceEver: { price: '5', date: 1 } });
const gioco = { prezzo: 1200, pieno: 6000, sconto: 80, link: 'l' };

test('stima dal listino italiano; a parità vince il prezzo esatto', () => {
  const p = calcolaOfferte(gioco, scheda('10'), nomi, 0.9);
  assert.deepEqual(p.offerte.map(o => [o.negozio, o.prezzo]), [['Steam', 1200], ['GOG', 1200]]);
  assert.equal(p.minimo.prezzo, 600);
  assert.equal(calcolaOfferte(gioco, scheda('8'), nomi, 0.9).offerte[0].negozio, 'GOG');
});
test('senza prezzo Steam usa il cambio; senza scheda resta Steam', () => {
  assert.equal(calcolaOfferte({ prezzo: null }, scheda('10'), nomi, 0.9).offerte[0].prezzo, 900);
  assert.equal(calcolaOfferte(gioco, null, {}, 1).offerte.length, 1);
});
test('catalogo: via i giochi sempre gratis, non quelli regalati per un periodo', () => {
  const g = (is_free, prezzo) => sempreGratis(semplifica({ appid: 1, name: 'a', is_free, best_purchase_option: prezzo }));
  assert.equal(g(true), true);
  assert.equal(g(true, { final_price_in_cents: '0', original_price_in_cents: '1999', discount_pct: 100 }), false);
  assert.equal(g(false, { final_price_in_cents: '1999' }), false);
  assert.equal(g(false), false); // non ancora in vendita
});
test('giochi gratis: adesso e prossimi, non quelli solo scontati', () => {
  const o = (s, e, p = 0) => [{ promotionalOffers: [{ startDate: s, endDate: e, discountSetting: { discountPercentage: p } }] }];
  const g = leggiGratis([
    { title: 'B', promotions: { promotionalOffers: [], upcomingPromotionalOffers: o('2026-02-01', '2026-02-08') } },
    { title: 'A', productSlug: 'a/home', promotions: { promotionalOffers: o('2026-01-01', '2026-01-08'), upcomingPromotionalOffers: [] } },
    { title: 'C', promotions: { promotionalOffers: o('2026-01-01', '2026-01-08', 50) } }, { title: 'D', promotions: null },
  ], Date.parse('2026-01-03'));
  assert.deepEqual(g.map(x => [x.nome, x.adesso]), [['A', true], ['B', false]]);
  assert.equal(g[0].link, 'https://store.epicgames.com/it/p/a');
});
test('la lista si salva solo dalla finestra dell’app', async () => {
  const dati = await mkdtemp(path.join(os.tmpdir(), 'palsconti-'));
  const s = await avvia({ dati });
  const casa = `http://127.0.0.1:${s.address().port}`;
  const metti = origin => fetch(casa + '/api/lista', { method: 'PUT', headers: { origin }, body: '[5,5,"x",-1,7]' });
  assert.equal((await metti('https://altro.example')).status, 403);
  assert.equal((await metti(casa)).status, 200);
  assert.equal(await readFile(path.join(dati, 'lista.json'), 'utf8'), '[5,7]');
  const stato = await new Promise(ok => http.get(casa, { headers: { host: 'altro.example' } }, r => { r.resume(); ok(r.statusCode); }));
  assert.equal(stato, 403);
  assert.equal((await fetch(casa + '/..%2fserver.js')).status, 404);
  s.closeAllConnections(); s.close();
});

test('vince il rivenditore se costa meno, il negozio ufficiale a parità', () => {
  const chiave = prezzo => ({ negozio: 'Eldorado', prezzo, esatto: true, rivenditore: true });
  assert.equal(calcolaOfferte(gioco, null, {}, 1, [chiave(900)]).offerte[0].negozio, 'Eldorado');
  assert.equal(calcolaOfferte(gioco, null, {}, 1, [chiave(900)]).offerte[0].sconto, 85);
  assert.equal(calcolaOfferte(gioco, null, {}, 1, [chiave(1200)]).offerte[0].negozio, 'Steam');
});
test('Eldorado: solo chiavi PC con prezzo in euro', () => {
  const v = (id, value) => ({ id, value, childTradeEnvironments: null });
  const dati = { a: { u: 'x/api/library/283/GiftCard', b: { tradeEnvironments: [{ id: '0', value: 'Global', childTradeEnvironments: [v('1', 'No Man’s Sky (PC) - Steam Key'), v('2', 'GTA 6 (Xbox) - Xbox Key')] }] } },
    b: { u: 'x/283/topOffersPrices', b: [{ tradeEnvironmentId: '1', price: { amount: 17.061, currency: 'EUR' } }, { tradeEnvironmentId: '2', price: { amount: 5, currency: 'EUR' } }] } };
  const c = leggiEldorado(`<script id="s" type="application/json">${JSON.stringify(dati)}</script>`);
  assert.equal(c.size, 1);
  assert.equal(c.get(normale("No Man's Sky")).prezzo, 1707);
  assert.throws(() => leggiEldorado('<html></html>'));
});
test('Eneba: scarta console, altre edizioni, altri paesi ed esauriti', () => {
  const p = (t, prezzo) => `<a class="x" title="${t}" href="/it/k"></a><span>${t}</span><a class="y" title="${t}" href="/it/k">Da</a> 59,99 € -50% ${prezzo}<button>Aggiungi al carrello</button>`;
  const html = p('Elden Ring (PC) Steam Key EUROPE', '29,93 €') + p('Elden Ring XBOX LIVE Key EUROPE', '9,00 €') + p('ELDEN RING Deluxe Edition Steam Key GLOBAL', '8,00 €') + p('Elden Ring Steam Key UNITED STATES', '7,00 €')
    + '<a title="Elden Ring Steam Key GLOBAL" href="/it/z"></a> 5,00 € Esaurito';
  assert.equal(leggiEneba(html, 'ELDEN RING').prezzo, 2993);
  assert.equal(leggiEneba(html, 'Hades'), null);
});

test('account Steam: nome, giochi e link da aprire nell\'app', () => {
  assert.equal(leggiAccount('<div data-userinfo="{&quot;logged_in&quot;:true,&quot;account_name&quot;:&quot;leo&amp;co&quot;}">'), 'leo&co');
  assert.equal(leggiAccount('<div data-userinfo="{&quot;logged_in&quot;:false}">'), null);
  assert.equal(leggiAccount('niente'), null);
  assert.deepEqual(leggiPosseduti({ rgOwnedApps: [10, 20, 10, 'x'] }), [10, 20]);
  assert.throws(() => leggiPosseduti({}));
  assert.equal(idSteam('https://store.steampowered.com/app/1174180/'), '1174180');
  assert.equal(idSteam('https://store.steampowered.com/login/'), null);
  assert.equal(idSteam('https://evil.example/https://store.steampowered.com/app/1/'), null);
});
