# BaDi Darts – Projekt-Doku (Single Source of Truth)

Kompakte Referenz für zukünftige AI-Sessions. **Kein Fließtext** – nur Fakten & Architektur.

## Tech-Stack
- Frontend: React 19, TypeScript (strict), Vite 6, Tailwind CSS v4, Framer Motion, Lucide Icons, `qrcode.react`
- Backend / Sync: **Firebase Cloud Firestore** (Modular SDK v11+, Realtime `onSnapshot`), LocalStorage-Fallback ohne `.env`
- PWA: `public/manifest.json`, `public/sw.js` (Build-Time Cache-Stamping + Auto-Update), `public/logo.png`, `icon-192.png`, `icon-512.png`
- Live-URL / CI: `https://zashun.github.io/badi-darts/` (`.github/workflows/deploy.yml` bei Push auf `main`)
- Audio / Haptik: Web Speech API (`de-DE`, Autoplay-Unlock bei Klick), `navigator.vibrate`
- Tests: Vitest (`npm test`)

## Key-Files (1 Zeile pro Datei)
- `index.html` – App-Titel `BaDi Darts`, Dark-Mode, Safe-Area-Viewport, PNG-Favicon & Manifest
- `vite.config.ts` – Vite + React + Tailwind v4, `base: process.env.VITE_BASE_PATH || '/'`
- `firebase.json` – Firestore-Konfig (`firestore.rules`, `firestore.indexes.json`)
- `firestore.rules` – Strikte Schema-Validierungsregeln für offenen Freundes-/Familien-Zugriff (ohne Login-Zwang)
- `firestore.indexes.json` – Index-Konfiguration (alle App-Queries nutzen Single-Field-Auto-Indizes)
- `.env.example` – 6 `VITE_FIREBASE_*` Variablen (API Key, Auth Domain, Project ID, Storage Bucket, Sender ID, App ID)
- `public/logo.png` – Offizielles BaDi-Darts-Logo (aus `BaDi Darts LOGO.jpeg` in 256px, Icons in 192px/512px)
- `scripts/stamp-sw.mjs` – Stempelt `__SW_CACHE_VERSION__` in `dist/sw.js` beim Build für zuverlässige Auto-Updates
- `.github/workflows/deploy.yml` – Test, GitHub-Pages-Build (`/badi-darts/`) + Firebase-Secrets & Auto-Deploy
- `src/index.css` – Tailwind v4, `color-scheme: dark`, `touch-action: manipulation`, Safe-Area-Helpers
- `src/main.tsx` – React-Root
- `src/services/pwa.ts` – Auto-Update-SW-Registrierung (sofort im Menü, 1-Tap-Banner im aktiven Match)
- `src/App.tsx` – Top-Level Navigation (`play`/`join`/`history`), `?join=CODE` Deep-Link, Mute-State
- `src/types/darts.ts` – DB-Typen, Match-Settings, `MatchState`, `ThrowEvent`, `VisitGroup`
- `src/game/constants.ts` – Echte Board-Reihenfolge, SVG-Koordinaten, Dart-Labels, deutsche Speech-Texte
- `src/game/checkouts.ts` – PDC-Double-Out-Tabelle (2–170), Single/Master-Solver, Summen-Zerlegung (0–180)
- `src/game/engine.ts` – Event-Sourced State-Engine (`computeMatchState`, `evaluateNextThrow`)
- `src/game/__tests__/engine.test.ts` – Unit-Tests für X01, Bust, Undo, Multi-Leg, Cricket, ATC, Checkouts
- `src/services/firebase.ts` – Firebase-App- & Firestore-Init + `isFirebaseConfigured` Guard
- `src/services/repository.ts` – Firestore CRUD, Atomic Batches, `onSnapshot`-Sync + LocalStorage-Fallback
- `src/services/speech.ts` – German Voice-Caller, `unlockSpeech()`, Mute-Persistenz
- `src/services/haptics.ts` – `triggerHaptic()` für Hit, Bonus, 180, Bust, Checkout, Undo
- `src/hooks/useMatchSync.ts` – Optimistische Updates, UUID-Deduplizierung, Initial-Load-Guard, Resync
- `src/components/Header.tsx` – `BaDi Darts` Logo & Header, Nav-Tabs, Live/Lokal-Status, Mute-Toggle
- `src/components/Dartboard.tsx` – Exakte SVG-Scheibe (einklappbar), Framer-Motion-Pfeilflug, Klick-Eingabe
- `src/components/Scoreboard.tsx` – X01-Karten + Live-Checkout, Cricket-Matrix (`/ X ○`), ATC-Fortschritt
- `src/components/Keypad.tsx` – Thumb-Zone (min. 48px): Einzel-Dart, Summen-Pad (X01), Cricket, ATC, Undo
- `src/components/MatchSetup.tsx` – Hero-Logo, Modus, Regeln, Pass & Play vs. Live-Lobby, Profile/Quick-Add
- `src/components/LobbyView.tsx` – Join-by-Code, Zuschauer-Option, QR-Code, Warteraum
- `src/components/ActiveMatchView.tsx` – Split-Layout (Board/Score oben, Keypad unten), Share-Modal, Winner-Overlay
- `src/components/HistoryView.tsx` – Öffentliche Liste aller Spiele (Filter: Alle/Live/Beendet)
- `src/components/MatchDetailView.tsx` – Spieler-Stats & Wurf-für-Wurf-Protokoll je Leg/Runde

