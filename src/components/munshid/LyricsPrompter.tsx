import { useMemo } from "react";
import { Mic2, ScrollText } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import {
  SECTION_TYPES,
  buildSectionCues,
  formatCueTime,
  getActiveCue,
  type SectionCue,
} from "@/lib/nasheed-project";
import { useMunshid } from "@/lib/munshid-store";

type Props = {
  seconds: number;
  recording: boolean;
  onSeek: (seconds: number) => void;
};

function cueSummary(cue: SectionCue | null): string {
  if (!cue) return "انتهى المخطط — يمكنك متابعة التسجيل أو إيقافه";
  const label = cue.label.trim() ||
    SECTION_TYPES.find((item) => item.id === cue.type)!.label;
  return label;
}

export function LyricsPrompter({ seconds, recording, onSeek }: Props) {
  const { nasheedProject, bpm } = useMunshid();
  const cues = useMemo(
    () => buildSectionCues(nasheedProject, bpm),
    [nasheedProject, bpm],
  );
  const total = cues.length ? cues[cues.length - 1]!.endSeconds : 0;
  const active = getActiveCue(cues, seconds);
  const currentIndex = active ? cues.findIndex((cue) => cue.id === active.id) : -1;
  const upcoming = currentIndex >= 0 ? (cues[currentIndex + 1] ?? null) : null;
  const progress = total <= 0 ? 0 : Math.max(0, Math.min(100, (seconds / total) * 100));

  return (
    <section className="space-y-4 rounded-xl border border-primary/25 bg-primary/5 p-4 sm:p-5" dir="rtl" aria-label="ملقن كلمات الإنشاد">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-base sm:text-lg">
          <ScrollText className="size-5 text-primary" />
          ملقّن كلمات الأنشودة
        </h3>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {recording && <Mic2 className="size-4 animate-pulse text-destructive" />}
          {recording ? "توقيت التسجيل" : "معاينة التوقيت"}
          <span dir="ltr">{formatCueTime(seconds)} / {formatCueTime(total)}</span>
        </span>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-150"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div aria-live="off" className="space-y-3 rounded-lg border border-border bg-card px-4 py-5 text-center">
        <p className="text-xs font-medium text-primary">{cueSummary(active)}</p>
        <p className="min-h-16 whitespace-pre-line break-words font-display text-xl leading-loose sm:text-2xl">
          {active?.lyrics.trim() || (active ? "وقفة أو مقطع دون كلمات" : (cues.length ? "خارج الترتيب الزمني" : "أضف كلمات من قسم إعداد القصيدة"))}
        </p>
        {upcoming && (
          <p className="border-t border-border pt-3 text-xs text-muted-foreground">
            التالي: {cueSummary(upcoming)} — {upcoming.lyrics.trim().split(/\r?\n/)[0] || "بدون كلمات"}
          </p>
        )}
      </div>

      {!recording && total > 0 && (
        <div className="space-y-2">
          <Slider
            dir="ltr"
            min={0}
            max={Math.ceil(total * 10)}
            step={1}
            value={[Math.min(Math.round(seconds * 10), Math.ceil(total * 10))]}
            onValueChange={([value]) => onSeek((value ?? 0) / 10)}
            aria-label="معاينة موضع كلمات الإنشاد"
          />
          <div className="flex flex-wrap gap-2">
            {cues.map((cue) => (
              <button
                type="button"
                key={cue.id}
                onClick={() => onSeek(cue.startSeconds)}
                className={`rounded-md border px-2 py-1 text-xs transition-colors ${cue.id === active?.id ? "border-primary/60 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:bg-secondary"}`}
              >
                {cue.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        مؤقت تدريب محسوب من الموازير والسرعة، وليس تعرّفًا تلقائيًا على الكلمات أو محاذاة دقيقة للصوت.
      </p>
    </section>
  );
}
