# bnb-ops Roadmap

## ✅ Done (giugno 2026)

- [x] Sistema cleaner bot (login PIN, flow biancheria, modifica entro 24h, segnala problema)
- [x] Sistema magazziniere bot (/consegne, conferma/skip/problema, delivery report 16:00)
- [x] Sistema manager bot (cleaner assente, flow multi-step)
- [x] Geocoding pipeline + pagina /map con Leaflet
- [x] Dashboard 7 pagine principali
- [x] Deploy Railway (dashboard + workers)
- [x] DB Supabase + sync Airtable orario + iCal ogni 30 min
- [x] Fix critico duplicati Booking (128K → 846) via constraint composito
- [x] Bot Manager creato per testing (PIN 580296)
- [x] Bot Magazzino creato per testing (PIN 475829)
- [x] Layout 2 colonne form modifica cleaner/apartment
- [x] Calendar: numGuests visualizzato (anche se dato non viene da iCal)
- [x] Calendar: date soggiorno al posto del nome ospite + card intersecate
- [x] Calendar: ricerca testuale per nome apt

## 🔴 Quick win prossimi
- [ ] CRUD iCal URLs in dashboard (aggiungi feed senza Airtable) - 1-2h
- [ ] CRUD biancheria items per apt + voci custom + propaga al bot cleaner - 3-4h

## 🟡 Feature operative core

### Pulizie
- [ ] Pagina "Pulizie di domani" (manager assegna cleaner+orario, conferma → Telegram) - 4-6h
- [ ] Foto fine pulizia cleaner → proprietario via Telegram - 4-6h
- [ ] Classifica priorità appartamenti (drag-and-drop card) - 3-4h

### Modulo Fattorini (sezione nuova)
- [ ] Sezione Fattorini + 3 bot Telegram nuovi - 8-12h
- [ ] Pagina Accessi (schema + UI, info per fattorini su come accedere alle case) - 2-3h
- [ ] Tab Biancheria sporca/pulita posizione fisica per apt + Airtable - 2-3h
- [ ] Pagina Check-In di persona (schema + UI) - 2-3h

## 🟢 Go-live preparation

### Stabilità
- [ ] Backup Supabase automatici
- [ ] Monitoring (UptimeRobot + Sentry)
- [ ] Spegnere worker locale per sempre

### Anagrafiche reali
- [ ] Creare manager reale (cancellare "Manager Test" PIN 580296)
- [ ] Creare magazziniere reale (cancellare "Magazziniere Test" PIN 475829)
- [ ] Rigenerare 22 PIN cleaner reali e distribuirli
- [ ] Disattivare DEMO_MODE

### Security
- [ ] Ruotare credenziali esposte in chat (Supabase, Airtable, 3 token Telegram)

### Dati
- [ ] Signora popola: 4 apt Monza zona vuota, 9 apt totali no zona, VIA MILLELIRE 20 kit vuoto
- [ ] Correggere 6 coordinate NEEDS_REVIEW + 5 PENDING/FAILED dalla mappa
- [ ] Bonificare 171 cleaning passate ancora SCHEDULED

### Documentazione
- [ ] Manuale signora (uso dashboard)
- [ ] Manuale cleaner (uso bot)
- [ ] Manuale magazziniere
- [ ] Runbook (rotazione PIN, fix problemi comuni)

## 🚀 Future feature (gap dal PDF originale)

- [ ] Touchpoint Host
- [ ] Foto bagno/cucina nel bot cleaner
- [ ] Ordine geografico ottimale magazziniere
- [ ] Storico/KPI/Analytics
- [ ] Survey 45gg post-check-out
- [ ] Riconciliazione magazzino mensile

---

_Ultimo aggiornamento: 2026-06-16_