## Firestore Collections
- `players/{playerId}`: `id`, `name`, `avatar_color`, `created_at`
- `matches/{matchId}`: `id`, `join_code`, `mode ('x01'|'cricket'|'around_the_clock')`, `is_single_device`, `settings`, `status ('lobby'|'playing'|'finished')`, `current_turn_player_id`, `winner_id`, `created_at`
- `matches/{matchId}/match_players/{mpId}`: `id`, `match_id`, `player_id`, `turn_order`, `is_host`, `player` (denormalisiert)
- `matches/{matchId}/throws/{throwId}`: `id`, `match_id`, `leg_number`, `round_number`, `player_id`, `dart_index (1..3)`, `segment (0..20|25)`, `multiplier (1..3)`, `score_value (0..60)`, `is_bust`, `is_undone`, `created_at`
- Realtime: 3 `onSnapshot`-Listener je Match (`matches/{id}`, `match_players`, `throws`); Initial-Load löst keine Animation/Sprache aus.

## Game-Logic & State
- **Event-Sourced:** `computeMatchState(match, matchPlayers, throws)` berechnet Stand nur aus `throws.filter(t => !t.is_undone)` (sortiert nach `leg_number`, `round_number`, `created_at`, `dart_index`).
- **Undo (`is_undone`):** `markThrowUndone(matchId, throwId)` setzt `is_undone = true`; alle Clients rechnen sofort synchron neu (auch über Spielerwechsel und nach Spielende).
- **X01:** `301|501|701`, `inMode: single|double`, `outMode: single|double|master`, `legsToWin: 1|2|3|5`. Bust annulliert gesamte Aufnahme; Leg-Anwurf rotiert `(legNumber - 1) % playerCount`.
- **Checkouts:** Live-Vorschlag bis 170 abhängig von `dartsLeft` und `outMode`. Numpad-Summe (`0–180`) wird in 1–3 gültige Darts zerlegt.
- **Cricket:** Ziele `20,19,18,17,16,15,25` (25=1 Mark, Bullseye=2 Marks); Überhang zählt nur bei ≥1 offenem Gegner (`standard`/`cut_throat`).
- **Around the Clock:** `1..20` (+ optional `25`), jeder Treffer auf aktuelles Ziel erhöht Index um 1.
- **Single vs. Multi-Device:** Beide speichern in Firestore. Single startet sofort (`playing`), Multi über `lobby` + 6-stelligen Join-Code + QR + `?join=CODE` + Zuschauer-Modus.
- **Deduplizierung:** Client-UUIDs + `localHandledThrowIdsRef` + `isInitial`-Flag verhindern doppelte Voice-/Haptic-Trigger.

## Regel für zukünftige Edits
- Bei jeder strukturellen Änderung (neue Datei, Schema-/Rules-Anpassung, Spielregel, Sync-Ablauf) **muss diese `DOKU.md` im selben Commit aktualisiert werden** (knapp halten, ca. 80–120 Zeilen).
