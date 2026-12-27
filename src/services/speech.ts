import { getGermanDartSpeech } from '../game/constants';
import type { Multiplier, ThrowEvent } from '../types/darts';
import { getAppSettings, updateAppSettings } from './settings';

let unlocked = false;
let autoUnlockInstalled = false;
let cachedGermanVoice: SpeechSynthesisVoice | null = null;
let cachedVoiceList: SpeechSynthesisVoice[] = [];
let speakSeq = 0;
let pendingSpeakTimer: number | null = null;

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
  if (muted && canSpeak()) {
    if (pendingSpeakTimer) {
      window.clearTimeout(pendingSpeakTimer);
      pendingSpeakTimer = null;
    }
    window.speechSynthesis.cancel();
  }
}

function resolveGermanVoice(): SpeechSynthesisVoice | null {
  if (!canSpeak()) return null;
  const voices = listGermanVoices();
  const { preferredVoiceUri } = getAppSettings();
  if (preferredVoiceUri) {
    const chosen = voices.find((v) => v.voiceURI === preferredVoiceUri);
    if (chosen) return chosen;
  }
  return cachedGermanVoice ?? voices[0] ?? null;
}

/**
 * Unlocks browser autoplay restrictions for Web Speech API.
 * Should be called inside a user gesture handler (e.g., "Spiel starten" or first touch).
 */
export function unlockSpeech(): void {
  if (!canSpeak() || unlocked) return;
  try {
    const utterance = new SpeechSynthesisUtterance('');
    utterance.lang = 'de-DE';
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
 * automatically unlock Web Speech API on the very first tap.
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

interface SpeakOptions {
  priority?: boolean;
  queue?: boolean;
}

function dispatchUtterance(text: string, volume: number): void {
  if (!canSpeak()) return;
  try {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'de-DE';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    // Web Speech API caps volume at 1.0 (anything >= 100% uses full native speech volume)
    utterance.volume = Math.min(1, Math.max(0, volume));

    const voice = resolveGermanVoice();
    if (voice) utterance.voice = voice;

    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech errors
  }
}

function speakText(text: string, options: SpeakOptions = {}): void {
  const settings = getAppSettings();
  if (!canSpeak() || !settings.voiceEnabled || settings.volume <= 0.01 || !text.trim()) return;

  const { priority = false, queue = false } = options;

  try {
    if (queue) {
      // Do not cancel active dart callouts — queue cleanly behind them
      dispatchUtterance(text, settings.volume);
      return;
    }

    const shouldCancel = priority || window.speechSynthesis.speaking || window.speechSynthesis.pending;
    if (pendingSpeakTimer) {
      window.clearTimeout(pendingSpeakTimer);
      pendingSpeakTimer = null;
    }

    const currentSeq = ++speakSeq;
    if (shouldCancel) {
      window.speechSynthesis.cancel();
      // Short delay avoids Chrome/Android silent-drop bug on synchronous cancel() + speak()
      pendingSpeakTimer = window.setTimeout(() => {
        pendingSpeakTimer = null;
        if (currentSeq !== speakSeq) return;
        dispatchUtterance(text, getAppSettings().volume);
      }, 45);
    } else {
      dispatchUtterance(text, settings.volume);
    }
  } catch {
    // Ignore speech errors
  }
}

function buildEventSuffix(event?: ThrowEvent): string {
  if (!event) return '';
  if (event.isMatchWon) {
    return event.winnerName
      ? ` Game Shot, ${event.winnerName} gewinnt!`
      : ' Game Shot!';
  }
  if (event.isLegWon) {
    return event.winnerName
      ? ` Game Shot! Leg geht an ${event.winnerName}!`
      : ' Game Shot!';
  }
  if (event.isBust) {
    return ' Bust – überworfen!';
  }
  if (event.is180) {
    return ' Einhundertachtzig!';
  }
  return '';
}

export function announceThrow(
  segment: number,
  multiplier: Multiplier,
  event?: ThrowEvent
): void {
  const base = getGermanDartSpeech(segment, multiplier);
  const suffix = buildEventSuffix(event);
  speakText(`${base}.${suffix}`, { priority: Boolean(suffix) });
}

export function announceVisitSum(sum: number, event?: ThrowEvent): void {
  const suffix = buildEventSuffix(event);
  if (event?.is180) {
    speakText('Einhundertachtzig!', { priority: true });
    return;
  }
  if (event?.isMatchWon) {
    speakText(
      event.winnerName
        ? `${sum}. Game Shot, ${event.winnerName} gewinnt!`
        : `${sum}. Game Shot!`,
      { priority: true }
    );
    return;
  }
  if (event?.isBust) {
    speakText('Bust – überworfen!', { priority: true });
    return;
  }
  speakText(`${sum}.${suffix}`, { priority: Boolean(suffix) });
}

export function announceSkippedVisit(): void {
  speakText('Keine Punkte.', { priority: false });
}

export function announceChatMessage(senderName: string, text: string): void {
  const settings = getAppSettings();
  if (!settings.voiceEnabled || !settings.chatVoiceEnabled || settings.volume <= 0.01) return;
  const cleanText = text.replace(/\d/g, '').trim();
  if (!cleanText) return;
  const cleanName = senderName.replace(/\d/g, '').trim();
  const phrase = cleanName ? `${cleanName} sagt: ${cleanText}` : cleanText;
  speakText(phrase, { priority: false, queue: true });
}

export function announceTestPhrase(): void {
  unlockSpeech();
  speakText('BaDi Darts bereit. Einhundertachtzig!', { priority: true });
}
