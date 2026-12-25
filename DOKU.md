# BaDi Darts – Projekt-Doku (Single Source of Truth)

Kompakte Referenz für zukünftige AI-Sessions. **Kein Fließtext** – nur Fakten & Architektur.

## Tech-Stack
- Frontend: React 19, TypeScript (strict), Vite 6, Tailwind CSS v4, Framer Motion, Lucide Icons, `qrcode.react`
- Backend / Sync: **Firebase Cloud Firestore** (`onSnapshot`) + **Anonymous Auth** + optional **App Check** (reCAPTCHA v3); LocalStorage-Fallback ohne `.env`
- PWA: `public/manifest.json`, `public/sw.js` (Build-Time Cache-Stamping + Auto-Update), `public/logo.png`, `icon-192.png`, `icon-512.png`
- Live-URL / CI: `https://zashun.github.io/badi-darts/` (`.github/workflows/deploy.yml` bei Push auf `main`)
- Audio / Haptik: Web Speech API (`de-DE`, Autoplay-Unlock bei Klick), `navigator.vibrate`
- Tests: Vitest (`npm test`)

## Key-Files (1 Zeile pro Datei)
- `index.html` – App-Titel `BaDi Darts`, Dark-Mode, Safe-Area-Viewport, PNG-Favicon & Manifest
- `vite.config.ts` – Vite + React + Tailwind v4, `base: process.env.VITE_BASE_PATH || '/'`
- `firebase.json` – Auth (`anonymous: true`) & Firestore-Konfig (`firestore.rules`, `firestore.indexes.json`)
- `firestore.rules` – Auth + Club-PIN-Hash-Gate (`_config/access`, `members/{uid}`), Rate-Limits, strikte Schema-Validierung
- `firestore.indexes.json` – Index-Konfiguration (alle App-Queries nutzen Single-Field-Auto-Indizes)
- `.env.example` – 6 `VITE_FIREBASE_*` Keys + optional `VITE_FIREBASE_RECAPTCHA_SITE_KEY`
- `scripts/stamp-sw.mjs` – Stempelt `__SW_CACHE_VERSION__` in `dist/sw.js` beim Build für Auto-Updates
- `scripts/hash-pin.mjs` – CLI-Helper für `SHA-256("badi-darts-v1:" + pin)` bei PIN-Wechsel
- `.github/workflows/deploy.yml` – Test, GitHub-Pages-Build (`/badi-darts/`) + Secrets & Auto-Deploy
- `public/logo.png` – Offizielles BaDi-Darts-Logo (256px; PWA-Icons 192px/512px)
- `src/index.css` – Tailwind v4, `color-scheme: dark`, `touch-action: manipulation`, Safe-Area-Helpers
- `src/main.tsx` – React-Root
- `src/App.tsx` – Access-Gate (`PinGate`), Double-Back-to-Exit Guard, Auto-Resume aktiver Matches, Nav (`play`/`join`/`history`), `?join=CODE`
- `src/types/darts.ts` – DB-Typen, Match-Settings, `MatchState`, `ThrowEvent`, `VisitGroup`
- `src/game/constants.ts` – Echte Board-Reihenfolge, SVG-Koordinaten, Dart-Labels, deutsche Speech-Texte
- `src/game/checkouts.ts` – PDC-Double-Out-Tabelle (2–170), `getCheckoutAlternatives` (bis 3 Routen), Summen-Zerlegung (0–180)
- `src/game/engine.ts` – Event-Sourced State-Engine (`computeMatchState`, `evaluateNextThrow`)
- `src/game/__tests__/engine.test.ts` – Unit-Tests für X01, Bust, Undo, Multi-Leg, Cricket, ATC, Checkouts
- `src/services/firebase.ts` – Firebase-App, Auth, Firestore & optional App Check Init
- `src/services/access.ts` – Anonymous Auth, PIN-Hashing (SHA-256), `checkDeviceAccess()`, `unlockDeviceWithPin()`
- `src/services/pwa.ts` – Auto-Update-SW-Registrierung (sofort im Menü, 1-Tap-Banner im aktiven Match)
- `src/services/repository.ts` – Firestore CRUD, atomare Rate-Limit-Batches, `onSnapshot`-Sync + Local-Fallback
- `src/services/speech.ts` – German Voice-Caller, `unlockSpeech()`, Mute-Persistenz
- `src/services/haptics.ts` – `triggerHaptic()` für Hit, Bonus, 180, Bust, Checkout, Undo
- `src/hooks/useMatchSync.ts` – Optimistische Updates, UUID-Deduplizierung, Initial-Load-Guard, Resync
- `src/hooks/useWakeLock.ts` – Screen Wake Lock (Keep-Alive für aktive Matches, Lobbys & TV-Modus)
- `src/components/PinGate.tsx` – Mobile-First 6-stelliger Club-PIN-Gate mit Touch-Numpad
- `src/components/Header.tsx` – `BaDi Darts` Logo & Header, Nav-Tabs, Live/Lokal-Status, Mute-Toggle
- `src/components/Dartboard.tsx` – Exakte SVG-Scheibe (einklappbar), Framer-Motion-Pfeilflug, Klick-Eingabe
- `src/components/Scoreboard.tsx` – X01-Karten + prominenter Checkout-Banner (Alternativen), Cricket-Matrix, ATC-Fortschritt
- `src/components/Keypad.tsx` – Thumb-Zone (min. 48px): Einzel-Dart, Summen-Pad (X01), Cricket, ATC, Skip-Runde, Undo
- `src/components/MatchSetup.tsx` – Hero-Logo, Modus, Regeln, Live/Historie/Chat-Toggles, Pass & Play vs. Live-Lobby
- `src/components/LobbyView.tsx` – Join-by-Code, Re-Join für laufende Matches, Lobby-Abbruch, QR-Code, Warteraum
- `src/components/ActiveMatchView.tsx` – Responsive Split-Layout (Handy vertikal, Tablet-Querformat/PC 2-Spalten), Rundenzähler, Zuschauer-Counter, Live-Historie, Host-Privacy/Chat-Controls, Voice-Chat
- `src/components/HistoryView.tsx` – Tabs Alle/Live/Beendet/Privat (`Private Matches`), Runden, Höchstpunktzahl, CO
- `src/components/MatchDetailView.tsx` – Re-Join, Match beenden/fortsetzen, Privat/Öffentlich-Toggle, Stats & Wurf-Protokoll

