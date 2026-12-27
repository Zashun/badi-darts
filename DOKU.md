# BaDi Darts – Projekt-Doku (Single Source of Truth)

Kompakte Referenz für zukünftige AI-Sessions. **Kein Fließtext** – nur Fakten & Architektur.

## Tech-Stack & Design
- Frontend: React 19, TypeScript (strict), Vite 6, Tailwind CSS v4, Framer Motion, Lucide Icons, `qrcode.react`
- Design: **Glass & Focus** Dark Glassmorphism (`#041214` → `#072420`, `.glass-card`, `.glass-panel`, `.glass-key` ohne Per-Key-Blur für 60fps auf Tablets), optimiert für Handy, Tablet (Hoch-/Querformat) & PC
- Backend / Sync: **Firebase Cloud Firestore** (`onSnapshot`) + **Anonymous Auth** + optional **App Check**; LocalStorage-Fallback ohne `.env`
- PWA: `public/manifest.json` (`orientation: "any"`), `public/sw.js` (Build-Time Cache-Stamping, `manifest.json` uncached), Auto-Update
- Live-URL / CI: `https://zashun.github.io/badi-darts/` (`.github/workflows/deploy.yml` bei Push auf `main`)
- Audio / Haptik: Web Speech API (`de-DE`), Web Audio API Sound-Effekte (`sounds.ts`), `navigator.vibrate`, Volume-Regler

## Key-Files (1 Zeile pro Datei)
- `index.html` – Titel `BaDi Darts`, Dark-Mode, Safe-Area-Viewport, PNG-Favicon & Manifest
- `firebase.json` / `firestore.rules` / `firestore.indexes.json` – Auth (`anonymous`), Club-PIN-Hash, per-Device Ownership, Rate-Limits, `legsToWin in [1..5]`, Privacy/Chat/Spectators
- `scripts/stamp-sw.mjs` / `scripts/hash-pin.mjs` – SW-Version-Stamping beim Build / SHA-256-PIN-Hash-CLI
- `src/index.css` – Tailwind v4, `.glass-backdrop` (Dartscheiben-Ringe), `.glass-card`, `.glass-panel`, `.glass-key`
- `src/main.tsx` – React-Root + `screen.orientation.unlock()`
- `src/App.tsx` – `PinGate`, 5-Tab-Nav (`home`/`join`/`live`/`history`/`settings` + `setup`), Double-Back-Guard, Auto-Resume
- `src/types/darts.ts` – DB-Typen (`owner_device_uid`, `host_device_uid`, `device_uid`), `legsToWin: 1..5`, `lastVisitPoints`/`Hits`
- `src/game/constants.ts` – Echte Board-Reihenfolge, SVG-Koordinaten, Dart-Labels, deutsche Speech-Texte
- `src/game/checkouts.ts` – PDC-Double-Out-Tabelle (2–170), `getCheckoutAlternatives` (bis 3 Routen), Summen-Zerlegung
- `src/game/engine.ts` – Event-Sourced Engine, `Single In`/`Double In`/`Single Out`/`Double Out`/`Master Out`/`Best of X`
- `src/services/firebase.ts` / `access.ts` / `repository.ts` – Firebase Init, Anonymous Auth + PIN, Firestore CRUD, Batches, Presence & Chat
- `src/services/settings.ts` – Persistenter `useAppSettings()` Store (Voice, SFX, Haptik, Lautstärke, Wake Lock, Animationen)
- `src/services/sounds.ts` / `speech.ts` / `haptics.ts` / `pwa.ts` – Web Audio SFX, Voice-Caller, Vibration, PWA-Auto-Update + manueller Check
- `src/hooks/useMatchSync.ts` / `useWakeLock.ts` – Optimistische Updates, Remote-Sync + SFX/Haptik/Voice, Screen Wake Lock
- `src/components/Header.tsx` / `BottomNav.tsx` – Glass Top-Bar (`< Zurück`, Titel, Live, Mute) & 5-Tab Bottom-Nav (im Match ausgeblendet)
- `src/components/HomeView.tsx` – Startscreen (`Willkommen bei BaDi Darts`), Hero `+ Spiel erstellen`, 3 Glass-Karten
- `src/components/MatchSetup.tsx` – 2-Spalten Glass-Setup (`Single/Double In`, `Single/Double/Master Out`, `Best of 1/3/5/7`), Privacy-Toggles
- `src/components/LiveMatchesView.tsx` – Dedizierter `Live`-Tab mit laufenden öffentlichen & eigenen Matches
- `src/components/SettingsView.tsx` – 2-Spalten Audio/Haptik/Lautstärke & Darstellung/Wake-Lock/Animationen/PWA-Update (ohne PIN-Wechsel)
- `src/components/Scoreboard.tsx` – Glass-Karten mit `Ø`, Darts, **`Letzte: XX`**, Live-Checkout-Banner (Alternativen)
- `src/components/Dartboard.tsx` – Exakte SVG-Scheibe (einklappbar), optional abschaltbarer Pfeilflug (`animationsEnabled`)
- `src/components/Keypad.tsx` – `.glass-key` Thumb-Zone (min. 48px): Einzel-Dart, Summen-Pad, Cricket, ATC, Skip-Runde, Undo
- `src/components/ActiveMatchView.tsx` – Responsive 2-Spalten-Dashboard, **`CurrentVisitBar`** (3 Darts + Rundensumme), Live-Historie, TV-Modus mit Floating `Live-Chat`
- `src/components/HistoryView.tsx` / `MatchDetailView.tsx` / `LobbyView.tsx` / `PinGate.tsx` – Historie (`Alle/Live/Beendet/Privat`, `2 : 1` Score, `CO`, `Höchstpunktzahl`), Details, QR-Lobby, PIN-Gate

## Firestore Collections & Regeln
- `_config/access` (Server-only), `members/{uid}` (Rate-Limits: Spieler 2s, Match 5s, Chat 10s), `players/{id}` (per Gerät), `matches/{id}` (Host/Teilnehmer-Bindung, Privacy/Chat-Flags), `match_players/{id}`, `throws/{id}` (nur bei `status == 'playing'`), `spectators/{uid}` (25s Heartbeat), `chat_messages/{id}` (keine Ziffern `0-9`, 10s Cooldown, beim Host vorgelesen).

## Regel für zukünftige Edits
- **Keinen echten Club-PIN in Code, Rules oder Doku speichern!**
- Bei strukturellen Änderungen (Dateien, Schema/Rules, Spielregeln, Sync) **`DOKU.md` im selben Commit aktualisieren** (knapp halten).
