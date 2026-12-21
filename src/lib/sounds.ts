"use client";

const SOUND_ENABLED_KEY = "taskflow_sounds_enabled_v1";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundsEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const val = localStorage.getItem(SOUND_ENABLED_KEY);
    return val === null ? true : val === "true";
  } catch {
    return true;
  }
}

export function setSoundsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SOUND_ENABLED_KEY, String(enabled));
  } catch {
    // ignore
  }
}

function playTone(
  freq: number,
  durationMs: number,
  type: OscillatorType = "sine",
  volume = 0.06,
  delayMs = 0,
  endFreq?: number
) {
  if (!isSoundsEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime + delayMs / 1000;
  const end = start + durationMs / 1000;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), end);
  }

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(end + 0.02);
}

/** Crisp soft click when switching tabs or toggling UI */
export function playToggleSound() {
  playTone(620, 45, "triangle", 0.035, 0, 480);
}

/** Soft upward pop when adding a new task or reminder */
export function playAddSound() {
  playTone(420, 80, "sine", 0.055, 0, 680);
}

/** Warm gentle two-note chime on completion */
export function playCompleteSound() {
  playTone(587.33, 120, "sine", 0.06, 0); // D5
  playTone(880, 210, "sine", 0.065, 70); // A5
}

/** Tiny tactile tick when dropping a dragged card */
export function playDropSound() {
  playTone(260, 55, "triangle", 0.045, 0, 170);
}

/** Soft low note on delete / trash */
export function playDeleteSound() {
  playTone(240, 120, "sine", 0.05, 0, 120);
}

/** Gentle ping on restore */
export function playRestoreSound() {
  playTone(493.88, 110, "sine", 0.05, 0, 659.25); // B4 -> E5
}
