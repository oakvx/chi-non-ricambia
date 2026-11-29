# Chi non ricambia

Sito web (PWA) che mostra chi segui su Instagram ma non ti segue. Funziona leggendo l'export ufficiale dei dati di Instagram **direttamente nel browser**: nessun login, nessuna password, nessun dato inviato a server.

## Come si usa
1. Instagram → Centro gestione account → Esporta le tue informazioni → solo "Follower e persone/Pagine seguite", formato **JSON**.
2. Apri il sito e carica il `.zip`.
3. Per ogni persona: "Apri profilo", togli il follow su Instagram, poi "✓ Fatto" (salvato sul dispositivo).

## Sviluppo
- `npm test`: test unitari (parser, lingue, salvataggio).
- `npm run e2e`: test end-to-end con Playwright (richiede `playwright` installato).
- `npm start`: server locale su http://localhost:8080.

## Pubblicazione
È un sito statico: basta caricare la cartella (senza `tests/`, `docs/`) su GitHub Pages, Netlify o Cloudflare Pages. Serve HTTPS perché l'app sia installabile.

Font: Bricolage Grotesque (SIL OFL, `fonts/OFL.txt`). JSZip (MIT, `vendor/jszip-LICENSE.md`).
Progetto indipendente, non affiliato a Instagram o Meta.
