/** Lightweight, deterministic waveform preview, not full-resolution DAW audio. */
export function waveformPeaks(samples: Float32Array, bars = 120): number[] {
  if (!Number.isInteger(bars) || bars < 4 || bars > 512) {
    throw new RangeError("Invalid waveform resolution");
  }
  const peaks = new Array<number>(bars).fill(0);
  if (samples.length === 0) return peaks;
  for (let i = 0; i < bars; i++) {
    const from = Math.floor(i * samples.length / bars);
    const to = Math.min(samples.length, Math.max(from + 1, Math.floor((i + 1) * samples.length / bars)));
    // Sample at most 192 source samples per bar to keep a 180s clip responsive.
    const step = Math.max(1, Math.floor((to - from) / 192));
    let peak = 0;
    for (let sample = from; sample < to; sample += step) {
      peak = Math.max(peak, Math.abs(samples[sample] ?? 0));
    }
    peaks[i] = Math.min(1, peak);
  }
  return peaks;
}

export function clampClipEditMs(durationMs: number, trimStartMs: number, trimEndMs: number): {
  trimStartMs: number;
  trimEndMs: number;
} {
  if (!Number.isFinite(durationMs) || durationMs <= 40) return { trimStartMs: 0, trimEndMs: 0 };
  const total = Math.floor(durationMs);
  const maxTrim = total - 40; // leave an audible minimum length
  const start = Math.round(Math.max(0, Math.min(maxTrim, trimStartMs)));
  const end = Math.round(Math.max(0, Math.min(maxTrim - start, trimEndMs)));
  return { trimStartMs: start, trimEndMs: end };
}

export function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const tenths = Math.floor(seconds * 10);
  const mins = Math.floor(tenths / 600);
  const secs = Math.floor((tenths % 600) / 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths % 10}`;
}
