import { getGermanDartSpeech, normalizeMultiplier } from '../game/constants';
import type { Multiplier, ThrowEvent } from '../types/darts';
import { getAppSettings, updateAppSettings } from './settings';
import {
  getDecodedCachedClip,
  playAudioBytes,
  playDecodedClip,
  stopAllVoiceAudio,
  unlockAudioBus,
} from './sounds';
import { getCachedNameAudio } from './voiceCache';

let unlocked = false;
let autoUnlockInstalled = false;
let cachedGermanVoice: SpeechSynthesisVoice | null = null;
let cachedVoiceList: SpeechSynthesisVoice[] = [];
let speakSeq = 0;
let pendingSpeakTimer: number | null = null;

// In-memory cache of clip availability & bytes
const missingClips = new Set<string>();
const fetchedClipBytes = new Map<string, ArrayBuffer>();

// Sequential voice queue so throw -> English special -> next player -> name play cleanly back-to-back
let voiceQueue: Promise<void> = Promise.resolve();
let queueEpoch = 0;

function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function scoreGermanVoice(v: SpeechSynthesisVoice): number {
  const lang = v.lang.toLowerCase();
  const name = v.name.toLowerCase();
  let score = 0;
  if (lang === 'de-de') score += 10;
  else if (lang.startsWith('de')) score += 5;
  if (name.includes('google')) score += 4;
  if (name.includes('natural') || name.includes('neural') || name.includes('enhanced')) score += 3;
  if (v.localService) score += 1;
  return score;
}

function refreshVoices(): void {
  if (!canSpeak()) return;
  try {
    const all = window.speechSynthesis.getVoices();
    cachedVoiceList = all
      .filter((v) => v.lang.toLowerCase().startsWith('de'))
      .sort((a, b) => scoreGermanVoice(b) - scoreGermanVoice(a));
    cachedGermanVoice = cachedVoiceList[0] ?? null;
  } catch {
    // Ignore voice enumeration errors
  }
}

if (canSpeak()) {
  refreshVoices();
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
  } catch {
    // Ignore older browsers without addEventListener on speechSynthesis
  }
}

export function listGermanVoices(): SpeechSynthesisVoice[] {
  if (cachedVoiceList.length === 0) refreshVoices();
  return cachedVoiceList;
}

export function isSpeechMuted(): boolean {
  return !getAppSettings().voiceEnabled;
}

export function setSpeechMuted(muted: boolean): void {
  updateAppSettings({ voiceEnabled: !muted });
  if (muted) {
    queueEpoch += 1;
    stopAllVoiceAudio();
    if (canSpeak()) {
      if (pendingSpeakTimer) {
        window.clearTimeout(pendingSpeakTimer);
        pendingSpeakTimer = null;
      }
      window.speechSynthesis.cancel();
    }
  }
}

function resolveVoiceForLang(lang: 'de' | 'en'): SpeechSynthesisVoice | null {
  if (!canSpeak()) return null;
  if (lang === 'en') {
    const all = window.speechSynthesis.getVoices();
    return (
      all.find((v) => v.lang.toLowerCase() === 'en-gb') ||
      all.find((v) => v.lang.toLowerCase().startsWith('en')) ||
      null
    );
  }
  const voices = listGermanVoices();
  const { preferredVoiceUri } = getAppSettings();
  if (preferredVoiceUri) {
    const chosen = voices.find((v) => v.voiceURI === preferredVoiceUri);
    if (chosen) return chosen;
  }
  return cachedGermanVoice ?? voices[0] ?? null;
}

/**
 * Unlocks browser autoplay restrictions for both Web Audio API (studio MP3s)
 * and Web Speech API (fallback). Call inside a user gesture handler.
 */
export function unlockSpeech(): void {
  unlockAudioBus();
  if (!canSpeak() || unlocked) return;
  try {
    const utterance = new SpeechSynthesisUtterance('');
    utterance.lang = getAppSettings().voiceLanguage === 'en' ? 'en-GB' : 'de-DE';
    utterance.volume = 0;
    window.speechSynthesis.speak(utterance);
    refreshVoices();
    unlocked = true;
  } catch {
    // Ignore speech errors
  }
}

/**
 * Installs a one-time global gesture listener so auto-resumed matches on tablets
 * automatically unlock studio audio & TTS on the very first tap.
 */
export function ensureSpeechAutoUnlock(): void {
  if (typeof window === 'undefined' || autoUnlockInstalled) return;
  autoUnlockInstalled = true;
  const onGesture = () => {
    unlockSpeech();
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
  };
  window.addEventListener('pointerdown', onGesture, { passive: true, once: true });
  window.addEventListener('keydown', onGesture, { passive: true, once: true });
}

function getEnglishDartFallback(segment: number, multiplier: Multiplier): string {
  if (segment === 0) return 'Miss';
  const norm = normalizeMultiplier(segment, multiplier);
  if (segment === 25) return norm === 2 ? 'Bullseye!' : 'Twenty five';
  const prefix = norm === 3 ? 'Triple ' : norm === 2 ? 'Double ' : '';
  return `${prefix}${segment}`;
}

