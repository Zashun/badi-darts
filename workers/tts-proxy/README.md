# BaDi Darts – Cloudflare Worker TTS-Proxy

Sicherer Edge-Proxy für dynamische Spielernamen-Ansagen (Gemini TTS, Edge-Cache, Club-PIN-Hash-Prüfung).
Der `GEMINI_API_KEY` liegt **ausschließlich** als verschlüsseltes Cloudflare-Secret auf dem Server – niemals im GitHub-Pages-Code.

## Einmaliges Deployment (4 Schritte)

```powershell
cd workers/tts-proxy
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put CLUB_PIN_HASH
npx wrangler deploy
```

> Tipp für `CLUB_PIN_HASH`: Mit `node scripts/hash-pin.mjs <DEIN_PIN>` im Projekt-Root erzeugen.

Danach die ausgegebene Worker-URL (z. B. `https://badi-darts-tts.<subdomain>.workers.dev`) entweder:
- direkt in BaDi Darts unter **Einstellungen → TTS-Worker URL** eintragen, oder
- als GitHub Actions Secret `VITE_TTS_WORKER_URL` hinterlegen.

## Verhalten
- Prüft `X-Club-Pin-Hash` per Constant-Time-Vergleich (`403` bei falschem Hash).
- Cached jeden generierten Spielernamen **dauerhaft im Cloudflare Edge Cache** (`1 Jahr immutable`) – jeder Name verbraucht also höchstens **1×** Gemini-Tokens weltweit.
- Zusätzlich speichert jedes Gerät die abgerufenen Namen dauerhaft in `IndexedDB` (matchübergreifend).