## Firestore Collections & Anti-Bot-Schutz
- `_config/access` (Server-only): `pin_hash` (64-Hex SHA-256), `created_at` – Lesen/Update/Delete für Clients verboten; Einmal-`create` nur falls nicht existent.
- `members/{uid}`: `uid`, `pin_hash`, `created_at`, `last_player_at`, `last_match_at` – Create nur mit passendem `pin_hash`; Updates nur für Rate-Limit-Timestamps.
- `players/{playerId}`: `id`, `name`, `avatar_color`, `created_at`, `owner_device_uid` – pro Gerät isoliert (`where owner_device_uid == uid`), 2s Cooldown.
- `matches/{matchId}`: `id`, `join_code`, `mode`, `is_single_device`, `settings`, `status`, `current_turn_player_id`, `winner_id`, `created_at`, `host_device_uid`, `participant_device_uids[]`, `is_live_public`, `is_history_public`, `chat_enabled` – Host steuert Privacy/Chat.
- `matches/{matchId}/spectators/{uid}`: `uid`, `last_seen_at` – Heartbeat (25s) für Live-Zuschauer-Counter.
- `matches/{matchId}/chat_messages/{msgId}`: `id`, `match_id`, `sender_uid`, `sender_name`, `text` (ohne Zahlen, 1..120), `created_at` – 10s Cooldown (`members.last_chat_at`), wird beim Host vorgelesen.
- `matches/{matchId}/match_players/{mpId}`: `id`, `match_id`, `player_id`, `turn_order (0..7)`, `is_host`, `device_uid`, `player`.
- `matches/{matchId}/throws/{throwId}`: `id`, `match_id`, `leg_number (1..15)`, `round_number (1..300)`, `player_id`, `dart_index (1..3)`, `segment (0..20|25)`, `multiplier (1..3)`, `score_value (0..60)`, `is_bust`, `is_undone`, `created_at` – nur Host/Teilnehmer-Gerät bei `status == 'playing'`.
- Realtime: 3 `onSnapshot`-Listener je Match (`matches/{id}`, `match_players`, `throws`); Initial-Load löst keine Animation/Sprache aus.

## Game-Logic & State
- **Event-Sourced:** `computeMatchState(match, matchPlayers, throws)` berechnet Stand nur aus `!is_undone`-Würfen.
- **Undo (`is_undone`):** `markThrowUndone(matchId, throwId)` setzt `is_undone = true` (auch nach `status == 'finished'`).
- **X01:** `301|501|701`, `single|double` In, `single|double|master` Out, `legsToWin: 1|2|3|5`. Bust annulliert Aufnahme; Anwurf rotiert `(legNumber - 1) % playerCount`.
- **Cricket:** `20..15, 25` (`standard`/`cut_throat`), Überhang zählt nur bei ≥1 offenem Gegner.
- **Around the Clock:** `1..20` (+ optional `25`).
- **Single vs. Multi-Device:** Beide in Firestore; Live-Lobby über 6-stelligen Join-Code + QR + `?join=CODE` + TV-Zuschauer.

## Regel für zukünftige Edits
- **Keinen echten Club-PIN in Code, Rules oder Doku speichern!**
- Bei strukturellen Änderungen (Dateien, Schema/Rules, Spielregeln, Sync) **`DOKU.md` im selben Commit aktualisieren** (ca. 80–120 Zeilen).
