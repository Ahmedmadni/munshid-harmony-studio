import { useEffect, useRef, useState } from "react";

/** عارض الموجات الصوتية عبر wavesurfer.js / waveform display (client-only) */
export function Waveform({
  url,
  height = 72,
  onReady,
}: {
  url: string;
  height?: number;
  onReady?: (play: () => void, pause: () => void) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let ws: { destroy: () => void } | null = null;
    let cancelled = false;

    void (async () => {
      const WaveSurfer = (await import("wavesurfer.js")).default;
      if (cancelled || !ref.current) return;
      const instance = WaveSurfer.create({
        container: ref.current,
        url,
        height,
        waveColor: "rgba(210,180,110,0.45)",
        progressColor: "rgba(230,190,100,0.95)",
        cursorColor: "rgba(120,220,180,0.9)",
        barWidth: 2,
        barGap: 2,
        barRadius: 2,
      });
      ws = instance;
      instance.on("play", () => setPlaying(true));
      instance.on("pause", () => setPlaying(false));
      instance.on("finish", () => setPlaying(false));
      onReady?.(
        () => void instance.play(),
        () => instance.pause(),
      );
    })();

    return () => {
      cancelled = true;
      ws?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, height]);

  return (
    <div className="rounded-lg border border-border bg-secondary/40 p-3">
      <div ref={ref} />
      <p className="mt-2 text-xs text-muted-foreground">
        {playing ? "قيد التشغيل…" : "اضغط على الموجة للتشغيل"}
      </p>
    </div>
  );
}
