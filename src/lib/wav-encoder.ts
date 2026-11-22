/** Encode a rendered WebAudio buffer to little-endian PCM WAV.
 * This module has no browser AudioContext dependency and is regression-tested
 * against exact RIFF headers and sample values.
 */
export function encodeWav(buffer: Pick<AudioBuffer, "numberOfChannels" | "length" | "sampleRate" | "getChannelData">): Blob {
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
  const out = new DataView(new ArrayBuffer(44 + byteLength));
  const write = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) out.setUint8(offset + i, value.charCodeAt(i));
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
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  if (data.some(channel => channel.length !== frames)) throw new RangeError("Invalid PCM channel length");
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const sample = data[c]![i]!;
      const safe = Number.isFinite(sample) ? Math.max(-1, Math.min(1, sample)) : 0;
      out.setInt16(offset, Math.round(safe < 0 ? safe * 32768 : safe * 32767), true);
      offset += 2;
    }
  }
  return new Blob([out.buffer], { type: "audio/wav" });
}
