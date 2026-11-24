/**
 * Bounded PCM16 WAV reader for short previews. Reads only RIFF metadata
 * and the requested sample window from a Blob, never the entire WAV body.
 * Unsupported WAV codecs or malformed headers return null so callers can
 * retain their existing browser-decoder fallback.
 */
export type Pcm16WavInfo = {
  sampleRate: number;
  channels: 1 | 2;
  frames: number;
  duration: number;
  dataOffset: number;
  blockAlign: number;
};

function tag(bytes: Uint8Array, offset: number, value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (bytes[offset + i] !== value.charCodeAt(i)) return false;
  }
  return true;
}

export async function inspectPcm16Wav(blob: Blob): Promise<Pcm16WavInfo | null> {
  if (blob.size < 44) return null;
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (!tag(header, 0, "RIFF") || !tag(header, 8, "WAVE")) return null;
  const riff = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const riffEnd = riff.getUint32(4, true) + 8;
  if (riffEnd > blob.size || riffEnd < 44) return null;

  let offset = 12;
  let format: { sampleRate: number; channels: 1 | 2; blockAlign: number } | null = null;
  let data: { offset: number; size: number } | null = null;
  // Avoid arbitrary chunk scans on corrupt or adversarial files.
  for (let chunks = 0; chunks < 64 && offset + 8 <= riffEnd; chunks++) {
    const bytes = new Uint8Array(await blob.slice(offset, offset + 8).arrayBuffer());
    if (bytes.length !== 8) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = view.getUint32(4, true);
    const next = offset + 8 + size + (size % 2);
    if (!Number.isSafeInteger(next) || next > riffEnd) return null;

    if (tag(bytes, 0, "fmt ")) {
      if (size < 16 || size > 4096 || format) return null;
      const body = new DataView(await blob.slice(offset + 8, offset + 24).arrayBuffer());
      const encoding = body.getUint16(0, true);
      const channels = body.getUint16(2, true);
      const sampleRate = body.getUint32(4, true);
      const byteRate = body.getUint32(8, true);
      const blockAlign = body.getUint16(12, true);
      const bitDepth = body.getUint16(14, true);
      if (encoding !== 1 || (channels !== 1 && channels !== 2) ||
          bitDepth !== 16 || sampleRate < 8000 || sampleRate > 192000 ||
          blockAlign !== channels * 2 || byteRate !== sampleRate * blockAlign) return null;
      format = { channels: channels as 1 | 2, sampleRate, blockAlign };
    } else if (tag(bytes, 0, "data")) {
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
  return {
    ...format,
    frames,
    duration,
    dataOffset: data.offset,
  };
}

export async function readPcm16WavWindow(
  blob: Blob,
  info: Pcm16WavInfo,
  startSeconds: number,
  durationSeconds: number,
): Promise<{ audio: AudioBuffer; actualStartSeconds: number }> {
  if (!Number.isFinite(startSeconds) || startSeconds < 0 ||
      !Number.isFinite(durationSeconds) || durationSeconds <= 0 ||
      startSeconds + durationSeconds > info.duration + 1 / info.sampleRate) {
    throw new RangeError("Invalid PCM16 WAV preview window");
  }
  const startFrame = Math.min(info.frames - 1, Math.floor(startSeconds * info.sampleRate));
  const endFrame = Math.min(info.frames, Math.ceil((startSeconds + durationSeconds) * info.sampleRate));
  const frames = endFrame - startFrame;
  if (frames < 1 || frames > 46 * 192000) throw new RangeError("Invalid WAV frame window");
  const offset = info.dataOffset + startFrame * info.blockAlign;
  const expectedBytes = frames * info.blockAlign;
  const bytes = await blob.slice(offset, offset + expectedBytes).arrayBuffer();
  if (bytes.byteLength !== expectedBytes) throw new RangeError("Truncated PCM16 WAV");
  const view = new DataView(bytes);
  const audio = new AudioBuffer({
    length: frames,
    numberOfChannels: info.channels,
    sampleRate: info.sampleRate,
  });
  const outputs = Array.from({ length: info.channels }, (_, i) => audio.getChannelData(i));
  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < info.channels; channel++) {
      outputs[channel]![frame] = view.getInt16(frame * info.blockAlign + channel * 2, true) / 32768;
    }
  }
  return { audio, actualStartSeconds: startFrame / info.sampleRate };
}
