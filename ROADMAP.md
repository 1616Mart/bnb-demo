# bnb-ops Roadmap

## ✅ Done

### Foundation (giugno 2026 - prima settimana)
- [x] Sistema cleaner bot (login PIN, flow biancheria, modifica entro 24h, segnala problema)
- [x] Sistema magazziniere bot (/consegne, conferma/skip/problema, delivery report 16:00)
- [x] Sistema manager bot (cleaner assente, flow multi-step)
- [x] Geocoding pipeline + pagina /map con Leaflet
- [x] Dashboard 7 pagine principali
- [x] Deploy Railway (dashboard + workers)
- [x] DB Supabase + sync Airtable orario + iCal ogni 30 min
- [x] Fix critico duplicati Booking (128K → 846) via constraint composito

### Sessione 16 giugno 2026
- [x] Calendar: numGuests + date soggiorno + intersezione card
- [x] Calendar: ricerca testuale per nome apt (timeline+mese+lista)
- [x] Layout 2 colonne form modifica cleaner/apartment/manager/warehouse
- [x] CRUD iCal URLs in dashboard (no Airtable necessario)
- [x] CRUD biancheria per apt (quantità per voce LinenType)
- [x] Pagina /tomorrow: manager assegna cleaner+ora a cleaning di domani + invio Telegram
- [x] Foto fine pulizia: upload cleaner → Supabase Storage → invio Telegram al Host
- [x] Host bot Telegram (4° bot, login PIN, /pulizie history)
- [x] Dashboard /hosts: gestione PIN + rigenera + Telegram link
- [x] Courier bot Telegram (5° bot) + modello Courier
- [x] Dashboard /couriers: CRUD fattorini + sidebar
- [x] /tomorrow esteso con assegnazione courier alle delivery
- [x] Tab "Accessi" in /apartments/[id] (text-area libera per istruzioni accesso apt)
- [x] Tab "Posizione biancheria" pulita/sporca + sync Airtable read+write
- [x] /apartments/priority: drag-and-drop ranking 130 apt (@dnd-kit)
- [x] Tab "Check-In persona" in /apartments/[id] + override per booking specifico

## 🟡 Prossimi possibili task (da decidere)

### Operative
- [ ] **CRUD Managers** (pagina /managers, analoga a /couriers/hosts) - 2-3h
- [ ] **CRUD Magazzino + stock items** (interfaccia signora) - 3-4h
- [ ] **Dashboard Alerts/Problemi** (gestione segnalazioni cleaner) - 3-4h
- [ ] **Export CSV dati** (pulizie/booking/cleaner per Excel) - 2h
- [ ] **Storico cleaning per apt** (timeline + stats) - 3-4h

### Comunicazione esterna
- [ ] **Touchpoint Host** (notifica automatica WhatsApp/Email ai clienti) - 4-6h
- [ ] **Foto bagno/cucina** nel bot cleaner (separare dalla fine pulizia) - 2h
- [ ] **Survey 45gg post-check-out** automatico - 3-4h

### Avanzato
- [ ] **Ordine geografico ottimale** per magazziniere (TSP route) - 6-8h
- [ ] **Storico/KPI/Analytics** dashboard (grafici, trend) - 6-8h
- [ ] **Riconciliazione magazzino mensile** - 3-4h
- [ ] **Multi-magazziniere** (oggi è solo 1) - 4-6h

## 🟢 Go-live preparation (PRIMA del lancio reale)

### Stabilità
- [ ] Backup Supabase automatici
- [ ] Monitoring (UptimeRobot + Sentry)
- [ ] Spegnere worker locale per sempre

### Anagrafiche reali
- [ ] Creare manager reale (cancellare "Manager Test" PIN)
- [ ] Creare magazziniere reale (cancellare "Magazziniere Test" PIN)
- [ ] Creare 3 courier reali (cancellare "Fattorino 1/2/3" test)
- [ ] Rigenerare 22 PIN cleaner reali e distribuirli
- [ ] Rigenerare 42 PIN host reali e distribuirli
- [ ] Disattivare DEMO_MODE

### Security
- [ ] Ruotare credenziali esposte in chat:
  - Supabase password
  - Airtable token
  - 5 token Telegram bot (cleaner, manager, magazzino, host, courier)
  - Supabase service_role key

### Dati
- [ ] Signora popola: 4 apt Monza zona vuota, 9 apt totali no zona, VIA MILLELIRE 20 kit vuoto
- [ ] Correggere 6 coordinate NEEDS_REVIEW + 5 PENDING/FAILED dalla mappa
- [ ] Bonificare 171 cleaning passate ancora SCHEDULED
- [ ] Compilare info Accesso, Posizione biancheria, Check-in persona per i 130 apt
- [ ] Compilare priority order in /apartments/priority

### Documentazione
- [ ] Manuale signora (uso dashboard)
- [ ] Manuale cleaner (uso bot)
- [ ] Manuale magazziniere
- [ ] Manuale courier (fattorino)
- [ ] Manuale host (proprietario)
- [ ] Runbook (rotazione PIN, fix problemi comuni, deploy)

## 🔧 Test pendenti (NON ancora fatti end-to-end)

- [ ] /tomorrow: assegnazione cleaner+courier + invio Telegram funziona davvero
- [ ] Foto fine pulizia: cleaner manda foto → host riceve davvero su Telegram
- [ ] Bot Host: /start con PIN → /pulizie funziona
- [ ] Bot Courier: /start con PIN → /consegne mostra delivery assegnate
- [ ] /apartments/priority: drag&drop persiste dopo reload
- [ ] Tab Accessi: salva + Courier vede su /consegne
- [ ] Tab Posizione biancheria: salva + write-back Airtable funziona
- [ ] Tab Check-In persona: toggle + override booking funziona
- [ ] CRUD iCal: aggiungi nuovo feed → sync iCal worker lo legge
- [ ] CRUD biancheria: modifica qty → bot cleaner mostra nuovo numero

---

_Ultimo aggiornamento: 2026-06-16_
