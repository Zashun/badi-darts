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

async function synthesizeBatchPcm(items, style) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(API_KEY)}`;
  const spokenLine = items.map((c) => c.text).join(' ... ');
  const body = {
    contents: [
      {
        parts: [
          {
            text: `Speak the following words strictly as written in the style of a ${style}, pausing clearly at every ellipsis: "${spokenLine}"`,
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

  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (res.ok) {
      const json = await res.json();
      const cand = json?.candidates?.[0];
      const b64 = cand?.content?.parts?.[0]?.inlineData?.data;
      if (!b64) {
        throw new Error(`No audio data returned for batch (finishReason=${cand?.finishReason || 'unknown'})`);
      }
      return Buffer.from(b64, 'base64');
    }

    const errText = await res.text();
    if (res.status === 429 || res.status >= 500) {
      const waitMs = attempt * 6000;
      console.warn(`[batch retry ${attempt}/3] HTTP ${res.status}, waiting ${waitMs}ms...`);
      await sleep(waitMs);
      continue;
    }

    throw new Error(`HTTP ${res.status} for batch: ${errText.slice(0, 240)}`);
  }

  throw new Error('Exhausted retries for batch');
}

function splitPcmIntoExactSegments(pcmBuffer, expectedCount) {
  const sampleRate = 24000;
  const totalSamples = Math.floor(pcmBuffer.length / 2);
  const winSamples = 480; // 20ms
  const numFrames = Math.floor(totalSamples / winSamples);
  const rms = new Float32Array(numFrames);

  for (let f = 0; f < numFrames; f++) {
    let sumSq = 0;
    const base = f * winSamples * 2;
    for (let s = 0; s < winSamples; s++) {
      const v = pcmBuffer.readInt16LE(base + s * 2) / 32768;
      sumSq += v * v;
    }
    rms[f] = Math.sqrt(sumSq / winSamples);
  }

  const threshold = 0.012; // ~-38 dB
  // Find first and last speech frame
  let firstSpeech = 0;
  while (firstSpeech < numFrames && rms[firstSpeech] < threshold) firstSpeech++;
  let lastSpeech = numFrames - 1;
  while (lastSpeech > firstSpeech && rms[lastSpeech] < threshold) lastSpeech--;

  if (expectedCount <= 1) {
    const startByte = Math.max(0, (firstSpeech - 3) * winSamples * 2);
    const endByte = Math.min(pcmBuffer.length, (lastSpeech + 4) * winSamples * 2);
    return [pcmBuffer.subarray(startByte, endByte)];
  }

  // Collect all silent gaps strictly inside [firstSpeech, lastSpeech]
  const gaps = [];
  let inGap = false;
  let gapStart = 0;
  for (let f = firstSpeech; f <= lastSpeech; f++) {
    if (rms[f] < threshold) {
      if (!inGap) {
        inGap = true;
        gapStart = f;
      }
    } else if (inGap) {
      const gapLen = f - gapStart;
      // Ignore tiny <100ms micro-pauses inside a single word
      if (gapLen >= 5) {
        gaps.push({ start: gapStart, end: f, len: gapLen, mid: Math.floor((gapStart + f) / 2) });
      }
      inGap = false;
    }
  }

  const neededSplits = expectedCount - 1;
  if (gaps.length < neededSplits) {
    throw new Error(`Expected ${neededSplits} pauses for ${expectedCount} items, but found only ${gaps.length} silent gaps`);
  }

  // Pick the (expectedCount - 1) longest pauses, then sort chronologically
  const chosen = [...gaps]
    .sort((a, b) => b.len - a.len)
    .slice(0, neededSplits)
    .sort((a, b) => a.mid - b.mid);

  const minGapMs = Math.min(...chosen.map((g) => g.len * 20));
  const maxGapMs = Math.max(...chosen.map((g) => g.len * 20));
  console.log(`  [split] ${expectedCount} segments from ${gaps.length} gaps (chosen pause range: ${minGapMs}ms..${maxGapMs}ms)`);

  const segments = [];
  const padFrames = 3; // 60ms padding
  let segStart = Math.max(0, firstSpeech - padFrames);
  for (const g of chosen) {
    const segEnd = Math.min(numFrames, g.start + padFrames);
    segments.push(pcmBuffer.subarray(segStart * winSamples * 2, segEnd * winSamples * 2));
    segStart = Math.max(0, g.end - padFrames);
  }
  const finalEnd = Math.min(numFrames, lastSpeech + padFrames + 1);
  segments.push(pcmBuffer.subarray(segStart * winSamples * 2, finalEnd * winSamples * 2));

  return segments;
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1];
  const filesArg = process.argv.find((a) => a.startsWith('--files='))?.split('=')[1];
  const delayArg = Number(process.argv.find((a) => a.startsWith('--delay='))?.split('=')[1] || 6200);
  const batchMode = process.argv.includes('--batch');
  const batchSize = Number(process.argv.find((a) => a.startsWith('--batch-size='))?.split('=')[1] || 20);
  const maxBatches = Number(process.argv.find((a) => a.startsWith('--max-batches='))?.split('=')[1] || 999);
  const allClips = buildClipManifest();
  const fileSet = filesArg ? new Set(filesArg.split(',').map((s) => s.trim())) : null;
  const clips = fileSet
    ? allClips.filter((c) => fileSet.has(c.file))
    : onlyArg
      ? allClips.filter((c) => c.file.startsWith('special/') || c.file.startsWith(`${onlyArg}/`))
      : allClips;
  let generated = 0;
  let skipped = 0;
  let failed = 0;

  if (batchMode) {
    const pending = clips.filter((clip) => {
      const outPath = path.join(OUT_ROOT, clip.file);
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) {
        skipped += 1;
        return false;
      }
      return true;
    });

    // Group pending clips by language prefix + style so each batch has consistent voice style
    const groups = [];
    for (const clip of pending) {
      const langPrefix = clip.file.split('/')[0];
      const key = `${langPrefix}|${clip.style}`;
      let last = groups[groups.length - 1];
      if (!last || last.key !== key || last.items.length >= batchSize) {
        last = { key, style: clip.style, items: [] };
        groups.push(last);
      }
      last.items.push(clip);
    }

    const totalBatches = Math.min(groups.length, maxBatches);
    console.log(`Batch mode: ${pending.length} pending clips in ${groups.length} batches (running up to ${totalBatches})`);

    for (let b = 0; b < totalBatches; b++) {
      const grp = groups[b];
      const t0 = Date.now();
      try {
        console.log(`[Batch ${b + 1}/${totalBatches}] Generating ${grp.items.length} clips (${grp.items[0].file} .. ${grp.items[grp.items.length - 1].file})...`);
        const pcm = await synthesizeBatchPcm(grp.items, grp.style);
        const segs = splitPcmIntoExactSegments(pcm, grp.items.length);
        for (let i = 0; i < grp.items.length; i++) {
          const outPath = path.join(OUT_ROOT, grp.items[i].file);
          await encodePcmToMp3(segs[i], outPath);
          const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
          const sec = (segs[i].length / (24000 * 2)).toFixed(2);
          generated += 1;
          console.log(`  OK ${grp.items[i].file} (${sec}s, ${kb} KB)`);
        }
        if (b + 1 < totalBatches) {
          const elapsed = Date.now() - t0;
          await sleep(Math.max(1000, delayArg - elapsed));
        }
      } catch (err) {
        failed += grp.items.length;
        console.error(`[Batch ${b + 1}/${totalBatches}] FAIL: ${err.message}`);
        if (
          String(err.message).includes('402') ||
          String(err.message).includes('429') ||
          String(err.message).includes('Exhausted retries')
        ) {
          console.error('Billing/quota limit hit — stopping cleanly.');
          break;
        }
      }
    }

    console.log(`DONE (batch): generated=${generated} skipped=${skipped} failed=${failed} total=${clips.length}`);
    return;
  }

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
