# Design: app "chi non ti segue" per Instagram

## Intento
App gratuita per chiunque: mostra le persone che segui su Instagram ma che non ti seguono, così puoi smettere di seguirle a mano. Nessuna password, nessun dato che lascia il dispositivo.

## Obiettivi
- Guida per scaricare i dati da Instagram (formato JSON).
- Caricamento .zip (o following.json + followers_*.json), elaborato solo nel browser.
- Lista dei non-reciproci con ricerca, "Apri profilo", "✓ Fatto" (salvato in localStorage).
- Contatori: seguiti / follower / non ricambiano.
- Italiano e inglese (scelta del builder).
- Funziona bene su telefono, installabile in home (PWA).

## Non-obiettivi / anti-obiettivi
- Niente login Instagram, niente unfollow automatico, niente password (rischio ban).
- Niente server, niente upload dei dati.
- Solo Instagram.

## Vincoli
- Il dato è una fotografia al momento dell'export.
- Gestire formati export vecchi e nuovi (`relationships_following`, liste di `string_list_data`, username in `title` o `value`); riconoscere export HTML e spiegare di rifare in JSON.

## Approcci
- **Sito statico/PWA (scelto):** gratis, privacy totale, nessuna revisione store.
- App negli store: costi e rischio rifiuto.
- Bot di unfollow automatico: escluso, viola regole Instagram e richiede password.

## Lasciato al builder
Stack (scelta: HTML/CSS/JS senza framework, JSZip incluso localmente), stile grafico, nome.
