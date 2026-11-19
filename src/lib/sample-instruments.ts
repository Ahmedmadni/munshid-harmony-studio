import { midiToFrequency } from "./maqam-tuning.ts";
import type { LocalInstrument } from "./instrument-voices.ts";

/**
 * Single-note, user-supplied audio clips, with a reference pitch.
 * No samples are bundled with Munshid and no licensing claim is made.
 */
export type InstrumentSample = {
  name: string;
  rootMidi: number;
  sampleRate: number;
  pcm: Float32Array;
};

export type InstrumentSampleBank = Partial<Record<LocalInstrument, InstrumentSample>>;
export const MAX_SAMPLE_SECONDS = 12;

export function validateInstrumentSample(sample: InstrumentSample): void {
  if (!sample || typeof sample.name !== "string" || !sample.name.trim() ||
      sample.name.length > 160 || !Number.isInteger(sample.rootMidi) ||
      sample.rootMidi < 36 || sample.rootMidi > 96 ||
      !Number.isInteger(sample.sampleRate) || sample.sampleRate < 8000 ||
      sample.sampleRate > 96000 || !(sample.pcm instanceof Float32Array) ||
      sample.pcm.length < 64 || sample.pcm.length > sample.sampleRate * MAX_SAMPLE_SECONDS) {
    throw new RangeError("Invalid or too long instrumental sample");
  }
}

export type SampleVoiceOptions = {
  sample: InstrumentSample;
  out: Float32Array;
  startSample: number;
  outSampleRate: number;
  frequency: number;
  seconds: number;
  velocity: number;
  gain: number;
};

/** Pitch transposition by linear resampling. Not time stretching or advanced sampling. */
export function renderInstrumentSample(options: SampleVoiceOptions): void {
  const { sample, out, startSample, outSampleRate, frequency, seconds, velocity, gain } = options;
  validateInstrumentSample(sample);
  if (!Number.isInteger(startSample) || startSample < 0 ||
      !Number.isInteger(outSampleRate) || outSampleRate < 8000 || outSampleRate > 96000 ||
      !Number.isFinite(frequency) || frequency <= 0 ||
      !Number.isFinite(seconds) || seconds <= 0 || seconds > 12 ||
      !Number.isFinite(velocity) || velocity < 0 || velocity > 2 ||
      !Number.isFinite(gain) || gain < 0 || gain > 1) {
    throw new RangeError("Invalid sampled note settings");
  }
  const playbackRatio = frequency / midiToFrequency(sample.rootMidi);
  const sourceAdvance = (sample.sampleRate / outSampleRate) * playbackRatio;
  const maxLength = Math.min(
    Math.floor(seconds * outSampleRate),
    out.length - startSample,
    Math.floor((sample.pcm.length - 1) / sourceAdvance),
  );
  if (maxLength <= 0) return;
  const attack = Math.max(1, Math.floor(outSampleRate * 0.004));
  const release = Math.max(1, Math.min(Math.floor(outSampleRate * 0.035), Math.floor(maxLength / 4)));
  for (let i = 0; i < maxLength; i++) {
    const p = i * sourceAdvance;
    const idx = Math.floor(p);
    const weight = p - idx;
    const a = sample.pcm[idx]!;
    const z = sample.pcm[idx + 1]!;
    const interpolated = a + (z - a) * weight;
    const fadeIn = Math.min(1, i / attack);
    const fadeOut = Math.min(1, (maxLength - i - 1) / release);
    out[startSample + i]! += interpolated * fadeIn * Math.max(0, fadeOut) * velocity * gain * 0.55;
  }
}
