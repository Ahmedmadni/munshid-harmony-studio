import type { Effects } from "./munshid-store";

/** Offline vocal processing; never mutates the source recording. */
export async function renderVocalEffects(
  source: AudioBuffer,
  fx: Effects,
  window?: { startSeconds: number; durationSeconds: number },
): Promise<AudioBuffer> {
  if (!Number.isFinite(source.duration) || source.duration <= 0 || source.duration > 180) {
    throw new RangeError("Invalid vocal duration");
  }
  const clamp = (value: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  if (window && (
    !Number.isFinite(window.startSeconds) || window.startSeconds < 0 ||
    !Number.isFinite(window.durationSeconds) || window.durationSeconds <= 0 ||
    window.startSeconds + window.durationSeconds > source.duration + 1 / source.sampleRate
  )) {
    throw new RangeError("Invalid bounded FX source window");
  }
  const rate = source.sampleRate;
  const frames = window ? Math.ceil(window.durationSeconds * rate) : source.length;
  const ctx = new OfflineAudioContext(Math.min(2, source.numberOfChannels), frames, rate);
  const src = ctx.createBufferSource();
  src.buffer = source;
  const high = ctx.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = clamp(fx.highPass, 20, 800);
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = clamp(fx.lowPass, 2000, Math.min(20000, rate * 0.49));
  const comp = ctx.createDynamicsCompressor();
  const amount = clamp(fx.compression, 0, 100) / 100;
  comp.threshold.value = -6 - amount * 42;
  comp.ratio.value = 1 + amount * 15;
  comp.attack.value = 0.008;
  comp.release.value = 0.2;
  src.connect(high).connect(low).connect(comp);
  const bus = ctx.createGain();
  const reverb = clamp(fx.reverb, 0, 100) / 100;
  const echo = clamp(fx.delay, 0, 100) / 100;
  const dry = ctx.createGain();
  dry.gain.value = 1 / (1 + reverb * 0.65 + echo * 0.4);
  comp.connect(dry).connect(bus);
  if (echo > 0) {
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.08 + echo * 0.4;
    const feedback = ctx.createGain();
    feedback.gain.value = echo * 0.4;
    const wet = ctx.createGain();
    wet.gain.value = echo * 0.5;
    comp.connect(delay);
    delay.connect(feedback).connect(delay);
    delay.connect(wet).connect(bus);
  }
  if (reverb > 0) {
    const impulse = ctx.createBuffer(2, Math.ceil(rate * 1.5), rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      let seed = 37 + channel * 79;
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
        data[i] = ((seed >>> 0) / 2147483648 - 1) * Math.pow(1 - i / data.length, 2.8);
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = reverb * 0.35;
    comp.connect(convolver).connect(wet).connect(bus);
  }
  bus.connect(ctx.destination);
  // Processing only the requested source window limits the OfflineAudioContext
  // PCM allocation. Delay/reverb tails beyond the preview are intentionally cut.
  if (window) src.start(0, window.startSeconds, window.durationSeconds);
  else src.start();
  const output = await ctx.startRendering();
  let peak = 0;
  for (let channel = 0; channel < output.numberOfChannels; channel++) {
    const data = output.getChannelData(channel);
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]!));
  }
  if (peak > 0.98) {
    const gain = 0.98 / peak;
    for (let channel = 0; channel < output.numberOfChannels; channel++) {
      const data = output.getChannelData(channel);
      for (let i = 0; i < data.length; i++) data[i] = data[i]! * gain;
    }
  }
  return output;
}
