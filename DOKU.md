# BaDi Darts – Projekt-Doku (Single Source of Truth)

Kompakte Referenz für zukünftige AI-Sessions. **Kein Fließtext** – nur Fakten & Architektur.

## Tech-Stack & Dual-Design
- Frontend: React 19, TypeScript (strict), Vite 6, Tailwind CSS v4, Framer Motion, Lucide Icons, `qrcode.react`
- Themes (`localStorage`, `html[data-theme]`):
  - **`glass` (Glass & Focus):** Dark Glassmorphism (`#041214` → `#072420`, `.glass-card`, `.glass-panel`, `.glass-key` ohne Per-Key-Blur)
  - **`pro_arena` (Pro-Arena / Tournament OLED):** Tiefschwarz (`#050708`), scharfe Kanten (`rounded-lg`), `bg-zinc-900`/`border-zinc-800`, Gold/Amber-Highlights, `uppercase tracking-wide`
- Backend / Sync: **Firebase Cloud Firestore** (`onSnapshot`) + **Anonymous Auth**; LocalStorage-Fallback ohne `.env`
- PWA: `public/manifest.json` (`orientation: "any"`), `public/sw.js` (Build-Time Cache-Stamping, `manifest.json` uncached), Auto-Update
- Live-URL / CI: `https://zashun.github.io/badi-darts/` (`.github/workflows/deploy.yml` bei Push auf `main`)
- Audio / Haptik: Vollständiges Studio-Voice-Pack (137 MP3s in `public/audio/de/`, `en/`, `special/` — 7 englische PDC-Specials via Gemini `Fenrir`, 130 DE/EN-Clips via `edge-tts` `ConradNeural`/`RyanNeural`, `-14 LUFS`) + **Cloudflare Worker TTS-Proxy** (`workers/tts-proxy/`, `VITE_TTS_WORKER_URL`) + `IndexedDB`-Cache (`voiceCache.ts`) für dynamische Spielernamen, Web Speech Fallback, Web Audio API Master-Bus mit `DynamicsCompressorNode`-Limiter (**0–200 % Boost**), `navigator.vibrate`

