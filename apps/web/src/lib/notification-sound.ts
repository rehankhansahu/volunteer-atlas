'use client';

const MUTE_KEY = 'va_notif_muted';
const DEBOUNCE_MS = 2000;

let sharedCtx: AudioContext | null = null;
let unlocked = false;
let lastPlayedAt = 0;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export function isNotificationSoundMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setNotificationSoundMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function unlockNotificationAudio(): void {
  if (typeof window === 'undefined') return;
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return;
    if (!sharedCtx) {
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => undefined);
    }
    unlocked = true;
  } catch {
    // ignore Web Audio failures on restricted environments
  }
}

export function playNotificationPing(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNotificationSoundMuted()) return false;
  const nowMs = Date.now();
  if (nowMs - lastPlayedAt < DEBOUNCE_MS) return false;

  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return false;
    if (!sharedCtx) {
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === 'suspended') {
      if (!unlocked) return false;
      void sharedCtx.resume().catch(() => undefined);
    }

    const t = sharedCtx.currentTime;
    const playTone = (freq: number, startOffset: number, duration: number) => {
      if (!sharedCtx) return;
      const osc = sharedCtx.createOscillator();
      const gain = sharedCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + startOffset);
      gain.gain.setValueAtTime(0.0001, t + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.15, t + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + startOffset + duration);
      osc.connect(gain);
      gain.connect(sharedCtx.destination);
      osc.start(t + startOffset);
      osc.stop(t + startOffset + duration + 0.02);
    };

    // Subtle 2-note pleasant ping (~0.15 peak volume)
    playTone(659.25, 0, 0.14);
    playTone(880, 0.11, 0.19);
    lastPlayedAt = nowMs;
    return true;
  } catch {
    return false;
  }
}

export function resetNotificationSoundStateForTests(): void {
  lastPlayedAt = 0;
  unlocked = false;
  sharedCtx = null;
}
