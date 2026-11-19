/**
 * Self-contained, deterministic physically-inspired additive voices.
 * This is synthesis, NOT multisampling of authentic oud, qanun or nay.
 * The separate envelope and noise/vibrato models prevent all instruments
 * from being identical sine stacks. Frequencies retain fractional cents.
 */

export type LocalInstrument = "oud" | "qanun" | "nay" | "piano" | "electronic";

type VoiceProfile = {
  partials: readonly number[];
  attack: number;
  decay: number;
  sustain: number;
  vibratoCents: number;
  vibratoHz: number;
  vibratoAfter: number;
  detuneCents: number;
  breathNoise: number;
};

const VOICES: Record<LocalInstrument, VoiceProfile> = {
  oud: {
    partials: [1, 0.43, 0.24, 0.11, 0.04],
    attack: 0.004, decay: 4.5, sustain: 0.08,
    vibratoCents: 0, vibratoHz: 0, vibratoAfter: 0,
    detuneCents: 1.5, breathNoise: 0.002,
  },
  qanun: {
    partials: [1, 0.48, 0.27, 0.18, 0.07],
    attack: 0.003, decay: 3.3, sustain: 0.12,
    vibratoCents: 0, vibratoHz: 0, vibratoAfter: 0,
    detuneCents: 4, breathNoise: 0.001,
  },
  nay: {
    partials: [1, 0.11, 0.06, 0.025],
    attack: 0.055, decay: 0.38, sustain: 0.70,
    vibratoCents: 13, vibratoHz: 5.1, vibratoAfter: 0.14,
    detuneCents: 0, breathNoise: 0.035,
  },
  piano: {
    partials: [1, 0.26, 0.13, 0.08],
    attack: 0.003, decay: 3.5, sustain: 0.13,
    vibratoCents: 0, vibratoHz: 0, vibratoAfter: 0,
    detuneCents: 0.4, breathNoise: 0.001,
  },
  electronic: {
    partials: [1, 0.30, 0.20, 0.12, 0.05],
    attack: 0.02, decay: 0.32, sustain: 0.75,
    vibratoCents: 5, vibratoHz: 4.3, vibratoAfter: 0.18,
    detuneCents: 2.5, breathNoise: 0,
  },
};

export type VoiceRenderOptions = {
  startSample: number;
  sampleRate: number;
  seconds: number;
  frequency: number;
  velocity: number;
  gain: number;
  instrument: LocalInstrument;
  seed: number;
};

/** Writes one note onto an existing mono buffer, with fade in/out and no tail. */
export function renderInstrumentVoice(out: Float32Array, o: VoiceRenderOptions): void {
  if (!Number.isInteger(o.sampleRate) || o.sampleRate < 8000 || o.sampleRate > 96000 ||
    !Number.isInteger(o.startSample) || o.startSample < 0 ||
    !Number.isFinite(o.seconds) || o.seconds <= 0 || o.seconds > 12 ||
    !Number.isFinite(o.frequency) || o.frequency <= 0 || o.frequency > o.sampleRate * 0.45 ||
    !Number.isFinite(o.velocity) || o.velocity < 0 || o.velocity > 2 ||
    !Number.isFinite(o.gain) || o.gain < 0 || o.gain > 1) {
    throw new RangeError("Invalid synthetic instrument rendering parameters");
  }
  const profile = VOICES[o.instrument];
  if (!profile) throw new RangeError("Unknown synthetic instrument");
  if (o.startSample >= out.length || o.gain === 0 || o.velocity === 0) return;

  const len = Math.min(
    Math.floor(o.seconds * o.sampleRate),
    out.length - o.startSample,
  );
  if (!len) return;
  const detuneRatio = Math.pow(2, profile.detuneCents / 1200);
  let phase = 0;
  let noiseState = (o.seed >>> 0) || 1;
  let noiseFiltered = 0;
  const release = Math.min(0.055, o.seconds * 0.22);
  const advance = 1 / o.sampleRate;
  const fadeOutFrom = Math.max(0, o.seconds - release);
  // For a bright but not harsh spectral tilt, halve total harmonics energy.
  const harmonicNorm = Math.sqrt(profile.partials.reduce((sum, partial) => sum + partial * partial, 0));

  for (let i = 0; i < len; i++) {
    const t = i * advance;
    const vibrato = t <= profile.vibratoAfter ? 0 :
      profile.vibratoCents * Math.min(1, (t - profile.vibratoAfter) * 4) *
      Math.sin(2 * Math.PI * profile.vibratoHz * (t - profile.vibratoAfter));
    const instantaneousFreq = o.frequency * Math.pow(2, vibrato / 1200);
    phase += 2 * Math.PI * instantaneousFreq * advance;
    const attack = Math.min(1, t / profile.attack);
    const releaseEnvelope = t < fadeOutFrom ? 1 :
      Math.max(0, (o.seconds - t) / Math.max(release, 0.0001));
    const envelope = attack * releaseEnvelope *
      (profile.sustain + (1 - profile.sustain) * Math.exp(-profile.decay * t));

    let tone = 0;
    for (let h = 0; h < profile.partials.length; h++) {
      const harmonic = h + 1;
      // Avoid strong aliased upper partials for high pitches.
      if (instantaneousFreq * harmonic >= o.sampleRate * 0.44) break;
      tone += profile.partials[h]! * Math.sin(phase * harmonic);
    }
    if (profile.detuneCents > 0) {
      tone += 0.16 * Math.sin(phase * detuneRatio);
    }
    if (profile.breathNoise) {
      noiseState ^= noiseState << 13;
      noiseState ^= noiseState >>> 17;
      noiseState ^= noiseState << 5;
      const noise = (noiseState >>> 0) / 2147483647.5 - 1;
      noiseFiltered = noiseFiltered * 0.75 + noise * 0.25;
      tone += noiseFiltered * profile.breathNoise;
    }
    out[o.startSample + i]! +=
      (tone / harmonicNorm) * envelope * o.velocity * o.gain * 0.15;
  }
}

export function isLocalInstrument(id: string): id is LocalInstrument {
  return Object.prototype.hasOwnProperty.call(VOICES, id);
}
