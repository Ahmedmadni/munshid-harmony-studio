/**
 * Little-endian 16-bit PCM WAV, emitted in bounded chunks.
 * AudioBuffer already stores full rendered PCM. Avoid allocating another
 * giant contiguous WAV ArrayBuffer on mobile: write bounded parts and
 * let Blob assemble the output. Total output bytes must still be retained.
 *
 * The bytes remain identical to the old monolithic encoder.
 */
export const WAV_ENCODE_CHUNK_FRAMES = 16384;

export function encodeWav(
  buffer: Pick<AudioBuffer, "numberOfChannels" | "length" | "sampleRate" | "getChannelData">,
): Blob {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const sampleRate = buffer.sampleRate;
  if (!Number.isInteger(channels) || channels < 1 || channels > 2 ||
      !Number.isInteger(frames) || frames < 1 ||
      !Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000) {
    throw new RangeError("Invalid PCM audio format");
  }
  const byteLength = frames * channels * 2;
  if (!Number.isSafeInteger(byteLength) || byteLength > 0xFFFFFFFF - 36) {
    throw new RangeError("WAV output exceeds RIFF size limits");
  }
  const samples = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  if (samples.some(channel => channel.length !== frames)) {
    throw new RangeError("Invalid PCM channel length");
  }

  const header = new ArrayBuffer(44);
  const out = new DataView(header);
  const write = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      out.setUint8(offset + i, value.charCodeAt(i));
    }
  };
  write(0, "RIFF");
  out.setUint32(4, 36 + byteLength, true);
  write(8, "WAVE");
  write(12, "fmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, channels, true);
  out.setUint32(24, sampleRate, true);
  out.setUint32(28, sampleRate * channels * 2, true);
  out.setUint16(32, channels * 2, true);
  out.setUint16(34, 16, true);
  write(36, "data");
  out.setUint32(40, byteLength, true);

  const parts: BlobPart[] = [header];
  for (let firstFrame = 0; firstFrame < frames; firstFrame += WAV_ENCODE_CHUNK_FRAMES) {
    const count = Math.min(WAV_ENCODE_CHUNK_FRAMES, frames - firstFrame);
    const chunk = new ArrayBuffer(count * channels * 2);
    const pcm = new DataView(chunk);
    let byteOffset = 0;
    for (let frame = firstFrame; frame < firstFrame + count; frame++) {
      for (let channel = 0; channel < channels; channel++) {
        const sample = samples[channel]![frame]!;
        const safe = Number.isFinite(sample) ? Math.max(-1, Math.min(1, sample)) : 0;
        pcm.setInt16(
          byteOffset,
          Math.round(safe < 0 ? safe * 32768 : safe * 32767),
          true,
        );
        byteOffset += 2;
      }
    }
    parts.push(chunk);
  }
  return new Blob(parts, { type: "audio/wav" });
}
