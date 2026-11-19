import { calculateBackingAlignment } from "./audio-alignment";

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
 * Combine a recorded voice with the accompaniment used during recording.
 * This uses the vocal recording's duration as the export length, and loops
 * the backing track exactly as the recording monitor does.
 *
 * Timing starts at t=0 on both tracks. Per-device monitoring latency is not
 * yet measured; a timeline offset control is a later enhancement.
 */
export async function mixVocalAndAccompaniment(
  vocal: Blob,
  accompanimentUrl: string,
  vocalGain = 1,
  accompanimentGain = 0.38,
  backingOffsetMs = 0,
): Promise<Blob> {
  const voice = await decode(vocal);
  const response = await fetch(accompanimentUrl);
  if (!response.ok) throw new Error("تعذّر تحميل المقطوعة المصاحبة");
  const accompaniment = await decode(await response.blob());
  if (voice.duration <= 0 || accompaniment.duration <= 0) {
    throw new Error("المسار الصوتي فارغ");
  }

  const sampleRate = 44100;
  const frames = Math.max(1, Math.ceil(voice.duration * sampleRate));
  const ctx = new OfflineAudioContext(2, frames, sampleRate);

  const voiceSource = ctx.createBufferSource();
  voiceSource.buffer = voice;
  const voiceVolume = ctx.createGain();
  voiceVolume.gain.value = Math.max(0, Math.min(1.5, vocalGain));
  voiceSource.connect(voiceVolume).connect(ctx.destination);

  const backingSource = ctx.createBufferSource();
  backingSource.buffer = accompaniment;
  backingSource.loop = true;
  const backingVolume = ctx.createGain();
  backingVolume.gain.value = Math.max(0, Math.min(1, accompanimentGain));
  backingSource.connect(backingVolume).connect(ctx.destination);

  const { whenSeconds, skipSeconds } = calculateBackingAlignment(
    backingOffsetMs,
    accompaniment.duration,
  );
  voiceSource.start(0);
  if (whenSeconds < voice.duration) {
    backingSource.start(whenSeconds, skipSeconds);
    backingSource.stop(voice.duration);
  }
  return encodeWav(await ctx.startRendering());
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
