# PalSconti

**English** · [Italiano](README.it.md)

A catalogue of over 175,000 PC games that shows where each one costs less. Linux and Windows, nothing to install.
The app is in Italian, with prices for Italy.

![The catalogue](launcher/1.png)

- **The lowest price for each game**, compared across Steam, Green Man Gaming, GOG, GameBillet and other stores, plus the
  key resellers Eneba and Eldorado.
- **Search and filters** by genre, price and discount. Games that are always free are left out.
- **Your list**: pick the games you want and see the best price for each.
- **Free on Epic Games**: the current giveaways and the next ones.
- **Look for coupons with AI**: opens Google AI inside the app with the question already written.
- **Steam account, if you want**: sign in on Steam's own page and the games you already have are marked, or hidden.
- **Steam deals open in the Steam app** when it is installed.
- **Stores open inside the app**, and one button moves the page to your browser.

## Download

| System | File | How |
|---|---|---|
| Any Linux | `PalSconti.AppImage` | make it executable (file properties, or `chmod +x`), then double-click |
| Windows 10/11 (experimental) | `PalSconti.exe` | double-click |

Both files are on the [Releases](../../releases/latest) page. They are for 64-bit PCs (x86-64).

The Windows version has only been tested with Wine so far, not on a real Windows PC. The file is not signed, so
SmartScreen may show a warning: choose **More info**, then **Run anyway**.

From the Linux terminal:

```bash
curl -fLO https://github.com/PalMath4213/PalSconti/releases/latest/download/PalSconti.AppImage
chmod +x PalSconti.AppImage
./PalSconti.AppImage
```

## About the prices

- Prices marked **~** or **circa** are estimates: they come from US prices through [CheapShark](https://www.cheapshark.com).
  Check the final price in the store.
- Eneba is checked when you open a game or add it to your list, so the price there can be lower than in the catalogue.
- Eneba and Eldorado sell keys from private sellers: fees may be added at checkout and there are fewer guarantees. Check
  the region and the platform of the key.
- G2A, Kinguin, Instant Gaming, Gamivo, K4G, Driffle and Loaded don't let the app read their prices, so there are only
  links. G2A and Kinguin open in your browser.
- AI can suggest codes that are expired or wrong. Try them before you pay.

## Your data

There is no PalSconti account. Your list, the sign-ins you make in the stores and the list of your
Steam games stay on your computer. PalSconti never sees your Steam password.

## Run from source

You need Node.js. The code and its comments are in Italian.

```bash
npm install
npm start
```

`npm test` runs the tests, `npm run pacchetti` builds the two files.

## License

[GPL-3.0](LICENSE). The Barlow fonts are under the [SIL Open Font License](ui/LICENZA-FONT.txt).

Game names, covers and store names belong to their owners. PalSconti is not affiliated with any of these stores, and the
app does not sell games.
