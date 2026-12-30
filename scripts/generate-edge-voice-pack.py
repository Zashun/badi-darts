"""Generate complete DE + EN studio voice packs for BaDi Darts using Microsoft Edge Neural TTS.

Keeps existing `public/audio/special/*` (Gemini Fenrir PDC specials) untouched.
Uses `de-DE-ConradNeural` for German and `en-GB-RyanNeural` for English,
trimmed and loudness-normalized (-14 LUFS) via ffmpeg for crisp tablet playback.
"""

import asyncio
import os
import subprocess
import sys
import tempfile
from pathlib import Path
import edge_tts

OUT_ROOT = Path("public/audio").resolve()
DE_VOICE = "de-DE-ConradNeural"
EN_VOICE = "en-GB-RyanNeural"

GERMAN_NUMBERS = {
    1: "Eins", 2: "Zwei", 3: "Drei", 4: "Vier", 5: "Fünf",
    6: "Sechs", 7: "Sieben", 8: "Acht", 9: "Neun", 10: "Zehn",
    11: "Elf", 12: "Zwölf", 13: "Dreizehn", 14: "Vierzehn", 15: "Fünfzehn",
    16: "Sechzehn", 17: "Siebzehn", 18: "Achtzehn", 19: "Neunzehn", 20: "Zwanzig",
}

ENGLISH_NUMBERS = {
    1: "One", 2: "Two", 3: "Three", 4: "Four", 5: "Five",
    6: "Six", 7: "Seven", 8: "Eight", 9: "Nine", 10: "Ten",
    11: "Eleven", 12: "Twelve", 13: "Thirteen", 14: "Fourteen", 15: "Fifteen",
    16: "Sixteen", 17: "Seventeen", 18: "Eighteen", 19: "Nineteen", 20: "Twenty",
}


def build_manifest():
    clips = []

    # German core + numbers (all uniform ConradNeural voice)
    clips.extend([
        ("de/next_player.mp3", "Nächster Spieler", DE_VOICE, "+4%", "-3Hz"),
        ("de/bull.mp3", "Bull", DE_VOICE, "+4%", "-3Hz"),
        ("de/dbull.mp3", "Bulls Eye!", EN_VOICE, "-4%", "-6Hz"),
        ("de/miss.mp3", "Daneben", DE_VOICE, "+4%", "-3Hz"),
        ("de/noscore.mp3", "Keine Punkte", DE_VOICE, "+4%", "-3Hz"),
    ])
    for n in range(1, 21):
        clips.append((f"de/s{n}.mp3", GERMAN_NUMBERS[n], DE_VOICE, "+5%", "-3Hz"))
    for n in range(1, 21):
        clips.append((f"de/d{n}.mp3", f"Doppel {GERMAN_NUMBERS[n]}", DE_VOICE, "+5%", "-3Hz"))
    for n in range(1, 21):
        clips.append((f"de/t{n}.mp3", f"Triple {GERMAN_NUMBERS[n]}", DE_VOICE, "+6%", "-2Hz"))

    # English core + numbers (all uniform British RyanNeural voice)
    clips.extend([
        ("en/next_player.mp3", "Next player", EN_VOICE, "+4%", "-3Hz"),
        ("en/bull.mp3", "Twenty five", EN_VOICE, "+4%", "-3Hz"),
        ("en/dbull.mp3", "Bulls Eye!", EN_VOICE, "-4%", "-6Hz"),
        ("en/miss.mp3", "Miss", EN_VOICE, "+4%", "-3Hz"),
        ("en/noscore.mp3", "No score", EN_VOICE, "+4%", "-3Hz"),
    ])
    for n in range(1, 21):
        clips.append((f"en/s{n}.mp3", ENGLISH_NUMBERS[n], EN_VOICE, "+5%", "-3Hz"))
    for n in range(1, 21):
        clips.append((f"en/d{n}.mp3", f"Double {ENGLISH_NUMBERS[n]}", EN_VOICE, "+5%", "-3Hz"))
    for n in range(1, 21):
        clips.append((f"en/t{n}.mp3", f"Triple {ENGLISH_NUMBERS[n]}", EN_VOICE, "+6%", "-2Hz"))

    return clips


def normalize_mp3(raw_path: str, out_path: Path):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-y", "-i", raw_path,
        "-af",
        "silenceremove=start_periods=1:start_threshold=-40dB:start_silence=0.03,"
        "areverse,silenceremove=start_periods=1:start_threshold=-40dB:start_silence=0.06,areverse,"
        "loudnorm=I=-14:TP=-1.5:LRA=7",
        "-c:a", "libmp3lame", "-b:a", "64k", "-ac", "1", "-ar", "24000",
        str(out_path),
    ]
    res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"ffmpeg failed for {out_path.name}: {res.stderr[-200:]}")


async def generate_one(sem: asyncio.Semaphore, item, idx: int, total: int):
    rel_file, text, voice, rate, pitch = item
    out_path = OUT_ROOT / rel_file
    async with sem:
        for attempt in range(1, 4):
            tmp_path = None
            try:
                with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
                    tmp_path = tf.name
                comm = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
                await comm.save(tmp_path)
                await asyncio.to_thread(normalize_mp3, tmp_path, out_path)
                kb = out_path.stat().st_size / 1024
                print(f"[{idx}/{total}] OK {rel_file} ({kb:.1f} KB)", flush=True)
                return True
            except Exception as exc:
                if attempt == 3:
                    print(f"[{idx}/{total}] FAIL {rel_file}: {exc}", file=sys.stderr, flush=True)
                    return False
                await asyncio.sleep(attempt * 1.5)
            finally:
                if tmp_path and os.path.exists(tmp_path):
                    try:
                        os.remove(tmp_path)
                    except OSError:
                        pass


async def main():
    clips = build_manifest()
    filt = next((a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--filter=")), None)
    if filt:
        clips = [c for c in clips if filt in c[0]]
    sem = asyncio.Semaphore(6)
    results = await asyncio.gather(
        *(generate_one(sem, item, i + 1, len(clips)) for i, item in enumerate(clips))
    )
    ok = sum(1 for r in results if r)
    fail = len(results) - ok
    print(f"DONE: ok={ok} fail={fail} total={len(clips)}")
    if fail > 0:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
