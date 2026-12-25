# BaDi Darts – Projekt-Doku (Single Source of Truth)

Kompakte Referenz für zukünftige AI-Sessions. **Kein Fließtext** – nur Fakten & Architektur.

## Tech-Stack
- Frontend: React 19, TypeScript (strict), Vite 6, Tailwind CSS v4, Framer Motion, Lucide Icons, `qrcode.react`
- Backend / Sync: Supabase (Postgres + Realtime `postgres_changes`), LocalStorage-Fallback ohne `.env`
- PWA: `public/manifest.json`, `public/sw.js`, `public/icon.svg`, `icon-192.png`, `icon-512.png`
- Audio / Haptik: Web Speech API (`de-DE`, Autoplay-Unlock bei Klick), `navigator.vibrate`
- Tests: Vitest (`npm test`)

## Key-Files (1 Zeile pro Datei)
- `index.html` – App-Titel `BaDi Darts`, Dark-Mode, Safe-Area-Viewport, Manifest/Icons
- `vite.config.ts` – Vite + React + Tailwind v4, `base: process.env.VITE_BASE_PATH || '/'`
- `supabase/schema.sql` – Idempotentes Schema, Indizes, Grants, offene RLS, Realtime-Publikation
- `.env.example` – `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- `src/index.css` – Tailwind v4, `color-scheme: dark`, `touch-action: manipulation`, Safe-Area-Helpers
- `src/main.tsx` – React-Root + Prod Service-Worker-Registrierung (`./sw.js`)
- `src/App.tsx` – Top-Level Navigation (`play`/`join`/`history`), `?join=CODE` Deep-Link, Mute-State
- `src/types/darts.ts` – DB-Typen, Match-Settings, `MatchState`, `ThrowEvent`, `VisitGroup`
- `src/game/constants.ts` – Echte Board-Reihenfolge, SVG-Koordinaten, Dart-Labels, deutsche Speech-Texte
- `src/game/checkouts.ts` – PDC-Double-Out-Tabelle (2–170), Single/Master-Solver, Summen-Zerlegung (0–180)
- `src/game/engine.ts` – Event-Sourced State-Engine (`computeMatchState`, `evaluateNextThrow`)
- `src/game/__tests__/engine.test.ts` – Unit-Tests für X01, Bust, Undo, Multi-Leg, Cricket, ATC, Checkouts
- `src/services/supabase.ts` – Supabase-Client-Init + `isSupabaseConfigured` Guard
- `src/services/repository.ts` – CRUD + Realtime-Channel (`subscribeToMatch`) + LocalStorage-Fallback
- `src/services/speech.ts` – German Voice-Caller, `unlockSpeech()`, Mute-Persistenz
- `src/services/haptics.ts` – `triggerHaptic()` für Hit, Bonus, 180, Bust, Checkout, Undo
- `src/hooks/useMatchSync.ts` – Optimistische Updates, ID-Deduplizierung, Remote-Animation/Voice, Resync
- `src/components/Header.tsx` – `BaDi Darts` Header, Nav-Tabs, Live/Lokal-Status, Mute-Toggle
- `src/components/Dartboard.tsx` – Exakte SVG-Scheibe (einklappbar), Framer-Motion-Pfeilflug, Klick-Eingabe
- `src/components/Scoreboard.tsx` – X01-Karten + Live-Checkout, Cricket-Matrix (`/ X ○`), ATC-Fortschritt
- `src/components/Keypad.tsx` – Thumb-Zone (min. 48px): Einzel-Dart, Summen-Pad (X01), Cricket, ATC, Undo
- `src/components/MatchSetup.tsx` – Modus, Regeln, Pass & Play vs. Live-Lobby, DB-Spieler/Quick-Add
- `src/components/LobbyView.tsx` – Join-by-Code, Zuschauer-Option, QR-Code, Warteraum
- `src/components/ActiveMatchView.tsx` – Split-Layout (Board/Score oben, Keypad unten), Share-Modal, Winner-Overlay
- `src/components/HistoryView.tsx` – Öffentliche Liste aller Spiele (Filter: Alle/Live/Beendet)
- `src/components/MatchDetailView.tsx` – Spieler-Stats & Wurf-für-Wurf-Protokoll je Leg/Runde

## Supabase Schema (`public`)
- `players`: `id uuid pk`, `name text`, `avatar_color text`, `created_at timestamptz`
- `matches`: `id uuid pk`, `join_code text unique`, `mode text ('x01'|'cricket'|'around_the_clock')`, `is_single_device bool`, `settings jsonb`, `status text ('lobby'|'playing'|'finished')`, `current_turn_player_id uuid fk`, `winner_id uuid fk`, `created_at timestamptz`
- `match_players`: `id uuid pk`, `match_id uuid fk`, `player_id uuid fk`, `turn_order int`, `is_host bool`, `unique(match_id, player_id)`
- `throws`: `id uuid pk`, `match_id uuid fk`, `leg_number int`, `round_number int`, `player_id uuid fk`, `dart_index int (1..3)`, `segment int (0..20|25)`, `multiplier int (1..3)`, `score_value int (0..60)`, `is_bust bool`, `is_undone bool default false`, `created_at timestamptz`
- Indizes: Alle FKs + `matches(created_at desc)` + Partial-Index `throws(match_id, created_at asc) where is_undone = false`
- RLS: Aktiv auf allen 4 Tabellen, explizite `GRANT`s + offene Policies `TO anon, authenticated` (`USING (true)`)
- Realtime: `REPLICA IDENTITY FULL` + Publication `supabase_realtime` für `matches`, `match_players`, `throws`
- Channel: `badi-match-<matchId>` filtert `matches (id=eq.X)`, `match_players (match_id=eq.X)`, `throws (match_id=eq.X)`

## Game-Logic & State
- **Event-Sourced:** `computeMatchState(match, matchPlayers, throws)` berechnet gesamten Stand ausschließlich aus `throws.filter(t => !t.is_undone)` (sortiert nach `leg_number`, `round_number`, `created_at`, `dart_index`).
- **Undo (`is_undone`):** Setzt `throws.is_undone = true` auf `lastActiveThrow`; alle Clients berechnen den Stand sofort neu (auch über Spielerwechsel und nach Spielende hinweg).
- **X01:** `301|501|701`, `inMode: single|double`, `outMode: single|double|master`, `legsToWin: 1|2|3|5`. Double-In ignoriert Würfe bis zum ersten `multiplier=2`. Bust (`< 0`, `=== 1` außer Single-Out, `=== 0` ohne gültigen Out-Multiplikator) annulliert gesamte Aufnahme und wechselt Spieler. Leg-Start rotiert: `(legNumber - 1) % playerCount`.
- **Checkouts:** Live-Vorschlag bis 170 abhängig von `dartsLeft (1..3)` und `outMode`. Numpad-Summe (0–180) wird in 1–3 gültige Darts zerlegt; unmögliche Totals (`163,166,169,172,173,175,176,178,179`) werden abgewiesen.
- **Cricket:** Ziele `20,19,18,17,16,15,25` (25=1 Mark, Bullseye=2 Marks). Überhang zählt nur bei ≥1 offenem Gegner (`standard`: +Punkte Werfer; `cut_throat`: +Punkte offene Gegner). Alle 7 zu + beste Punktzahl = sofortiger Sieg.
- **Around the Clock:** `1..20` (+ optional `25`), jeder Treffer auf aktuelles Ziel erhöht Index um 1.
- **Single vs. Multi-Device:** Beide speichern in Supabase. Single-Device startet sofort (`status='playing'`). Multi-Device nutzt `status='lobby'`, 6-stelligen Join-Code + QR-Code + `?join=CODE`, Host-Override optional, Zuschauer-Modus (Read-Only, Board offen).
- **Deduplizierung:** Client-generierte UUIDs + `localHandledThrowIdsRef` verhindern doppelte Voice-/Haptic-Trigger beim Realtime-Echo. `visibilitychange` lädt Match bei App-Rückkehr frisch.

## Regel für zukünftige Edits
- Bei jeder strukturellen Änderung (neue Datei, Schema-Anpassung, Spielregel, Sync-Ablauf) **muss diese `DOKU.md` im selben Commit aktualisiert werden** (knapp halten, ca. 80–120 Zeilen).
