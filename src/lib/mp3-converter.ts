/** Isolated converter lifecycle; tests can supply an in-memory, non-audio fake. */
export type Mp3Engine = {
  exec: (args: string[]) => Promise<number>;
  writeFile: (name: string, data: Uint8Array) => Promise<unknown>;
  readFile: (name: string) => Promise<unknown>;
  deleteFile: (name: string) => Promise<unknown>;
};

export function createMp3Converter(load: () => Promise<Mp3Engine>) {
  let loading: Promise<Mp3Engine> | null = null;
  let pending = Promise.resolve();
  let sequence = 0;
  const engine = () => {
    if (!loading) {
      const attempt = Promise.resolve().then(load);
      loading = attempt;
      void attempt.catch(() => { if (loading === attempt) loading = null; });
    }
    return loading;
  };

  return (wav: Blob, bitrate = "320k"): Promise<Blob> => {
    const task = pending.then(async () => {
      const ffmpeg = await engine();
      const id = ++sequence;
      const input = `melody-${id}.wav`;
      const output = `melody-${id}.mp3`;
      try {
        await ffmpeg.writeFile(input, new Uint8Array(await wav.arrayBuffer()));
        const exitCode = await ffmpeg.exec(["-i", input, "-b:a", bitrate, output]);
        if (exitCode !== 0) throw new Error("MP3 conversion failed");
        const result = await ffmpeg.readFile(output);
        if (!(result instanceof Uint8Array) || result.byteLength === 0) {
          throw new Error("MP3 conversion returned no bytes");
        }
        return new Blob([result.slice().buffer as ArrayBuffer], { type: "audio/mpeg" });
      } finally {
        // Output paths are unique even if cleanup fails; never reuse another export.
        for (const name of [input, output]) {
          try { await ffmpeg.deleteFile(name); } catch { /* missing file or closed worker */ }
        }
      }
    });
    // A rejected conversion must not poison the queue or a failed initial load.
    pending = task.then(() => undefined, () => undefined);
    return task;
  };
}
