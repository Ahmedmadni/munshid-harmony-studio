import { calculateBackingAlignment } from "./audio-alignment";
import { getMixHeadroom, planVocalClip, validateVocalTake, MAX_VOCAL_TAKES, type VocalTake } from "./vocal-takes";

/**
 * معالجة ما بعد الإنتاج / Post-production mastering.
 * تطبيع + ضغط ديناميكي + معادل ترددي خفيف، ثم تصدير WAV عالي الجودة.
 * Normalize + compression + gentle EQ, then export a high quality WAV.
 */

async function decode(blob: Blob): Promise<AudioBuffer> {
  const buf = await blob.arrayBuffer();
  const ctx = new AudioContext();
  try {
    return await ctx.decodeAudioData(buf);
  } finally {
    await ctx.close();
  }
}

/** تطبيع الذروة / peak normalization to -1 dBFS */
function normalizeAudio(buffer: AudioBuffer, target = 0.89) {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i]!);
      if (v > peak) peak = v;
    }
  }
  if (peak <= 0.0001) return buffer;
  const gain = target / peak;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = data[i]! * gain;
  }
  return buffer;
}

/** ضغط + معادل ترددي عبر عرض دون اتصال / compression + EQ via offline render */
async function compressAndEq(buffer: AudioBuffer): Promise<AudioBuffer> {
  const off = new OfflineAudioContext(
    buffer.numberOfChannels,
    buffer.length,
    buffer.sampleRate,
  );
  const src = off.createBufferSource();
  src.buffer = buffer;

  const hp = off.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 70;

  const presence = off.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 3200; // إبراز وضوح الصوت البشري
  presence.Q.value = 0.9;
  presence.gain.value = 3;

  const warmth = off.createBiquadFilter();
  warmth.type = "peaking";
  warmth.frequency.value = 220;
  warmth.Q.value = 0.8;
  warmth.gain.value = 1.5;

  const air = off.createBiquadFilter();
  air.type = "highshelf";
  air.frequency.value = 9000;
  air.gain.value = 2;

  const comp = off.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 12;
  comp.ratio.value = 3;
  comp.attack.value = 0.008;
  comp.release.value = 0.18;

  const out = off.createGain();
  out.gain.value = 1.1;

  src.connect(hp).connect(warmth).connect(presence).connect(air).connect(comp).connect(out);
  out.connect(off.destination);
  src.start();
  return off.startRendering();
}

/** ترميز WAV 16-bit / encode a 16-bit PCM WAV */
function encodeWav(buffer: AudioBuffer): Blob {
  const channels = buffer.numberOfChannels;
  const length = buffer.length * channels * 2;
  const out = new DataView(new ArrayBuffer(44 + length));
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) out.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  out.setUint32(4, 36 + length, true);
  write(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, channels, true);
  out.setUint32(24, buffer.sampleRate, true);
  out.setUint32(28, buffer.sampleRate * channels * 2, true);
  out.setUint16(32, channels * 2, true);
  out.setUint16(34, 16, true);
  write(36, "data");
  out.setUint32(40, length, true);

  let offset = 44;
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, data[c]![i]!));
      out.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out.buffer], { type: "audio/wav" });
}

/**
 * Offline multitrack mix: real separately captured voice/chorus tracks.
 * For each take, pan, gain and manual timing are applied independently.
 * Backing is monitored only; it is introduced once at final export.
 *
 * This does not auto-detect audio hardware latency, match phonemes,
 * synthesize singers. Non-destructive trim settings edit clip boundaries but do\n * not re-encode or alter the recorded source blob.
 */
