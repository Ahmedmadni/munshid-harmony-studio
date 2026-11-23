/**
 * Gentle voice-only noise gate, applied to a freshly decoded recording before
 * adding accompaniment. This attenuates low-level gaps between phrases; it is
 * NOT spectral denoising and cannot remove noise underneath audible words.
 * Original Blob files and stored project takes remain unchanged.
 */
export const DEFAULT_VOCAL_GATE_THRESHOLD_DB = -45;
export const MIN_VOCAL_GATE_THRESHOLD_DB = -65;
export const MAX_VOCAL_GATE_THRESHOLD_DB = -25;

type MutableAudioBuffer = Pick<AudioBuffer, "numberOfChannels" | "length" | "sampleRate" | "getChannelData">;

export function validateVocalGateThreshold(thresholdDb: number): void {
  if (!Number.isFinite(thresholdDb) ||
      thresholdDb < MIN_VOCAL_GATE_THRESHOLD_DB ||
      thresholdDb > MAX_VOCAL_GATE_THRESHOLD_DB) {
    throw new RangeError("Voice gate threshold must be between -65 and -25 dBFS");
  }
}

/**
 * Single linked detector for all channels: stereo balance is preserved, and
 * whispers above threshold are not accidentally attenuated on one side.
 * Hysteresis + hold + 6ms attack / 75ms release reduce audible pumping.
 */
export function applyVocalNoiseGate(buffer: MutableAudioBuffer, thresholdDb = DEFAULT_VOCAL_GATE_THRESHOLD_DB): void {
  validateVocalGateThreshold(thresholdDb);
  if (!Number.isFinite(buffer.sampleRate) || buffer.sampleRate < 1000 || buffer.sampleRate > 192000 ||
      !Number.isInteger(buffer.numberOfChannels) || buffer.numberOfChannels < 1 || buffer.numberOfChannels > 8 ||
      !Number.isInteger(buffer.length) || buffer.length < 1) {
    throw new RangeError("Invalid voice audio buffer");
  }
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  if (channels.some(channel => channel.length !== buffer.length)) throw new RangeError("Invalid channel length");

  const threshold = 10 ** (thresholdDb / 20);
  const closeThreshold = threshold * 0.65;
  const floorGain = 10 ** (-18 / 20); // -18dB in quiet gaps, not full silence.
  const attackCoefficient = Math.exp(-1 / (0.006 * buffer.sampleRate));
  const releaseCoefficient = Math.exp(-1 / (0.075 * buffer.sampleRate));
  const detectorDecay = Math.exp(-1 / (0.025 * buffer.sampleRate));
  const holdFrames = Math.round(buffer.sampleRate * 0.045);
  let lastAboveThreshold = -holdFrames - 1;
  let detector = 0;
  let gain = floorGain;
  let open = false;

  for (let i = 0; i < buffer.length; i++) {
    let level = 0;
    for (const channel of channels) {
      const sample = channel[i]!;
      if (!Number.isFinite(sample)) throw new RangeError("Nonfinite input audio sample");
      level = Math.max(level, Math.abs(sample));
    }
    detector = level > detector ? level : detector * detectorDecay + level * (1 - detectorDecay);
    if (detector >= threshold) {
      open = true;
      lastAboveThreshold = i;
    } else if (open && detector < closeThreshold && i - lastAboveThreshold > holdFrames) {
      open = false;
    }
    const target = open ? 1 : floorGain;
    const coefficient = open ? attackCoefficient : releaseCoefficient;
    gain = target + (gain - target) * coefficient;
    for (const channel of channels) channel[i] = channel[i]! * gain;
  }
}