function getDartClipKey(segment: number, multiplier: Multiplier): string {
  if (segment === 0) return 'miss';
  const norm = normalizeMultiplier(segment, multiplier);
  if (segment === 25) return norm === 2 ? 'dbull' : 'bull';
  const prefix = norm === 3 ? 't' : norm === 2 ? 'd' : 's';
  return `${prefix}${segment}`;
}

function speakUtteranceAsync(text: string, lang: 'de' | 'en', cancelFirst = false): Promise<void> {
  const settings = getAppSettings();
  if (!canSpeak() || !settings.voiceEnabled || settings.volume <= 0.01 || !text.trim()) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    try {
      if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      const run = () => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang === 'en' ? 'en-GB' : 'de-DE';
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
        utterance.volume = Math.min(1, Math.max(0, getAppSettings().volume));
        const voice = resolveVoiceForLang(lang);
        if (voice) utterance.voice = voice;
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        window.setTimeout(finish, 4000);
        window.speechSynthesis.speak(utterance);
      };

      if (cancelFirst) {
        const seq = ++speakSeq;
        if (pendingSpeakTimer) window.clearTimeout(pendingSpeakTimer);
        window.speechSynthesis.cancel();
        pendingSpeakTimer = window.setTimeout(() => {
          pendingSpeakTimer = null;
          if (seq === speakSeq) run();
          else resolve();
        }, 40);
      } else {
        run();
      }
    } catch {
      resolve();
    }
  });
}

async function tryPlayStudioClip(relativePath: string): Promise<boolean> {
  const settings = getAppSettings();
  if (!settings.voiceEnabled || settings.volume <= 0.01) return true;
  if (missingClips.has(relativePath)) return false;

  const decoded = getDecodedCachedClip(relativePath);
  if (decoded) {
    return playDecodedClip(decoded);
  }

  let bytes = fetchedClipBytes.get(relativePath);
  if (!bytes) {
    try {
      const res = await fetch(`./audio/${relativePath}`);
      if (!res.ok) {
        missingClips.add(relativePath);
        return false;
      }
      const ct = res.headers.get('content-type') ?? '';
      // Avoid decoding SPA fallback HTML as audio
      if (ct.includes('text/html')) {
        missingClips.add(relativePath);
        return false;
      }
      bytes = await res.arrayBuffer();
      if (bytes.byteLength < 256) {
        missingClips.add(relativePath);
        return false;
      }
      fetchedClipBytes.set(relativePath, bytes);
    } catch {
      return false;
    }
  }

  return playAudioBytes(bytes, relativePath);
}

function enqueueVoice(task: (epoch: number) => Promise<void>, interrupt = false): void {
  const settings = getAppSettings();
  if (!settings.voiceEnabled || settings.volume <= 0.01) return;

  if (interrupt) {
    queueEpoch += 1;
    stopAllVoiceAudio();
    if (canSpeak()) window.speechSynthesis.cancel();
  }
  const myEpoch = queueEpoch;
  voiceQueue = voiceQueue
    .then(() => (myEpoch === queueEpoch ? task(myEpoch) : undefined))
    .catch(() => {});
}

async function playSpecialClipOrFallback(specialKey: string, fallbackText: string): Promise<void> {
  const ok = await tryPlayStudioClip(`special/${specialKey}.mp3`);
  if (!ok) {
    await speakUtteranceAsync(fallbackText, 'en');
  }
}

export function announceThrow(
  segment: number,
  multiplier: Multiplier,
  event?: ThrowEvent
): void {
  const { voiceLanguage } = getAppSettings();
  const clipKey = getDartClipKey(segment, multiplier);
  const fallbackBase =
    voiceLanguage === 'en'
      ? getEnglishDartFallback(segment, multiplier)
      : getGermanDartSpeech(segment, multiplier);

  const hasSpecial = Boolean(
    event?.isMatchWon ||
      event?.isLegWon ||
      event?.isBust ||
      event?.is180 ||
      (event?.isLastDartOfVisit &&
        event.visitSum !== undefined &&
        (event.visitSum === 140 || event.visitSum === 100))
  );

  enqueueVoice(async (epoch) => {
    const ok = await tryPlayStudioClip(`${voiceLanguage}/${clipKey}.mp3`);
    if (!ok && epoch === queueEpoch) {
      await speakUtteranceAsync(fallbackBase, voiceLanguage);
    }
    if (epoch !== queueEpoch || !event) return;

    // PDC-style special calls are ALWAYS played in English!
    if (event.isMatchWon) {
      await playSpecialClipOrFallback('gameshot_match', 'Game shot, and the match!');
    } else if (event.isLegWon) {
      await playSpecialClipOrFallback('gameshot', 'Game shot!');
    } else if (event.isBust) {
      await playSpecialClipOrFallback('bust', 'Bust! No score!');
    } else if (event.is180) {
      await playSpecialClipOrFallback('180', 'One hundred and eighty!');
    } else if (event.isLastDartOfVisit && event.visitSum === 140) {
      await playSpecialClipOrFallback('140', 'One hundred and forty!');
    } else if (event.isLastDartOfVisit && event.visitSum === 100) {
      await playSpecialClipOrFallback('100', 'One hundred!');
    }
  }, hasSpecial);
}

