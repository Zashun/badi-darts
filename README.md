# BaDi Darts

Moderne, mobile-first **Dart-Scoreboard PWA** mit React, TypeScript, Tailwind CSS, Framer Motion, Lucide Icons, deutscher Sprachausgabe (Web Speech API) und Echtzeit-Sync via **Supabase (Postgres + Realtime)**.

## Features
- **High-Contrast Dark Mode & Thumb-Zone UX** (große Touch-Buttons ≥ 48px, Haptik-Feedback)
- **Einklappbare SVG-Dartscheibe** mit exakter Segment-Reihenfolge und animiertem Pfeilflug
- **Deutscher Voice-Caller** (jeder Wurf, 180, Bust, Game Shot) mit Mute-Toggle
- **Spielmodi:** X01 (301/501/701, Single/Double In, Single/Double/Master Out, Best of Legs, Live-Checkouts), Cricket (Standard & Cut-Throat), Around the Clock (+ optional Bull)
- **Single-Device (Pass & Play)** & **Multi-Device (Live-Lobby)** mit 6-stelligem Join-Code, QR-Code, Einladungslink und Zuschauer-/TV-Modus
- **Öffentliche Historie** mit Detail-Ansicht und Wurf-für-Wurf-Verlauf
- **Globaler Undo** über Spielerwechsel und Spielende hinweg

## Schnellstart (Lokal)

```bash
npm install
cp .env.example .env
npm run dev
```

Tests & Produktions-Build:
```bash
npm test
npm run build
```

> **Hinweis:** Ohne eingetragene Supabase-Keys startet BaDi Darts automatisch im lokalen Fallback-Modus (`localStorage`), damit du die App sofort testen kannst.

## Supabase einrichten

1. Erstelle ein neues Projekt unter [supabase.com](https://supabase.com).
2. Öffne im Dashboard den **SQL Editor** und führe den gesamten Inhalt von [`supabase/schema.sql`](supabase/schema.sql) aus.
   - Das Script legt die Tabellen `players`, `matches`, `match_players` und `throws` inkl. Indizes, offener RLS-Policies (ohne Login-Zwang) und Realtime-Aktivierung idempotent an.
3. Prüfe unter **Database → Publications → `supabase_realtime`**, dass `matches`, `match_players` und `throws` aktiviert sind.
4. Kopiere unter **Project Settings → API** die `Project URL` und den `anon` / `publishable` Key in deine `.env`:
   ```env
   VITE_SUPABASE_URL=https://dein-projekt.supabase.co
   VITE_SUPABASE_ANON_KEY=dein-public-key
   ```

## Deployment

### Vercel (empfohlen)
1. Repository zu GitHub pushen.
2. In Vercel **Import Project** wählen (Framework: Vite).
3. Environment Variables `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` setzen.
4. Deploy starten – fertig (inkl. HTTPS für PWA-Installation & Web Speech API).

### GitHub Pages
1. In `vite.config.ts` ist `base: process.env.VITE_BASE_PATH || '/'` vorbereitet.
2. Mit Basis-Pfad bauen:
   ```bash
   VITE_BASE_PATH=/BaDi-Darts/ npm run build
   ```
3. Den Inhalt von `dist/` über GitHub Actions (`actions/deploy-pages`) veröffentlichen und dabei `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` als Repository-Secrets übergeben.
