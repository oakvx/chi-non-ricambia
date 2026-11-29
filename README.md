# Chi non ricambia

App web (PWA) per Instagram: chi non ricambia il follow, chi ha smesso di seguirti, fan, richieste in sospeso, statistiche. Legge l'export ufficiale dei dati di Instagram **direttamente nel browser**: nessun login, nessuna password, nessun dato inviato a server.

**Sito:** https://oakvx.github.io/chi-non-ricambia/

## Funzioni
- **Liste**: Non ricambiano · Fan · Richieste inviate · Richieste ricevute · Smessi di recente · Tenuti — con ricerca, ordinamento per data, copia e CSV.
- **Fatto / Tieni**: segna chi hai già tolto e chi vuoi continuare a seguire.
- **Modalità veloce**: un profilo alla volta, con contatore giornaliero e promemoria per le pause.
- **Novità**: confronto con l'export precedente (chi ha smesso di seguirti, nuovi follower).
- **Statistiche**: numeri, reciproci, follower nel tempo, persone seguite per anno, immagine per le storie.
- **Più account**, tema scuro, italiano/inglese, dati ricordati solo sul dispositivo (disattivabile).

## Sviluppo
- `npm test` — test unitari (parser, analisi, salvataggio, SEO, lingue).
- `npm run e2e` — test end-to-end con Playwright.
- `npm run build:static` — copia i testi italiani in `index.html` (da lanciare dopo aver modificato `src/i18n.js`).
- `npm start` — server locale su http://localhost:8080.

Font: Bricolage Grotesque (SIL OFL, `fonts/OFL.txt`). JSZip (MIT, `vendor/jszip-LICENSE.md`).
Progetto indipendente, non affiliato a Instagram o Meta.