export function announceVisitSum(sum: number, event?: ThrowEvent): void {
  const { voiceLanguage } = getAppSettings();

  enqueueVoice(async (epoch) => {
    if (event?.is180 || sum === 180) {
      await playSpecialClipOrFallback('180', 'One hundred and eighty!');
      return;
    }
    if (event?.isBust) {
      await playSpecialClipOrFallback('bust', 'Bust! No score!');
      return;
    }
    if (event?.isMatchWon) {
      await playSpecialClipOrFallback('gameshot_match', 'Game shot, and the match!');
      return;
    }
    if (event?.isLegWon) {
      await playSpecialClipOrFallback('gameshot', 'Game shot!');
      return;
    }
    if (sum === 140) {
      await playSpecialClipOrFallback('140', 'One hundred and forty!');
      return;
    }
    if (sum === 100) {
      await playSpecialClipOrFallback('100', 'One hundred!');
      return;
    }
    if (sum === 0) {
      const ok = await tryPlayStudioClip(`${voiceLanguage}/noscore.mp3`);
      if (!ok && epoch === queueEpoch) {
        await speakUtteranceAsync(voiceLanguage === 'en' ? 'No score' : 'Keine Punkte', voiceLanguage);
      }
      return;
    }
    await speakUtteranceAsync(String(sum), voiceLanguage);
  }, Boolean(event?.isMatchWon || event?.isLegWon || event?.isBust || event?.is180));
}

export function announceSkippedVisit(): void {
  const { voiceLanguage } = getAppSettings();
  enqueueVoice(async (epoch) => {
    const ok = await tryPlayStudioClip(`${voiceLanguage}/noscore.mp3`);
    if (!ok && epoch === queueEpoch) {
      await speakUtteranceAsync(voiceLanguage === 'en' ? 'No score' : 'Keine Punkte', voiceLanguage);
    }
  }, false);
}

/**
 * Announces whose turn it is next using the studio "Next player / Nächster Spieler" clip
 * followed by the cached studio name clip (IndexedDB / Worker) or browser TTS fallback.
 */
export function announceNextPlayer(playerName: string | null | undefined): void {
  const cleanName = (playerName ?? '').trim();
  if (!cleanName) return;
  const { voiceLanguage } = getAppSettings();

  enqueueVoice(async (epoch) => {
    const okIntro = await tryPlayStudioClip(`${voiceLanguage}/next_player.mp3`);
    if (!okIntro && epoch === queueEpoch) {
      await speakUtteranceAsync(
        voiceLanguage === 'en' ? 'Next player' : 'Nächster Spieler',
        voiceLanguage
      );
    }
    if (epoch !== queueEpoch) return;

    const cachedBytes = await getCachedNameAudio(cleanName, voiceLanguage);
    if (cachedBytes && epoch === queueEpoch) {
      const played = await playAudioBytes(cachedBytes, `name:${voiceLanguage}:${cleanName.toLowerCase()}`);
      if (played) return;
    }
    if (epoch === queueEpoch) {
      await speakUtteranceAsync(cleanName, voiceLanguage);
    }
  }, false);
}

export function announceChatMessage(senderName: string, text: string): void {
  const settings = getAppSettings();
  if (!settings.voiceEnabled || !settings.chatVoiceEnabled || settings.volume <= 0.01) return;
  const cleanText = text.replace(/\d/g, '').trim();
  if (!cleanText) return;
  const cleanName = senderName.replace(/\d/g, '').trim();
  const phrase = cleanName ? `${cleanName} sagt: ${cleanText}` : cleanText;
  enqueueVoice(async () => {
    await speakUtteranceAsync(phrase, 'de');
  }, false);
}

export function announceTestPhrase(): void {
  unlockSpeech();
  enqueueVoice(async (epoch) => {
    const ok = await tryPlayStudioClip('special/180.mp3');
    if (!ok && epoch === queueEpoch) {
      await speakUtteranceAsync('One hundred and eighty!', 'en', true);
      return;
    }
    if (epoch === queueEpoch) {
      const lang = getAppSettings().voiceLanguage;
      const ok2 = await tryPlayStudioClip(`${lang}/t20.mp3`);
      if (!ok2 && epoch === queueEpoch) {
        await speakUtteranceAsync(
          lang === 'en' ? 'Triple twenty' : 'Triple Zwanzig',
          lang
        );
      }
    }
  }, true);
}
