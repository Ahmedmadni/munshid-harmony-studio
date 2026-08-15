/**
 * تحويل WAV إلى MP3 داخل المتصفح / in-browser WAV → MP3 with ffmpeg.wasm.
 * يُحمَّل المحرك عند الطلب فقط حتى لا يثقل التطبيق.
 */

const CORE = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";

let loading: Promise<{ exec: (a: string[]) => Promise<unknown>; writeFile: (n: string, d: Uint8Array) => Promise<unknown>; readFile: (n: string) => Promise<unknown> }> | null =
  null;

async function getFfmpeg() {
  if (!loading) {
    loading = (async () => {
      const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
        import("@ffmpeg/ffmpeg"),
        import("@ffmpeg/util"),
      ]);
      const ffmpeg = new FFmpeg();
      await ffmpeg.load({
        coreURL: await toBlobURL(`${CORE}/ffmpeg-core.js`, "text/javascript"),
        wasmURL: await toBlobURL(`${CORE}/ffmpeg-core.wasm`, "application/wasm"),
      });
      return ffmpeg as unknown as Awaited<NonNullable<typeof loading>>;
    })();
  }
  return loading;
}

export async function wavToMp3(wav: Blob, bitrate = "320k"): Promise<Blob> {
  const ffmpeg = await getFfmpeg();
  const bytes = new Uint8Array(await wav.arrayBuffer());
  await ffmpeg.writeFile("melody.wav", bytes);
  await ffmpeg.exec(["-i", "melody.wav", "-b:a", bitrate, "melody.mp3"]);
  const out = (await ffmpeg.readFile("melody.mp3")) as Uint8Array;
  return new Blob([out.slice().buffer as ArrayBuffer], { type: "audio/mpeg" });
}
