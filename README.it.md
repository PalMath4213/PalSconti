# PalSconti

[English](README.md) · **Italiano**

Un catalogo di oltre 175.000 giochi PC che ti dice dove ognuno costa meno. Per Linux e Windows, senza installare niente.

![Il catalogo](launcher/1.png)

- **Il prezzo più basso di ogni gioco**, confrontato tra Steam, Green Man Gaming, GOG, GameBillet e altri negozi, più i
  rivenditori di chiavi Eneba ed Eldorado.
- **Ricerca e filtri** per genere, prezzo e sconto. I giochi sempre gratis non ci sono.
- **La tua lista**: scegli i giochi che vuoi e vedi il prezzo migliore di ognuno.
- **Gratis su Epic Games**: i regali di adesso e i prossimi.
- **Cerca buoni con l'AI**: apre Google AI dentro l'app con la domanda già scritta.
- **Account Steam, se vuoi**: accedi sulla pagina di Steam e i giochi che hai già vengono segnati, o nascosti.
- **Gli sconti di Steam si aprono nell'app di Steam**, se è installata.
- **I negozi si aprono dentro l'app**, e un tasto passa la pagina al tuo browser.

## Scaricare

| Sistema | File | Come |
|---|---|---|
| Qualsiasi Linux | `PalSconti.AppImage` | rendilo eseguibile (proprietà del file, o `chmod +x`) e fai doppio clic |
| Windows 10/11 (sperimentale) | `PalSconti.exe` | doppio clic |

I due file sono nella pagina [Releases](../../releases/latest). Sono per PC a 64 bit (x86-64).

La versione per Windows finora è stata provata solo con Wine, non su un vero PC Windows. Il file non è firmato, quindi
SmartScreen può mostrare un avviso: scegli **Ulteriori informazioni** e poi **Esegui comunque**.

Dal terminale di Linux:

```bash
curl -fLO https://github.com/PalMath4213/PalSconti/releases/latest/download/PalSconti.AppImage
chmod +x PalSconti.AppImage
./PalSconti.AppImage
```

## Sui prezzi

- I prezzi con **~** o **circa** sono stimati: partono da quelli USA di [CheapShark](https://www.cheapshark.com).
  Controlla il prezzo finale nel negozio.
- Eneba si controlla quando apri un gioco o lo metti in lista, quindi lì il prezzo può essere più basso che nel catalogo.
- Su Eneba ed Eldorado vendono i privati: alla cassa può aggiungersi una commissione e ci sono meno garanzie. Controlla
  la regione e la piattaforma della chiave.
- G2A, Kinguin, Instant Gaming, Gamivo, K4G, Driffle e Loaded non lasciano leggere i prezzi all'app, quindi ci sono solo
  i link. G2A e Kinguin si aprono nel browser.
- L'AI può proporre codici scaduti o sbagliati. Provali prima di pagare.

## I tuoi dati

Non c'è nessun account PalSconti. La lista, gli accessi che fai nei negozi e l'elenco dei tuoi giochi Steam
restano sul tuo computer. PalSconti non vede mai la tua password di Steam.

## Licenza

[GPL-3.0](LICENSE). I caratteri Barlow hanno la [SIL Open Font License](ui/LICENZA-FONT.txt).

Nomi e copertine dei giochi e nomi dei negozi sono dei rispettivi proprietari. PalSconti non è collegato a nessuno di
questi negozi e non vende giochi.
