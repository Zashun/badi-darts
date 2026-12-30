import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) {
  console.error('Missing GEMINI_API_KEY environment variable.');
  process.exit(1);
}

const MODEL = 'gemini-2.5-flash-preview-tts';
const VOICE_NAME = 'Fenrir';
const OUT_ROOT = path.resolve('public/audio');

const GERMAN_NUMBERS = {
  1: 'Eins',
  2: 'Zwei',
  3: 'Drei',
  4: 'Vier',
  5: 'Fünf',
  6: 'Sechs',
  7: 'Sieben',
  8: 'Acht',
  9: 'Neun',
  10: 'Zehn',
  11: 'Elf',
  12: 'Zwölf',
  13: 'Dreizehn',
  14: 'Vierzehn',
  15: 'Fünfzehn',
  16: 'Sechzehn',
  17: 'Siebzehn',
  18: 'Achtzehn',
  19: 'Neunzehn',
  20: 'Zwanzig',
};

const ENGLISH_NUMBERS = {
  1: 'One',
  2: 'Two',
  3: 'Three',
  4: 'Four',
  5: 'Five',
  6: 'Six',
  7: 'Seven',
  8: 'Eight',
  9: 'Nine',
  10: 'Ten',
  11: 'Eleven',
  12: 'Twelve',
  13: 'Thirteen',
  14: 'Fourteen',
  15: 'Fifteen',
  16: 'Sixteen',
  17: 'Seventeen',
  18: 'Eighteen',
  19: 'Nineteen',
  20: 'Twenty',
};

