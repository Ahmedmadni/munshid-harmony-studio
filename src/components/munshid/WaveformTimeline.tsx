import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Scissors } from "lucide-react";
import { SegmentEditor } from "./SegmentEditor";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { clampClipEditMs, formatSeconds, waveformPeaks } from "@/lib/waveform-editor";
import { MAX_TIMELINE_OFFSET_MS, type VocalTake } from "@/lib/vocal-takes";

type Props = {
  take: VocalTake;
  disabled: boolean;
  onChange: (patch: Partial<VocalTake>) => void;
};

/** Simple bar waveform for audio overview and non-destructive clip boundaries. */
export function WaveformTimeline({ take, disabled, onChange }: Props) {
  const [peaks, setPeaks] = useState<number[]>([]);
  const [duration, setDuration] = useState(0);
  const dragRef = useRef<{ x: number; offset: number } | null>(null);

  useEffect(() => {
    let alive = true;
    setPeaks([]);
    setDuration(0);
    void (async () => {
      let context: AudioContext | null = null;
      try {
        context = new AudioContext();
        const buffer = await context.decodeAudioData(await take.blob.arrayBuffer());
        if (!alive) return;
        setDuration(buffer.duration);
        setPeaks(waveformPeaks(buffer.getChannelData(0), 120));
      } catch {
        // Keep the editable controls available even if a codec cannot be decoded.
      } finally {
        if (context) await context.close().catch(() => {});
      }
    })();
    return () => { alive = false; };
  }, [take.blob]);

  const milliseconds = Math.floor(duration * 1000);
  const start = Math.min(take.trimStartMs ?? 0, Math.max(0, milliseconds - 40));
  const end = Math.min(take.trimEndMs ?? 0, Math.max(0, milliseconds - start - 40));
  const totalSeconds = Math.max(20, Math.ceil((duration + 30) / 5) * 5);
  const visualLeft = ((take.offsetMs / 1000) / totalSeconds) * 100;
  const visualWidth = (duration / totalSeconds) * 100;
  const editStart = (value: number) => {
    if (!milliseconds || disabled) return;
    const next = clampClipEditMs(milliseconds, value, end);
    onChange(next);
  };
  const editEnd = (value: number) => {
    if (!milliseconds || disabled) return;
    const max = milliseconds - 40 - start;
    const next = clampClipEditMs(milliseconds, start, Math.min(max, value));
    onChange(next);
  };
  const shift = (value: number) => {
    const snapped = Math.round(value / 50) * 50;
    onChange({ offsetMs: Math.max(-MAX_TIMELINE_OFFSET_MS, Math.min(MAX_TIMELINE_OFFSET_MS, snapped)) });
  };

  return (
    <div className="space-y-3 rounded-lg border border-border bg-background/50 p-3" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <Scissors className="size-4 text-primary" /> محرر الموجة والقص
        </p>
        <span className="font-mono text-xs text-muted-foreground" dir="ltr">
          {formatSeconds(duration)} total · {formatSeconds(Math.max(0, duration - (start + end) / 1000))} kept
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {take.segments ? "هذه موجة التسجيل الأصلي. حرّك الأجزاء من محرر المقاطع أدناه؛ لن يؤثر سحب الموجة الأصلية على مواقعها." : "اسحب كتلة الموجة أفقيًا لتحريك بداية المسار، أو غيّر حدود القص أسفلها. الأجزاء المعتمة خارج القص لا تدخل في المزيج."}
      </p>
      <div
        role={take.segments ? "img" : "slider"}
        tabIndex={disabled || take.segments ? -1 : 0}
        aria-label={take.segments ? `معاينة موجة التسجيل الأصلي ${take.name}؛ استخدم محرر المقاطع لتحريك الأجزاء` : `موضع المسار ${take.name} على الخط الزمني`}
        aria-valuemin={take.segments ? undefined : -MAX_TIMELINE_OFFSET_MS}
        aria-valuemax={take.segments ? undefined : MAX_TIMELINE_OFFSET_MS}
        aria-valuenow={take.segments ? undefined : take.offsetMs}
        aria-valuetext={take.segments ? undefined : `${take.offsetMs} مللي ثانية`}
        onKeyDown={(event) => {
          if (disabled || take.segments) return;
          if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
            event.preventDefault();
            shift(take.offsetMs + (event.key === "ArrowRight" ? 250 : -250));
          }
        }}
        onPointerDown={(event) => {
          if (disabled || take.segments || !duration) return;
          dragRef.current = { x: event.clientX, offset: take.offsetMs };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!dragRef.current || disabled || take.segments) return;
          const deltaX = event.clientX - dragRef.current.x;
          const deltaSeconds = (deltaX / event.currentTarget.getBoundingClientRect().width) * totalSeconds;
          shift(dragRef.current.offset + deltaSeconds * 1000);
        }}
        onPointerUp={(event) => {
          dragRef.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => { dragRef.current = null; }}
        className="relative h-20 touch-pan-y overflow-hidden rounded-lg border border-border bg-secondary/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        style={{ direction: "ltr", cursor: disabled || take.segments ? "default" : "grab" }}
      >
        <div className="absolute inset-y-0 left-0 w-px bg-primary/70" aria-hidden="true" />
        {duration > 0 && (
          <div
            className="absolute top-2 h-16 rounded-md border border-primary/70 bg-primary/10"
            style={{
              left: `${visualLeft}%`,
              width: `${visualWidth}%`,
              minWidth: 4,
            }}
          >
            <svg viewBox="0 0 120 44" preserveAspectRatio="none" className="h-full w-full text-primary" aria-hidden="true">
              {peaks.map((amplitude, index) => {
                const active = index / 120 >= start / milliseconds && (index + 1) / 120 <= 1 - end / milliseconds;
                const h = Math.max(1.5, amplitude * 36);
                return (
                  <rect
                    key={index}
                    x={index}
                    y={(44 - h) / 2}
                    width="0.8"
                    height={h}
                    fill="currentColor"
                    opacity={active ? 0.85 : 0.17}
                  />
                );
              })}
            </svg>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between text-[11px] text-muted-foreground" dir="ltr">
        <span>00:00</span>
        <span>{formatSeconds(totalSeconds / 2)}</span>
        <span>{formatSeconds(totalSeconds)}</span>
      </div>
      {!take.segments && <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <div className="flex justify-between gap-1 text-xs">
            <span>قص من البداية</span>
            <span dir="ltr">{formatSeconds(start / 1000)}</span>
          </div>
          <Slider dir="ltr" disabled={disabled || !duration} min={0} max={Math.max(50, milliseconds - end - 40)} step={25} value={[start]} onValueChange={([v]) => editStart(v ?? 0)} aria-label={`قص بداية ${take.name}`} />
        </div>
        <div className="space-y-2">
          <div className="flex justify-between gap-1 text-xs">
            <span>قص من النهاية</span>
            <span dir="ltr">{formatSeconds(end / 1000)}</span>
          </div>
          <Slider dir="ltr" disabled={disabled || !duration} min={0} max={Math.max(50, milliseconds - start - 40)} step={25} value={[end]} onValueChange={([v]) => editEnd(v ?? 0)} aria-label={`قص نهاية ${take.name}`} />
        </div>
      </div>}
      {!take.segments && <div className="flex flex-wrap items-center gap-2">
        <ArrowLeftRight className="size-4 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">الموضع:</span>
        <span className="font-mono text-xs" dir="ltr">{take.offsetMs > 0 ? "+" : ""}{take.offsetMs} ms</span>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => shift(take.offsetMs - 250)}>−250ms</Button>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => shift(take.offsetMs + 250)}>+250ms</Button>
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onChange({ offsetMs: 0, trimStartMs: 0, trimEndMs: 0 })}>
          إعادة ضبط القص والتوقيت
        </Button>
      </div>}
      <SegmentEditor take={take} durationMs={milliseconds} disabled={disabled || !duration} onChange={onChange} />
    </div>
  );
}
