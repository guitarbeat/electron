/**
 * Synthesized Web Audio API oscillator micro-acoustics and haptic vibration
 * simulation for dynamic notch magnetic snapping, alignment, merging, and release.
 *
 * Uses ultra-short, low-gain shaped oscillator envelopes + low-frequency tactile
 * impulses (simulating physical Taptic Engine detents on desktop speakers/headphones)
 * paired with `navigator.vibrate` patterns on haptic-capable mobile/touch devices.
 */

import { readStoredString } from "@/utils/core";
import { XMB_SOUND_STORAGE_KEY } from "./xmbAudio";

export type NotchTactileCue = "align" | "snap" | "merge" | "unmerge";

type AudioHostWindow = Window & {
  _sharedAudioContext?: AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

const CUE_THROTTLE_MS: Record<NotchTactileCue, number> = {
  align: 75,
  snap: 70,
  merge: 90,
  unmerge: 80,
};

const HAPTIC_PATTERNS: Record<NotchTactileCue, number | number[]> = {
  align: 6,
  snap: [10, 14, 14],
  merge: [14, 22, 24],
  unmerge: 10,
};

const lastCueTimestamp: Record<NotchTactileCue, number> = {
  align: 0,
  snap: 0,
  merge: 0,
  unmerge: 0,
};

function isExplicitlyMuted(): boolean {
  return readStoredString(XMB_SOUND_STORAGE_KEY) === "off";
}

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const host = window as AudioHostWindow;
  if (!host._sharedAudioContext) {
    const Ctx = window.AudioContext ?? host.webkitAudioContext;
    if (!Ctx) return null;
    try {
      host._sharedAudioContext = new Ctx();
    } catch {
      return null;
    }
  }
  if (host._sharedAudioContext.state === "suspended") {
    void host._sharedAudioContext.resume().catch(() => undefined);
  }
  return host._sharedAudioContext;
}

interface OscillatorVoiceSpec {
  type: OscillatorType;
  startHz: number;
  endHz: number;
  durationSec: number;
  peakGain: number;
  delaySec?: number;
  attackSec?: number;
  lowpassHz?: number;
}

function scheduleVoice(
  ctx: AudioContext,
  now: number,
  spec: OscillatorVoiceSpec,
): void {
  const startAt = now + (spec.delaySec ?? 0);
  const attack = spec.attackSec ?? 0.003;
  const endAt = startAt + spec.durationSec;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = spec.type;
  osc.frequency.setValueAtTime(Math.max(20, spec.startHz), startAt);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, spec.endHz), endAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(spec.peakGain, startAt + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, endAt);

  if (spec.lowpassHz && typeof ctx.createBiquadFilter === "function") {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(spec.lowpassHz, startAt);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(endAt + 0.01);
}

function triggerHapticVibration(pattern: number | number[]): void {
  if (typeof navigator === "undefined") return;
  if (typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore vibration errors in restricted browsers or iframes
  }
}

function shouldThrottle(cue: NotchTactileCue): boolean {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsed = now - lastCueTimestamp[cue];
  if (lastCueTimestamp[cue] > 0 && elapsed < CUE_THROTTLE_MS[cue]) {
    return true;
  }
  lastCueTimestamp[cue] = now;
  return false;
}

/** Resets internal cue throttles (useful in unit tests). */
export function resetNotchTactileAudioThrottle(): void {
  lastCueTimestamp.align = 0;
  lastCueTimestamp.snap = 0;
  lastCueTimestamp.merge = 0;
  lastCueTimestamp.unmerge = 0;
}

/**
 * Plays a subtle Web Audio oscillator micro-cue plus synchronized haptic
 * vibration (native `navigator.vibrate` + sub-bass desktop haptic impulse).
 */
export function playNotchTactileCue(cue: NotchTactileCue): void {
  if (typeof window === "undefined") return;
  if (typeof document !== "undefined" && document.hidden) return;
  if (shouldThrottle(cue)) return;

  triggerHapticVibration(HAPTIC_PATTERNS[cue]);

  if (isExplicitlyMuted()) return;
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  switch (cue) {
    case "align":
      // Tactile micro-detent when horizontal centerline locks in
      scheduleVoice(ctx, now, {
        type: "sine",
        startHz: 96,
        endHz: 48,
        durationSec: 0.018,
        peakGain: 0.032,
        attackSec: 0.002,
      });
      scheduleVoice(ctx, now, {
        type: "sine",
        startHz: 520,
        endHz: 640,
        durationSec: 0.024,
        peakGain: 0.026,
        attackSec: 0.002,
      });
      break;

    case "snap":
      // Neodymium magnetic catch: warm filtered thump + crisp fifth shimmer
      scheduleVoice(ctx, now, {
        type: "triangle",
        startHz: 172,
        endHz: 72,
        durationSec: 0.042,
        peakGain: 0.062,
        attackSec: 0.002,
        lowpassHz: 420,
      });
      scheduleVoice(ctx, now, {
        type: "sine",
        startHz: 440,
        endHz: 660,
        durationSec: 0.048,
        peakGain: 0.038,
        attackSec: 0.003,
      });
      break;

    case "merge":
      // Weighted container lock-in + warm two-voice harmonic bloom
      scheduleVoice(ctx, now, {
        type: "sine",
        startHz: 132,
        endHz: 62,
        durationSec: 0.068,
        peakGain: 0.072,
        attackSec: 0.003,
      });
      scheduleVoice(ctx, now, {
        type: "sine",
        startHz: 392,
        endHz: 440,
        durationSec: 0.11,
        peakGain: 0.042,
        attackSec: 0.004,
      });
      scheduleVoice(ctx, now, {
        type: "triangle",
        startHz: 587.33,
        endHz: 659.25,
        durationSec: 0.13,
        peakGain: 0.032,
        delaySec: 0.024,
        attackSec: 0.005,
        lowpassHz: 1800,
      });
      break;

    case "unmerge":
      // Clean downward magnetic separation pop
      scheduleVoice(ctx, now, {
        type: "sine",
        startHz: 150,
        endHz: 82,
        durationSec: 0.036,
        peakGain: 0.045,
        attackSec: 0.002,
      });
      scheduleVoice(ctx, now, {
        type: "sine",
        startHz: 520,
        endHz: 340,
        durationSec: 0.068,
        peakGain: 0.03,
        attackSec: 0.003,
      });
      break;
  }
}

export const playNotchAlignTick = (): void => playNotchTactileCue("align");
export const playNotchMagneticSnap = (): void => playNotchTactileCue("snap");
export const playNotchMergeSuccess = (): void => playNotchTactileCue("merge");
export const playNotchUnmergeRelease = (): void => playNotchTactileCue("unmerge");
