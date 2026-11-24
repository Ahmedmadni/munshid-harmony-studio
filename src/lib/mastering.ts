import { getVocalMasterSettings, type VocalMasterPreset } from "./vocal-master-presets.ts";
import { renderVocalEffects } from "./vocal-offline-fx.ts";
import { inspectPcmWav, readPcmWavWindow } from "./pcm16-wav-preview.ts";
import { getRenderableTakeIndices, clampMixPreviewSeconds, limitPlanToPreview, planPreviewFxWindow } from "./vocal-render-plan.ts";
import type { Effects } from "./munshid-store";
import { protectMixPeak } from "./mix-peak.ts";
import { encodeWav } from "./wav-encoder.ts";
import { calculateBackingAlignment } from "./audio-alignment.ts";
import { getMixHeadroom, planVocalClip, planVocalSegment, validateVocalTake, MAX_VOCAL_TAKES, type VocalTake, type VocalClipPlan } from "./vocal-takes.ts";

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
async function compressAndEq(buffer: AudioBuffer, preset: VocalMasterPreset): Promise<AudioBuffer> {
  const settings = getVocalMasterSettings(preset);
  const off = new OfflineAudioContext(
    buffer.numberOfChannels,
    buffer.length,
    buffer.sampleRate,
  );
  const src = off.createBufferSource();
  src.buffer = buffer;

  const hp = off.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = settings.highPassHz;

  const presence = off.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 3200; // إبراز وضوح الصوت البشري
  presence.Q.value = 0.9;
  presence.gain.value = settings.presenceDb;

  const warmth = off.createBiquadFilter();
  warmth.type = "peaking";
  warmth.frequency.value = 220;
  warmth.Q.value = 0.8;
  warmth.gain.value = settings.warmthDb;

  const air = off.createBiquadFilter();
  air.type = "highshelf";
  air.frequency.value = 9000;
  air.gain.value = settings.airDb;

  const comp = off.createDynamicsCompressor();
  comp.threshold.value = settings.compressorThresholdDb;
  comp.knee.value = 12;
  comp.ratio.value = settings.compressorRatio;
  comp.attack.value = 0.008;
  comp.release.value = 0.18;

  const out = off.createGain();
  out.gain.value = settings.outputGain;

  src.connect(hp).connect(warmth).connect(presence).connect(air).connect(comp).connect(out);
  out.connect(off.destination);
  src.start();
  return off.startRendering();
}

/**
 * Offline multitrack mix: real separately captured voice/chorus tracks.
 * For each take, pan, gain and manual timing are applied independently.
 * Backing is monitored only; it is introduced once at final export.
 *
 * This does not auto-detect audio hardware latency, match phonemes,
 * synthesize singers. Non-destructive trim settings edit clip boundaries but do\n * not re-encode or alter the recorded source blob.
 */