## Key-Files (1 Zeile pro Datei)
- `index.html` – Titel `BaDi Darts`, Dark-Mode, Safe-Area-Viewport, PNG-Favicon & Manifest
- `firebase.json` / `firestore.rules` / `firestore.indexes.json` – Auth (`anonymous`), Club-PIN-Hash, per-Device Ownership, Rate-Limits, `matches` Path D (Stale/Admin-Closure inkl. Legacy)
- `scripts/stamp-sw.mjs` / `scripts/hash-pin.mjs` / `scripts/generate-voice-pack.mjs` – SW-Version-Stamping / SHA-256-PIN-Hash-CLI / einmaliger Gemini-TTS-Voice-Pack-Generator (`GEMINI_API_KEY` nur per Env!)
- `workers/tts-proxy/` – Optionaler Cloudflare Worker (`POST /tts/name`, `X-Club-Pin-Hash`, Edge-Cache) für dynamische Spielernamen-Ansagen
- `src/index.css` – Tailwind v4, GPU-beschleunigter `.glass-bg-layer` (60fps Scroll ohne Per-Card-Blur) & Theme B (`html[data-theme="pro_arena"]` OLED Overrides)
- `src/main.tsx` – React-Root + `screen.orientation.unlock()`
- `src/App.tsx` – `PinGate`, 5-Tab-Nav (`home`/`join`/`live`/`history`/`settings` + `setup`/`training`/`tournament`), Double-Back-Guard, Auto-Resume (inkl. Turnier-Match-Recovery & 3h-Stale)
- `src/types/darts.ts` – DB-Typen (`owner_device_uid`, `host_device_uid`, `device_uid`), `legsToWin: 1..5`, `lastVisitPoints`/`Hits`
- `src/game/constants.ts` – Echte Board-Reihenfolge, SVG-Koordinaten, Dart-Labels, deutsche Speech-Texte
- `src/game/checkouts.ts` – PDC-Double-Out-Tabelle (2–170), `getCheckoutAlternatives` (bis 3 Routen), Summen-Zerlegung
- `src/game/engine.ts` – Event-Sourced Engine, `Single/Double In`, `Single/Double/Master Out`, `STALE_MATCH_TIMEOUT_MS` (3h), `isMatchStale`/`isMatchEffectivelyLive`
- `src/game/bot.ts` – Realistischer Dart-Bot (2D-Gauß-Streuung auf mm-Board mit `DARTBOARD_ORDER`, Checkouts aus `checkouts.ts`, Ø 30–95, **Form-Dynamik** `constant`/`normal ±10%`/`wild ±20%` pro Leg, **3s Spielerwechsel-Countdown + 1,3–1,65s Delay**, Bot-ID `bot-avg<NN>-<code:const|norm|wild>-*` ohne Firestore-Rules-Änderung)
- `src/game/training.ts` – Lokale Trainings-Engine + `localStorage`-PB (`badi_darts_training_v1`): **Bob's 27**, **Checkout-Trainer** (3/6 Darts, Double-Out + Bust), **100 Darts at X**
- `src/game/tournament.ts` – Lokale Turnier-Engine (`badi_darts_tournament_v1`): **Liga** (Round-Robin, Hin-/Rückrunde, Live-Tabelle 2-Pkt-Regel) & **K.o.-Baum** (4/8er Bracket, Freilose, längeres Finale)
- `src/services/firebase.ts` / `access.ts` / `repository.ts` – Firebase Init, Anonymous Auth + PIN + `verifyClubPinForAdmin` + `getVerifiedMemberPinHash`, **atomare** Batches (`commitThrowsAndMatchStatus`, `commitUndoAndMatchStatus`), `deleteMatchCompletely`, 3h-Auto-Close, `limitToLast(50)` Chat
- `src/services/settings.ts` / `voiceCache.ts` – Persistenter `useAppSettings()` Store (`theme`, `voiceLanguage` `de`/`en`, `ttsWorkerUrl`, `volume` 0–2, Chat/WakeLock/Anim) & matchübergreifender `IndexedDB`-Namens-Audio-Cache
- `src/hooks/useMatchSync.ts` / `useWakeLock.ts` – Serialisierte Action-Queue (verhindert verlorene Würfe beim schnellen Tippen!), Remote-Sync, `announceNextPlayer`, Screen Wake Lock
- `src/components/Header.tsx` / `BottomNav.tsx` – Theme-aware Top-Bar (`PRO SCOREBOARD` & `ONLINE · LIVE-SYNC` in Pro-Arena) & 5-Tab Bottom-Nav
- `src/components/HomeView.tsx` – Theme-aware Startscreen (inkl. `Training & Warm-up` & `Turnier starten` mit Aktiv-Badge; 5-Tab-Bottom-Nav bleibt unverändert)
- `src/components/MatchSetup.tsx` – 2-Spalten-Setup (`Single/Double In`, `Single/Double/Master Out`, `Best of 1/3/5/7`), `+ Bot hinzufügen` (Ø 30–95 + `Konstant`/`Normal`/`Wild`), Privacy-Toggles
- `src/components/TrainingHubView.tsx` – Theme-aware Trainings-Hub mit Mode-Setup-Sheets (aufklappbares „So funktioniert's“), PB-Anzeige & schnellen Touch-UI-Spielen
- `src/components/TournamentView.tsx` – Theme-aware Turnier-Setup (3–8 Spieler inkl. Bots, Form-Dynamik & **+ QR/Code-Einladung** für externe Geräte) + Live-Tabelle/Spielplan + scrollbarer K.o.-Baum (Start direkt oder als Multi-Device Live-Lobby)
- `src/components/LiveMatchesView.tsx` – `Live`-Tab (filtert >3h inaktive Matches aus, Admin-Button für fremde Live-Matches)
- `src/components/SettingsView.tsx` – `DESIGN / THEME` Switcher (`Pro-Arena (OLED)` / `Glass & Focus`), Audio/Boost (0–200%)/Voice-Picker, Chat-Toggles, Wake-Lock, PWA-Update
- `src/components/Scoreboard.tsx` – Theme-aware Scorecards (`Ø` + **`Letzte: XX`** direkt nebeneinander, Darts/Gesamtpunkte, Bot-Badge, Live-Checkout-Banner mit Gold-Akzent in Pro-Arena)
- `src/components/Dartboard.tsx` – Exakte SVG-Scheibe (einklappbar), optional abschaltbarer Pfeilflug
- `src/components/Keypad.tsx` – Fluid vollflächiges `auto-rows-fr`-Pad (alle Modi, Theme-aware, dehnt sich bei eingeklapptem Board animiert aus)
- `src/components/ActiveMatchView.tsx` – 2-Spalten-Dashboard (animierte Spaltenbreite `45%`↔`58%`), `CurrentVisitBar`, Bot-Schleife, Turnier-Rückkehr, Sync-Warnbanner, `prefetchMatchPlayerVoices`, Live-Historie, Chat-Drawer
- `src/components/HistoryView.tsx` / `MatchDetailView.tsx` / `LobbyView.tsx` / `PinGate.tsx` – Historie (`Alle/Live/Beendet/Abgebrochen/Privat`), Details + **Admin-PIN Match-Löschen** & Beenden, QR-Lobby, PIN-Gate

## Firestore Collections & Regeln
- `_config/access` (Server-only), `members/{uid}` (Rate-Limits: Spieler 2s, Match 5s, Chat 10s), `players/{id}` (per Gerät), `matches/{id}` (Paths A/B/C/D + **`delete` für `isApprovedMember()`**), `match_players/{id}`, `throws/{id}`, `spectators/{uid}`, `chat_messages/{id}` (`delete` für Admin-Bereinigung).

## Regel für zukünftige Edits
- **Keinen echten Club-PIN in Code, Rules oder Doku speichern!**
- Bei strukturellen Änderungen (Dateien, Schema/Rules, Spielregeln, Sync) **`DOKU.md` im selben Commit aktualisieren** (knapp halten).
