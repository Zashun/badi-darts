import { getGermanDartSpeech } from '../game/constants';
import type { Multiplier, ThrowEvent } from '../types/darts';
import { getAppSettings, updateAppSettings } from './settings';

let unlocked = false;
let cachedGermanVoice: SpeechSynthesisVoice | null = null;

function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function isSpeechMuted(): boolean {
  return !getAppSettings().voiceEnabled;
}

export function setSpeechMuted(muted: boolean): void {
  updateAppSettings({ voiceEnabled: !muted });
  if (muted && canSpeak()) {
    window.speechSynthesis.cancel();
  }
}

function getGermanVoice(): SpeechSynthesisVoice | null {
  if (!canSpeak()) return null;
  if (cachedGermanVoice) return cachedGermanVoice;

  const voices = window.speechSynthesis.getVoices();
  const preferred =
    voices.find((v) => v.lang.toLowerCase() === 'de-de') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('de'));
  if (preferred) cachedGermanVoice = preferred;
  return preferred ?? null;
}

/**
 * Unlocks browser autoplay restrictions for Web Speech API.
 * Should be called inside a user gesture handler (e.g., "Spiel starten").
 */
export function unlockSpeech(): void {
  if (!canSpeak() || unlocked) return;
  try {
    const utterance = new SpeechSynthesisUtterance('');
    utterance.lang = 'de-DE';
    utterance.volume = 0;
    window.speechSynthesis.speak(utterance);
    getGermanVoice();
    unlocked = true;
  } catch {
    // Ignore speech errors
  }
}

function speakText(text: string, priority = false): void {
  const settings = getAppSettings();
  if (!canSpeak() || !settings.voiceEnabled || settings.volume <= 0.01 || !text.trim()) return;
  try {
    if (priority || window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'de-DE';
    utterance.rate = 1.05;
    utterance.pitch = 1.0;
    utterance.volume = Math.min(1, Math.max(0, settings.volume));

    const voice = getGermanVoice();
    if (voice) utterance.voice = voice;

    window.speechSynthesis.speak(utterance);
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
  speakText(`${base}.${suffix}`, Boolean(suffix));
}

export function announceVisitSum(sum: number, event?: ThrowEvent): void {
  const suffix = buildEventSuffix(event);
  if (event?.is180) {
    speakText('Einhundertachtzig!', true);
    return;
  }
  if (event?.isMatchWon) {
    speakText(
      event.winnerName
        ? `${sum}. Game Shot, ${event.winnerName} gewinnt!`
        : `${sum}. Game Shot!`,
      true
    );
    return;
  }
  if (event?.isBust) {
    speakText('Bust – überworfen!', true);
    return;
  }
  speakText(`${sum}.${suffix}`, Boolean(suffix));
}

export function announceSkippedVisit(): void {
  speakText('Keine Punkte.', false);
}

export function announceChatMessage(senderName: string, text: string): void {
  const cleanText = text.replace(/\d/g, '').trim();
  if (!cleanText) return;
  const cleanName = senderName.replace(/\d/g, '').trim();
  const phrase = cleanName ? `${cleanName} sagt: ${cleanText}` : cleanText;
  speakText(phrase, false);
}

export function announceTestPhrase(): void {
  unlockSpeech();
  speakText('BaDi Darts bereit. Einhundertachtzig!', true);
}
