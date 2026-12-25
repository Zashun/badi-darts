# BaDi Darts

Moderne, mobile-first **Dart-Scoreboard PWA** mit React, TypeScript, Tailwind CSS, Framer Motion, Lucide Icons, deutscher Sprachausgabe (Web Speech API) und Echtzeit-Sync via **Firebase Cloud Firestore**.

**Live spielen (Web-App / PWA):** https://zashun.github.io/badi-darts/

> Auf dem Handy einfach im Browser öffnen und über *„Zum Startbildschirm hinzufügen“* als App installieren. Neue Deployments auf `main` werden per **GitHub Actions** automatisch veröffentlicht und von der PWA automatisch aktualisiert.

## Features
- **High-Contrast Dark Mode & Thumb-Zone UX** (große Touch-Buttons ≥ 48px, Haptik-Feedback, BaDi Darts Logo)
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

> **Hinweis:** Ohne eingetragene Firebase-Keys startet BaDi Darts automatisch im lokalen Fallback-Modus (`localStorage`), damit du die App sofort testen kannst.

## Firebase einrichten

1. Firebase CLI anmelden: `npx -y firebase-tools@latest login`
2. Projekt erstellen oder auswählen (`.firebaserc`).
3. Cloud Firestore aktivieren (Standard-Edition, z. B. `europe-west3` / Frankfurt).
4. Security Rules & Indizes deployen:
   ```bash
   npx -y firebase-tools@latest deploy --only firestore
   ```
5. Web-App-Config in `.env` eintragen (siehe `.env.example`):
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   ```

## Deployment

### Vercel (empfohlen)
1. Repository zu GitHub pushen.
2. In Vercel **Import Project** wählen (Framework: Vite).
3. Die 6 `VITE_FIREBASE_*` Environment Variables setzen.
4. Deploy starten – fertig (HTTPS inklusive für PWA & Web Speech API).

### GitHub Pages
1. In `vite.config.ts` ist `base: process.env.VITE_BASE_PATH || '/'` vorbereitet.
2. Mit Basis-Pfad bauen:
   ```bash
   VITE_BASE_PATH=/BaDi-Darts/ npm run build
   ```
3. Den Inhalt von `dist/` über GitHub Actions (`actions/deploy-pages`) veröffentlichen und die `VITE_FIREBASE_*` Variablen als Repository-Secrets übergeben.