async function renderNasheedMix(
  takes: VocalTake[],
  accompanimentUrl?: string,
  accompanimentGain = 0.38,
  backingOffsetMs = 0,
  vocalEffects?: Effects,
  previewSeconds?: number,
): Promise<AudioBuffer> {
  if (takes.length < 1 || takes.length > MAX_VOCAL_TAKES) {
    throw new RangeError("عدد المسارات الصوتية يجب أن يكون بين 1 و6");
  }
  if (!Number.isFinite(accompanimentGain) || accompanimentGain < 0 || accompanimentGain > 1) {
    throw new RangeError("Invalid accompaniment level");
  }
  if (!Number.isFinite(backingOffsetMs) || Math.abs(backingOffsetMs) > 2000) {
    throw new RangeError("Backing offset must be within ±2000 ms");
  }
  for (const take of takes) validateVocalTake(take);
  const previewCutoff = clampMixPreviewSeconds(previewSeconds);
  const renderableIndices = getRenderableTakeIndices(takes, previewCutoff);
  if (!renderableIndices.length) throw new Error("لا يوجد مسار صوتي مسموع لتصديره");

  type ActiveClip = {
    audio: AudioBuffer;
    takeIndex: number;
    plan: VocalClipPlan;
    fadeInSeconds: number;
    fadeOutSeconds: number;
  };
  const active: ActiveClip[] = [];
  // Decode one source at a time. During a short preview only render the FX
  // windows that are actually audible, even when source clips start near 180s.
  for (const takeIndex of renderableIndices) {
    const take = takes[takeIndex]!;
    // PCM16 WAV previews can use direct sample windows rather than decoding
    // the complete input. MP3/M4A/WebM and full exports use browser decoding.
    const pcmInfo = previewCutoff === undefined ? null : await inspectPcmWav(take.blob);
    const raw = pcmInfo ? null : await decode(take.blob);
    const sourceDuration = pcmInfo ? pcmInfo.duration : raw!.duration;
    const enabled = take.offlineFxEnabled ?? !take.fxAppliedOnCapture;
    const tailored: Effects | undefined = vocalEffects && enabled
      ? {
        ...vocalEffects,
        reverb: take.reverbLevel ?? vocalEffects.reverb,
        compression: take.compressionLevel ?? vocalEffects.compression,
      }
      : undefined;
    // Full exports keep the original whole-track signal-processing behavior.
    const audio = tailored && previewCutoff === undefined
      ? await renderVocalEffects(raw!, tailored)
      : raw;
    const candidates: Omit<ActiveClip, "audio" | "takeIndex">[] = [];
    if (!take.segments) {
      const plan = planVocalClip(sourceDuration, take);
      if (plan) candidates.push({
        plan,
        fadeInSeconds: Math.min(0.008, plan.playSeconds / 3),
        fadeOutSeconds: Math.min(0.008, plan.playSeconds / 3),
      });
    } else {
      for (const segment of take.segments) {
        if (segment.sourceStartMs + segment.durationMs > Math.round(sourceDuration * 1000) + 1) {
          throw new RangeError("Segment exceeds decoded recording duration");
        }
        const plan = planVocalSegment(segment, take);
        if (!plan) continue;
        const playedStartMs = Math.round(plan.skipSeconds * 1000) - segment.sourceStartMs;
        const remainingFadeIn = Math.max(0, (segment.fadeInMs ?? 8) - playedStartMs);
        candidates.push({
          plan,
          fadeInSeconds: Math.min(remainingFadeIn / 1000, plan.playSeconds / 2),
          fadeOutSeconds: Math.min((segment.fadeOutMs ?? 8) / 1000, plan.playSeconds / 2),
        });
      }
    }
    for (const clip of candidates) {
      const plan = previewCutoff === undefined
        ? clip.plan : limitPlanToPreview(clip.plan, previewCutoff);
      if (!plan) continue;
      const fadeInSeconds = Math.min(clip.fadeInSeconds, plan.playSeconds / 3);
      const fadeOutSeconds = Math.min(clip.fadeOutSeconds, plan.playSeconds / 3);
      if (pcmInfo && previewCutoff !== undefined) {
        // The compressed fallback still decodes the source; supported PCM16
        // WAV only reads requested sample bytes directly from the Blob.
        const window = tailored ? planPreviewFxWindow(plan) : {
          startSeconds: plan.skipSeconds,
          durationSeconds: plan.playSeconds,
        };
        const sliced = await readPcmWavWindow(
          take.blob, pcmInfo, window.startSeconds, window.durationSeconds,
        );
        const processed = tailored ? await renderVocalEffects(sliced.audio, tailored) : sliced.audio;
        active.push({
          audio: processed,
          takeIndex,
          plan: { ...plan, skipSeconds: plan.skipSeconds - sliced.actualStartSeconds },
          fadeInSeconds,
          fadeOutSeconds,
        });
      } else if (tailored && previewCutoff !== undefined) {
        const window = planPreviewFxWindow(plan);
        const shortAudio = await renderVocalEffects(raw!, tailored, {
          startSeconds: window.startSeconds,
          durationSeconds: window.durationSeconds,
        });
        active.push({
          audio: shortAudio,
          takeIndex,
          plan: { ...plan, skipSeconds: window.skipSeconds },
          fadeInSeconds,
          fadeOutSeconds,
        });
      } else {
        active.push({ audio: audio!, takeIndex, plan, fadeInSeconds, fadeOutSeconds });
      }
    }
  }
  if (!active.length) throw new Error("لا يوجد صوت مسموع ضمن نطاق المعاينة");

  const backingResponse = accompanimentUrl && accompanimentGain > 0 ? await fetch(accompanimentUrl) : null;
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
  const audibleTakeCount = new Set(active.map(({ takeIndex }) => takeIndex)).size;
  const headroom = getMixHeadroom(audibleTakeCount, Boolean(backing && accompanimentGain > 0));

  for (const { audio, plan, fadeInSeconds, fadeOutSeconds } of active) {
    const src = ctx.createBufferSource();
    src.buffer = audio;
    const gain = ctx.createGain();
    const level = plan.gain * headroom;
    // Segment fades smooth edit boundaries and overlapping crossfades.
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
  const rendered = await ctx.startRendering();
  protectMixPeak(rendered);
  return rendered;
}

/**
 * Existing unmastered mix API retained for local-guide and per-track previews.
 * It produces the same 16-bit WAV output as before.
 */
export async function mixNasheedTakes(
  takes: VocalTake[],
  accompanimentUrl?: string,
  accompanimentGain = 0.38,
  backingOffsetMs = 0,
  vocalEffects?: Effects,
  previewSeconds?: number,
): Promise<Blob> {
  const mix = await renderNasheedMix(
    takes, accompanimentUrl, accompanimentGain, backingOffsetMs,
    vocalEffects, previewSeconds,
  );
  return encodeWav(mix);
}

/**
 * Master straight from the WebAudio PCM mix. Avoid a full-size temporary WAV
 * Blob plus a second AudioContext.decodeAudioData() on the same audio.
 *
 * Note: quantization now happens only once (after mastering), so the finished
 * samples may differ slightly from the older double-quantized pipeline.
 */
export async function mixAndMasterNasheedTakes(
  takes: VocalTake[],
  preset: VocalMasterPreset = "clear",
  accompanimentUrl?: string,
  accompanimentGain = 0.38,
  backingOffsetMs = 0,
  vocalEffects?: Effects,
): Promise<Blob> {
  const mix = await renderNasheedMix(
    takes, accompanimentUrl, accompanimentGain, backingOffsetMs, vocalEffects,
  );
  const processed = await compressAndEq(mix, preset);
  normalizeAudio(processed);
  protectMixPeak(processed);
  return encodeWav(processed);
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
export async function applyMastering(blob: Blob, preset: VocalMasterPreset = "clear"): Promise<Blob> {
  const decoded = await decode(blob);
  const processed = await compressAndEq(decoded, preset);
  normalizeAudio(processed);
  protectMixPeak(processed);
  return encodeWav(processed);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
