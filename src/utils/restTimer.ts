import { useSyncExternalStore } from 'react';

/**
 * Rest timer between sets. Stored as an end time (not a countdown), so it keeps the
 * right time while the app is in the background or reloads. Lives in localStorage:
 * it is a UI state, not workout data, and is not part of backups.
 */
export interface RestState {
  /** Epoch ms when the rest ends. */
  endAt: number;
  /** Full length in seconds, for the progress bar. */
  total: number;
}

const STATE_KEY = 'gymlog:restTimer';
const SECONDS_KEY = 'gymlog:restSeconds';
export const REST_OPTIONS = [0, 60, 90, 120, 180] as const;
export const DEFAULT_REST_SECONDS = 90;
const MAX_SECONDS = 15 * 60;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function read<T>(key: string, parse: (raw: string) => T | null): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : parse(raw);
  } catch {
    return null;
  }
}

function parseState(raw: string): RestState | null {
  const v = JSON.parse(raw) as Partial<RestState>;
  return typeof v.endAt === 'number' && typeof v.total === 'number' && v.total > 0 ? { endAt: v.endAt, total: v.total } : null;
}

let state: RestState | null = read(STATE_KEY, parseState);
let seconds: number = read(SECONDS_KEY, (raw) => {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= MAX_SECONDS ? n : null;
}) ?? DEFAULT_REST_SECONDS;

function setState(next: RestState | null) {
  state = next;
  try {
    if (next) localStorage.setItem(STATE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STATE_KEY);
  } catch {
    // private mode / quota: the timer still works for this page
  }
  emit();
}

// Another tab or window changed it.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STATE_KEY) {
      state = read(STATE_KEY, parseState);
      emit();
    }
  });
}

/** Seconds left, never negative. */
export const remainingSeconds = (s: RestState, now = Date.now()) => Math.max(0, Math.ceil((s.endAt - now) / 1000));

export const getRestState = () => state;

export function getRestSeconds() {
  return seconds;
}

export function setRestSeconds(n: number) {
  seconds = n;
  try {
    localStorage.setItem(SECONDS_KEY, String(n));
  } catch {
    /* ignore */
  }
  if (n === 0) setState(null);
  else emit();
}

/** Starts (or restarts) the rest after a set is saved. Does nothing when the timer is off. */
export function startRest() {
  if (seconds <= 0) return;
  setState({ endAt: Date.now() + seconds * 1000, total: seconds });
}

/** Adds or removes time; stops when no time is left. */
export function adjustRest(deltaSeconds: number) {
  if (!state) return;
  const now = Date.now();
  const endAt = Math.max(now, state.endAt) + deltaSeconds * 1000;
  if (endAt - now <= 0) return setState(null);
  const left = Math.ceil((endAt - now) / 1000);
  setState({ endAt: Math.min(endAt, now + MAX_SECONDS * 1000), total: Math.max(state.total, Math.min(left, MAX_SECONDS)) });
}

export function stopRest() {
  setState(null);
}

export function useRestState() {
  return useSyncExternalStore(subscribe, () => state, () => null);
}

export function useRestSeconds() {
  return useSyncExternalStore(subscribe, () => seconds, () => DEFAULT_REST_SECONDS);
}

// ---- End signal: vibration + short beeps ----

let audio: AudioContext | null = null;

/** Browsers only allow sound after a user gesture; saving a set is one, so prepare it then. */
export function prepareRestSound() {
  if (seconds <= 0) return;
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    audio = null;
  }
}

export function signalRestEnd() {
  navigator.vibrate?.([250, 120, 250, 120, 250]);
  if (!audio || audio.state !== 'running') return;
  const t0 = audio.currentTime;
  for (let i = 0; i < 3; i++) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    const t = t0 + i * 0.3;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }
}