function buildClipManifest() {
  const clips = [];

  // 1) Highest priority: English PDC specials (always played in English)
  const specials = [
    { file: 'special/180.mp3', text: 'ONE HUNDRED AND EIGHTY!', style: 'Explosive, excited PDC darts stage caller' },
    { file: 'special/140.mp3', text: 'One hundred and forty!', style: 'Energetic professional darts caller' },
    { file: 'special/100.mp3', text: 'One hundred!', style: 'Energetic professional darts caller' },
    { file: 'special/bust.mp3', text: 'Bust! No score!', style: 'Firm, dramatic professional darts caller' },
    { file: 'special/gameshot.mp3', text: 'Game shot!', style: 'Triumphant professional PDC darts caller' },
    { file: 'special/gameshot_match.mp3', text: 'Game shot, and the match!', style: 'Triumphant, celebratory PDC darts caller' },
    { file: 'special/double_in.mp3', text: 'Double in!', style: 'Clear, crisp professional darts caller' },
  ];
  clips.push(...specials);

  // 2) Core DE clips
  clips.push(
    { file: 'de/next_player.mp3', text: 'Nächster Spieler', style: 'Klarer, ruhiger deutscher Dart-Caller' },
    { file: 'de/bull.mp3', text: 'Bull', style: 'Klarer deutscher Dart-Caller' },
    { file: 'de/dbull.mp3', text: 'Bullseye!', style: 'Begeisterter deutscher Dart-Caller' },
    { file: 'de/miss.mp3', text: 'Daneben', style: 'Ruhiger deutscher Dart-Caller' },
    { file: 'de/noscore.mp3', text: 'Keine Punkte', style: 'Ruhiger deutscher Dart-Caller' }
  );

  // 3) German singles, doubles, triples (1..20) — prioritized before EN
  for (let n = 1; n <= 20; n++) {
    clips.push({ file: `de/s${n}.mp3`, text: GERMAN_NUMBERS[n], style: 'Klarer deutscher Dart-Caller' });
  }
  for (let n = 1; n <= 20; n++) {
    clips.push({ file: `de/d${n}.mp3`, text: `Doppel ${GERMAN_NUMBERS[n]}`, style: 'Klarer deutscher Dart-Caller' });
  }
  for (let n = 1; n <= 20; n++) {
    clips.push({ file: `de/t${n}.mp3`, text: `Triple ${GERMAN_NUMBERS[n]}`, style: 'Energischer deutscher Dart-Caller' });
  }

  // 4) Core EN clips
  clips.push(
    { file: 'en/next_player.mp3', text: 'Next player', style: 'Clear, crisp professional darts caller' },
    { file: 'en/bull.mp3', text: 'Twenty five', style: 'Clear professional darts caller' },
    { file: 'en/dbull.mp3', text: 'Bullseye!', style: 'Excited professional darts caller' },
    { file: 'en/miss.mp3', text: 'Miss', style: 'Calm professional darts caller' },
    { file: 'en/noscore.mp3', text: 'No score', style: 'Calm professional darts caller' }
  );

  // 5) English singles, doubles, triples (1..20)
  for (let n = 1; n <= 20; n++) {
    clips.push({ file: `en/s${n}.mp3`, text: ENGLISH_NUMBERS[n], style: 'Clear professional darts caller' });
  }
  for (let n = 1; n <= 20; n++) {
    clips.push({ file: `en/d${n}.mp3`, text: `Double ${ENGLISH_NUMBERS[n]}`, style: 'Clear professional darts caller' });
  }
  for (let n = 1; n <= 20; n++) {
    clips.push({ file: `en/t${n}.mp3`, text: `Triple ${ENGLISH_NUMBERS[n]}`, style: 'Energetic professional darts caller' });
  }

  return clips;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function encodePcmToMp3(pcmBuffer, outPath) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const ff = spawn(
      'ffmpeg',
      [
        '-y',
        '-f', 's16le',
        '-ar', '24000',
        '-ac', '1',
        '-i', 'pipe:0',
        '-af', 'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.08,areverse,loudnorm=I=-14:TP=-1.5:LRA=7',
        '-c:a', 'libmp3lame',
        '-b:a', '64k',
        '-ac', '1',
        '-ar', '24000',
        outPath,
      ],
      { stdio: ['pipe', 'ignore', 'pipe'] }
    );

    let errOut = '';
    ff.stderr.on('data', (d) => {
      errOut += d.toString();
    });
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${errOut.slice(-200)}`));
    });
    ff.stdin.write(pcmBuffer);
    ff.stdin.end();
  });
}

async function synthesizePcm(text, style) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(API_KEY)}`;
  const body = {
    contents: [
      {
        parts: [
          {
            text: `Speak the following short darts call strictly as written, nothing else, in the style of a ${style}: "${text}"`,
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: VOICE_NAME,
          },
        },
      },
    },
  };

  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (res.ok) {
      const json = await res.json();
      const b64 = json?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!b64) {
        throw new Error(`No audio data returned for "${text}"`);
      }
      return Buffer.from(b64, 'base64');
    }

    const errText = await res.text();
    if (res.status === 429 || res.status >= 500) {
      const waitMs = attempt * 4000;
      console.warn(`[retry ${attempt}/4] HTTP ${res.status} for "${text}", waiting ${waitMs}ms...`);
      await sleep(waitMs);
      continue;
    }

    throw new Error(`HTTP ${res.status} for "${text}": ${errText.slice(0, 200)}`);
  }

  throw new Error(`Exhausted retries for "${text}"`);
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1];
  const delayArg = Number(process.argv.find((a) => a.startsWith('--delay='))?.split('=')[1] || 6200);
  const allClips = buildClipManifest();
  const clips = onlyArg
    ? allClips.filter((c) => c.file.startsWith('special/') || c.file.startsWith(`${onlyArg}/`))
    : allClips;
  let generated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const outPath = path.join(OUT_ROOT, clip.file);

    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) {
      skipped += 1;
      continue;
    }

    const t0 = Date.now();
    try {
      const pcm = await synthesizePcm(clip.text, clip.style);
      await encodePcmToMp3(pcm, outPath);
      const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
      generated += 1;
      console.log(`[${i + 1}/${clips.length}] OK ${clip.file} (${kb} KB)`);
      // Pace to stay safely below 10 RPM (6.2s per request including API duration)
      const elapsed = Date.now() - t0;
      const waitMs = Math.max(400, delayArg - elapsed);
      await sleep(waitMs);
    } catch (err) {
      failed += 1;
      console.error(`[${i + 1}/${clips.length}] FAIL ${clip.file}: ${err.message}`);
      if (
        String(err.message).includes('402') ||
        String(err.message).includes('429') ||
        String(err.message).includes('Exhausted retries')
      ) {
        console.error('Billing/quota limit hit — stopping cleanly so existing clips are preserved.');
        break;
      }
    }
  }

  console.log(`DONE: generated=${generated} skipped=${skipped} failed=${failed} total=${clips.length}`);
  if (generated === 0 && skipped === 0 && failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
