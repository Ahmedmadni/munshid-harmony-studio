/**
 * Bounded RIFF/WAV reader for uncompressed studio audio.
 * Reads metadata and only the requested PCM sample window from a Blob.
 * Unsupported/malformed WAVs return null so the browser codec remains the
 * fallback. The old PCM16 entry points remain for existing callers.
 */
export type PcmWavFormat = "pcm16" | "pcm24" | "pcm32" | "float32";
export type PcmWavInfo = {
  sampleRate: number;
  channels: 1 | 2;
  frames: number;
  duration: number;
  dataOffset: number;
  blockAlign: number;
  format: PcmWavFormat;
};
export type Pcm16WavInfo = PcmWavInfo & { format: "pcm16" };

function tag(bytes: Uint8Array, offset: number, value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (bytes[offset + i] !== value.charCodeAt(i)) return false;
  }
  return true;
}

const EXTENSIBLE_GUID_TAIL = [
  0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113,
];

function readFormat(body: DataView, chunkSize: number): {
  sampleRate: number;
  channels: 1 | 2;
  blockAlign: number;
  format: PcmWavFormat;
} | null {
  let encoding = body.getUint16(0, true);
  const channels = body.getUint16(2, true);
  const sampleRate = body.getUint32(4, true);
  const byteRate = body.getUint32(8, true);
  const blockAlign = body.getUint16(12, true);
  const bitDepth = body.getUint16(14, true);

  // WAVE_FORMAT_EXTENSIBLE is common in 24-bit studio exports. Recognize
  // only canonical PCM/float GUIDs with fully valid container-width samples.
  if (encoding === 0xfffe) {
    if (chunkSize < 40 || body.byteLength < 40 ||
        body.getUint16(16, true) < 22 ||
        body.getUint16(18, true) !== bitDepth) return null;
    const extension = new Uint8Array(body.buffer, body.byteOffset + 28, 12);
    if (!EXTENSIBLE_GUID_TAIL.every((value, index) => extension[index] === value)) return null;
    encoding = body.getUint32(24, true);
  }

  if (channels !== 1 && channels !== 2 ||
      sampleRate < 8000 || sampleRate > 192000) return null;
  const supported: Record<string, PcmWavFormat> = {
    "1:16": "pcm16",
    "1:24": "pcm24",
    "1:32": "pcm32",
    "3:32": "float32",
  };
  const format = supported[`${encoding}:${bitDepth}`];
  const bytesPerSample = bitDepth / 8;
  if (!format || blockAlign !== channels * bytesPerSample ||
      byteRate !== sampleRate * blockAlign) return null;
  return { sampleRate, channels, blockAlign, format };
}

export async function inspectPcmWav(blob: Blob): Promise<PcmWavInfo | null> {
  if (blob.size < 44) return null;
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (header.byteLength !== 12 ||
      !tag(header, 0, "RIFF") || !tag(header, 8, "WAVE")) return null;
  const riff = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const riffEnd = riff.getUint32(4, true) + 8;
  if (riffEnd > blob.size || riffEnd < 44) return null;

  let offset = 12;
  let format: ReturnType<typeof readFormat> = null;
  let data: { offset: number; size: number } | null = null;
  // A bounded chunk scan prevents corrupt RIFF headers from doing unlimited
  // Blob reads. Each read remains at most 40 bytes, even for large chunks.
  for (let chunks = 0; chunks < 64 && offset + 8 <= riffEnd; chunks++) {
    const bytes = new Uint8Array(await blob.slice(offset, offset + 8).arrayBuffer());
    if (bytes.length !== 8) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = view.getUint32(4, true);
    const next = offset + 8 + size + (size % 2);
    if (!Number.isSafeInteger(next) || next > riffEnd) return null;

    if (tag(bytes, 0, "fmt ")) {
      if (size < 16 || size > 4096 || format) return null;
      const part = await blob.slice(offset + 8, offset + 8 + Math.min(size, 40)).arrayBuffer();
      if (part.byteLength < 16) return null;
      format = readFormat(new DataView(part), size);
      if (!format) return null;
    } else if (tag(bytes, 0, "data")) {
      if (data) return null;
      data = { offset: offset + 8, size };
    }
    if (format && data) break;
    offset = next;
  }

  if (!format || !data || data.size === 0 ||
      data.size % format.blockAlign !== 0) return null;
  const frames = data.size / format.blockAlign;
  const duration = frames / format.sampleRate;
  if (!Number.isSafeInteger(frames) || duration <= 0 || duration > 180) return null;
  return { ...format, frames, duration, dataOffset: data.offset };
}

/** Original PCM16-only inspection remains strict for compatibility. */
export async function inspectPcm16Wav(blob: Blob): Promise<Pcm16WavInfo | null> {
  const info = await inspectPcmWav(blob);
  return info?.format === "pcm16" ? info as Pcm16WavInfo : null;
}

function decodeSample(view: DataView, index: number, format: PcmWavFormat): number {
  if (format === "pcm16") return view.getInt16(index, true) / 32768;
  if (format === "pcm24") {
    const raw = view.getUint8(index) |
      (view.getUint8(index + 1) << 8) |
      (view.getUint8(index + 2) << 16);
    return (raw & 0x800000 ? raw - 0x1000000 : raw) / 8388608;
  }
  if (format === "pcm32") return view.getInt32(index, true) / 2147483648;
  const value = view.getFloat32(index, true);
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}

export async function readPcmWavWindow(
  blob: Blob,
  info: PcmWavInfo,
  startSeconds: number,
  durationSeconds: number,
): Promise<{ audio: AudioBuffer; actualStartSeconds: number }> {
  if (!Number.isFinite(startSeconds) || startSeconds < 0 ||
      !Number.isFinite(durationSeconds) || durationSeconds <= 0 ||
      startSeconds + durationSeconds > info.duration + 1 / info.sampleRate) {
    throw new RangeError("Invalid PCM WAV preview window");
  }
  const startFrame = Math.min(info.frames - 1, Math.floor(startSeconds * info.sampleRate));
  const endFrame = Math.min(info.frames, Math.ceil((startSeconds + durationSeconds) * info.sampleRate));
  const frames = endFrame - startFrame;
  if (frames < 1 || frames > 46 * 192000) throw new RangeError("Invalid WAV frame window");
  const offset = info.dataOffset + startFrame * info.blockAlign;
  const expectedBytes = frames * info.blockAlign;
  const bytes = await blob.slice(offset, offset + expectedBytes).arrayBuffer();
  if (bytes.byteLength !== expectedBytes) throw new RangeError("Truncated PCM WAV");
  const view = new DataView(bytes);
  const audio = new AudioBuffer({
    length: frames,
    numberOfChannels: info.channels,
    sampleRate: info.sampleRate,
  });
  const outputs = Array.from({ length: info.channels }, (_, i) => audio.getChannelData(i));
  const sampleBytes = info.blockAlign / info.channels;
  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < info.channels; channel++) {
      const index = frame * info.blockAlign + channel * sampleBytes;
      outputs[channel]![frame] = decodeSample(view, index, info.format);
    }
  }
  return { audio, actualStartSeconds: startFrame / info.sampleRate };
}

/** Original PCM16 reader retains the public name. */
export function readPcm16WavWindow(
  blob: Blob,
  info: Pcm16WavInfo,
  startSeconds: number,
  durationSeconds: number,
): Promise<{ audio: AudioBuffer; actualStartSeconds: number }> {
  return readPcmWavWindow(blob, info, startSeconds, durationSeconds);
}
