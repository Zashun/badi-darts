# BaDi Darts

Moderne, mobile-first **Dart-Scoreboard PWA** mit React, TypeScript, Tailwind CSS, Framer Motion, Lucide Icons, deutscher Sprachausgabe (Web Speech API) und Echtzeit-Sync via **Firebase Cloud Firestore**.

**Live spielen (Web-App / PWA):** https://zashun.github.io/badi-darts/

> Auf dem Handy einfach im Browser öffnen und über *„Zum Startbildschirm hinzufügen“* als App installieren. Neue Deployments auf `main` werden per **GitHub Actions** automatisch veröffentlicht und von der PWA automatisch aktualisiert.

## Features
- **High-Contrast Dark Mode & Thumb-Zone UX** (große Touch-Buttons ≥ 48px, Haptik-Feedback, BaDi Darts Logo)
- **Club-PIN-Schutz (Anti-Bot):** Einmalige 6-stellige PIN-Eingabe pro Gerät + unsichtbare Firebase Anonymous Auth + serverseitiges Rate-Limiting (kein Account/Passwort nötig; der PIN wird niemals im Repo gespeichert)
- **Einklappbare SVG-Dartscheibe** mit exakter Segment-Reihenfolge und animiertem Pfeilflug
- **Deutscher Voice-Caller** (jeder Wurf, 180, Bust, Game Shot) mit Mute-Toggle
- **Spielmodi:** X01 (301/501/701, Single/Double In, Single/Double/Master Out, Best of Legs, Live-Checkouts), Cricket (Standard & Cut-Throat), Around the Clock (+ optional Bull)
- **Single-Device (Pass & Play)** & **Multi-Device (Live-Lobby)** mit 6-stelligem Join-Code, QR-Code, Einladungslink und Zuschauer-/TV-Modus
- **Öffentliche Historie (für Club-Mitglieder)** mit Detail-Ansicht und Wurf-für-Wurf-Verlauf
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

> **Hinweis:** Ohne eingetragene Firebase-Keys startet BaDi Darts automatisch im lokalen Fallback-Modus (`localStorage`, ohne PIN-Sperre), damit du die App sofort testen kannst.

## Club-PIN & Sicherheit

- Beim ersten Start auf einem neuen Gerät wird der **6-stellige Club-PIN** abgefragt. Im Hintergrund wird nur dessen SHA-256-Hash gegen `_config/access` in Firestore geprüft (`_config/access` ist für Clients weder les- noch änderbar).
- Rate-Limits in [firestore.rules](firestore.rules): max. 1 neuer Spieler alle 2 Sekunden, max. 1 neues Match alle 5 Sekunden pro Gerät; Löschen ist komplett deaktiviert.
- **PIN-Hash für einen späteren Wechsel erzeugen:**
  ```bash
  node scripts/hash-pin.mjs <6-stelliger-pin>
  ```
  Den ausgegebenen Hash in der Firebase Console unter `Firestore → _config → access → pin_hash` aktualisieren (und alte Geräte-Einträge in `members` bei Bedarf entfernen).
- **Optionale Zusatzhärtung (empfohlen):**
  1. **Firebase App Check (reCAPTCHA v3):** In der Firebase Console aktivieren und den Site Key als `VITE_FIREBASE_RECAPTCHA_SITE_KEY` in `.env` bzw. den GitHub-Actions-Secrets hinterlegen.
  2. **API-Key-Einschränkung:** In der Google Cloud Console → *APIs & Dienste → Anmeldedaten* den Browser-API-Key auf `https://zashun.github.io/*` (und ggf. `http://localhost:*`) beschränken.

## Firebase einrichten

1. Firebase CLI anmelden: `npx -y firebase-tools@latest login`
2. Projekt erstellen oder auswählen (`.firebaserc`).
3. Anonymous Auth & Cloud Firestore aktivieren + Rules deployen:
   ```bash
   npx -y firebase-tools@latest deploy --only auth,firestore
   ```
4. Web-App-Config in `.env` eintragen (siehe `.env.example`):
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   VITE_FIREBASE_RECAPTCHA_SITE_KEY= # optional
   ```