export async function mixNasheedTakes(
  takes: VocalTake[],
  accompanimentUrl?: string,
  accompanimentGain = 0.38,
  backingOffsetMs = 0,
): Promise<Blob> {
  if (takes.length < 1 || takes.length > MAX_VOCAL_TAKES) {
    throw new RangeError("عدد المسارات الصوتية يجب أن يكون بين 1 و6");
  }
  if (!Number.isFinite(accompanimentGain) || accompanimentGain < 0 || accompanimentGain > 1) {
    throw new RangeError("Invalid accompaniment level");
  }
  for (const take of takes) validateVocalTake(take);

  // Decode sequentially: some mobile browsers limit concurrently open AudioContexts.
  const decoded: AudioBuffer[] = [];
  for (const take of takes) decoded.push(await decode(take.blob));
  const active = decoded.flatMap((audio, index) => {
    const take = takes[index]!;
    if (take.muted || take.gain === 0) return [];
    if (!take.segments) {
      const plan = planVocalClip(audio.duration, take);
      return plan ? [{ audio, plan, fadeInSeconds: Math.min(0.008, plan.playSeconds / 3), fadeOutSeconds: Math.min(0.008, plan.playSeconds / 3) }] : [];
    }
    return take.segments.flatMap((segment) => {
      if (segment.sourceStartMs + segment.durationMs > Math.round(audio.duration * 1000) + 1) {
        throw new RangeError("Segment exceeds decoded recording duration");
      }
      const startSeconds = segment.timelineStartMs / 1000 + Math.max(0, take.offsetMs / 1000);
      const negativeSkip = Math.max(0, -take.offsetMs / 1000);
      const playSeconds = segment.durationMs / 1000 - negativeSkip;
      if (playSeconds <= 0.02) return [];
      return [{ audio, plan: {
        startSeconds,
        skipSeconds: segment.sourceStartMs / 1000 + negativeSkip,
        playSeconds,
        endSeconds: startSeconds + playSeconds,
        gain: take.gain,
        pan: take.pan,
      }, fadeInSeconds: Math.min((segment.fadeInMs ?? 8) / 1000, playSeconds / 2),
         fadeOutSeconds: Math.min((segment.fadeOutMs ?? 8) / 1000, playSeconds / 2) }];
    });
  });
  if (!active.length) throw new Error("لا يوجد مسار صوتي مسموع لتصديره");

  const backingResponse = accompanimentUrl ? await fetch(accompanimentUrl) : null;
  if (backingResponse && !backingResponse.ok) {
    throw new Error("تعذّر تحميل المصاحبة");
  }
  const backing = backingResponse ? await decode(await backingResponse.blob()) : null;
  if (backing && backing.duration <= 0) throw new Error("المصاحبة فارغة");

  const outputSeconds = Math.max(...active.map(({ plan }) => plan.endSeconds));
  // Limit offline stereo allocation on tablets (210s * 44100 * 2 channels).
  if (!Number.isFinite(outputSeconds) || outputSeconds > 210) {
    throw new RangeError("مدة التصدير تتجاوز الحد الأقصى 210 ثانية");
  }
  const sampleRate = 44100;
  const frames = Math.max(1, Math.ceil(outputSeconds * sampleRate));
  const ctx = new OfflineAudioContext(2, frames, sampleRate);
  // Count actual audible takes rather than split clips; splitting a take must
  // not silently lower the entire mix volume.
  const audibleTakeCount = takes.filter((take) => !take.muted && take.gain > 0).length;
  const headroom = getMixHeadroom(audibleTakeCount, Boolean(backing && accompanimentGain > 0));

  for (const { audio, plan, fadeInSeconds, fadeOutSeconds } of active) {
    const src = ctx.createBufferSource();
    src.buffer = audio;
    const gain = ctx.createGain();
    const level = plan.gain * headroom;
    // 8ms edit-boundary fades avoid audible clicks on hard vocal trims.
    gain.gain.setValueAtTime(fadeInSeconds > 0 ? 0 : level, plan.startSeconds);
    if (fadeInSeconds > 0) gain.gain.linearRampToValueAtTime(level, plan.startSeconds + fadeInSeconds);
    gain.gain.setValueAtTime(level, plan.endSeconds - fadeOutSeconds);
    if (fadeOutSeconds > 0) gain.gain.linearRampToValueAtTime(0, plan.endSeconds);
    const pan = ctx.createStereoPanner();
    pan.pan.value = plan.pan;
    src.connect(gain).connect(pan).connect(ctx.destination);
    src.start(plan.startSeconds, plan.skipSeconds, plan.playSeconds);
  }

  if (backing && accompanimentGain > 0) {
    const { whenSeconds, skipSeconds } = calculateBackingAlignment(
      backingOffsetMs,
      backing.duration,
    );
    if (whenSeconds < outputSeconds) {
      const src = ctx.createBufferSource();
      src.buffer = backing;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = accompanimentGain * headroom;
      src.connect(gain).connect(ctx.destination);
      src.start(whenSeconds, skipSeconds);
      src.stop(outputSeconds);
    }
  }
  return encodeWav(await ctx.startRendering());
}

/** Backwards-compatible single-voice mixing entry point. */
export async function mixVocalAndAccompaniment(
  vocal: Blob,
  accompanimentUrl: string,
  vocalGain = 1,
  accompanimentGain = 0.38,
  backingOffsetMs = 0,
): Promise<Blob> {
  return mixNasheedTakes([
    {
      id: "lead",
      name: "صوت المنشد",
      role: "lead",
      blob: vocal,
      gain: vocalGain,
      pan: 0,
      offsetMs: 0,
      muted: false,
    },
  ], accompanimentUrl, accompanimentGain, backingOffsetMs);
}

/** السلسلة الكاملة: تطبيع ← ضغط ← معادل ← WAV */
export async function applyMastering(blob: Blob): Promise<Blob> {
  const decoded = await decode(blob);
  const processed = await compressAndEq(decoded);
  return encodeWav(normalizeAudio(processed));
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
