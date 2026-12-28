/**
 * تحويل WAV إلى MP3 داخل المتصفح / in-browser WAV → MP3 with ffmpeg.wasm.
 * يُحمَّل المحرك عند الطلب فقط حتى لا يثقل التطبيق.
 */
import { createMp3Converter, type Mp3Engine } from "./mp3-converter";

const CORE = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";

export const wavToMp3 = createMp3Converter(async (): Promise<Mp3Engine> => {
  const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
    import("@ffmpeg/ffmpeg"),
    import("@ffmpeg/util"),
  ]);
  const ffmpeg = new FFmpeg();
  let coreURL: string | undefined;
  let wasmURL: string | undefined;
  try {
    coreURL = await toBlobURL(`${CORE}/ffmpeg-core.js`, "text/javascript");
    wasmURL = await toBlobURL(`${CORE}/ffmpeg-core.wasm`, "application/wasm");
    await ffmpeg.load({ coreURL, wasmURL });
    return ffmpeg;
  } catch (error) {
    ffmpeg.terminate();
    throw error;
  } finally {
    if (coreURL) URL.revokeObjectURL(coreURL);
    if (wasmURL) URL.revokeObjectURL(wasmURL);
  }
});
