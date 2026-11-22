/** Peak-safe final mix stage. Apply only attenuation when a rendered mix exceeds
 * the ceiling, preserving quieter mixes and the balance between channels.
 * This is whole-file peak scaling, not a lookahead dynamics limiter.
 */
export function protectMixPeak(
  buffer: Pick<AudioBuffer, "numberOfChannels" | "length" | "getChannelData">,
  ceiling = 0.98,
): number {
  if (!Number.isFinite(ceiling) || ceiling <= 0 || ceiling > 1) {
    throw new RangeError("Invalid mix peak ceiling");
  }
  if (!Number.isInteger(buffer.numberOfChannels) || buffer.numberOfChannels < 1 ||
      !Number.isInteger(buffer.length) || buffer.length < 1) {
    throw new RangeError("Invalid rendered audio buffer");
  }
  let peak = 0;
  const channels: Float32Array[] = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    if (data.length !== buffer.length) throw new RangeError("Invalid audio channel length");
    channels.push(data);
    for (const value of data) {
      if (!Number.isFinite(value)) throw new RangeError("Nonfinite sample in rendered mix");
      peak = Math.max(peak, Math.abs(value));
    }
  }
  const gain = peak > ceiling ? ceiling / peak : 1;
  if (gain < 1) {
    for (const channel of channels) {
      for (let i = 0; i < channel.length; i++) channel[i] = channel[i]! * gain;
    }
  }
  return gain;
}
