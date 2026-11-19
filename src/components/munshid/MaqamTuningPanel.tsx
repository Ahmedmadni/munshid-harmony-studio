import { useMemo } from "react";
import { Music2, RotateCcw, SlidersHorizontal, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  TONIC_OPTIONS,
  getDefaultTonicMidi,
  getMaqamFrequencies,
  type TuningSettings,
} from "@/lib/maqam-tuning";
import { getMaqamPreset, MAQAM_PRESETS } from "@/lib/maqam-presets";
import { getMelodyEngine } from "@/lib/melody-live";
import { useMunshid } from "@/lib/munshid-store";

type Props = { maqam: string };

/**
 * Practical tuning controls, not an assertion that all seven modes conform to
 * a single historical tuning. Playback and the local generator use the same
 * frequency math.
 */
export function MaqamTuningPanel({ maqam }: Props) {
  const { tuning, setTuning, resetTuning, transitionMaqam, setTransitionMaqam } = useMunshid();
  const preset = getMaqamPreset(maqam);
  const frequencies = useMemo(
    () => getMaqamFrequencies(maqam, tuning),
    [maqam, tuning],
  );
  const tonic = tuning.tonicMidi;
  const originalTonic = getDefaultTonicMidi(maqam);

  const setDegree = (degree: number, cents: number) => {
    const updated: TuningSettings = {
      ...tuning,
      degreeAdjustmentsCents: tuning.degreeAdjustmentsCents.map((value, i) => i === degree ? cents : value),
    };
    setTuning(updated);
  };

  const listenDegree = (index: number) => {
    try {
      getMelodyEngine().playNote(frequencies[index]!, "nay", 0.65);
    } catch {
      toast.error("تعذّر تشغيل الدرجة النغمية");
    }
  };

  const listenScale = () => {
    try {
      const engine = getMelodyEngine();
      frequencies.forEach((freq, index) => engine.playNote(freq, "nay", 0.4, index * 0.46));
      engine.playNote(frequencies[0]! * 2, "nay", 0.7, frequencies.length * 0.46);
    } catch {
      toast.error("تعذّر معاينة السلم");
    }
  };

  return (
    <section className="space-y-5 rounded-xl border border-accent/30 bg-accent/5 p-4 sm:p-5" dir="rtl" aria-label="الضبط النغمي للمقام">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-base sm:text-lg">
          <SlidersHorizontal className="size-5 text-accent" />
          ضبط المقام والقرار
        </h3>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={listenScale}>
            <Volume2 className="size-4" /> استماع للسلم
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => resetTuning(maqam)}>
            <RotateCcw className="size-4" /> افتراضي
          </Button>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        هذه درجات تدريبية تقريبية وليست ضبطًا تاريخيًا معتمدًا. يمكنك تغيير طبقة القرار
        ومقدار الانحراف بالسنت لكل درجة، وتُطبق القيم نفسها على اللحن المحلي الناتج.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
        <div>
          <label htmlFor="nasheed-tonic" className="mb-2 block text-sm font-medium">قرار المقام (Tonic)</label>
          <Select value={String(tonic)} onValueChange={(value) => setTuning({ ...tuning, tonicMidi: Number(value) })}>
            <SelectTrigger id="nasheed-tonic" dir="rtl" className="w-full min-h-11"><SelectValue /></SelectTrigger>
            <SelectContent dir="rtl">
              {TONIC_OPTIONS.map((option) => (
                <SelectItem key={option.midi} value={String(option.midi)}>
                  {option.label}{option.midi === originalTonic ? " — افتراضي" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground">
          <Music2 className="mb-1 inline size-4 text-accent" /> القرار الحالي:
          <span dir="ltr" className="mx-1 font-mono text-foreground">{frequencies[0]?.toFixed(2)} Hz</span>
          تستطيع معاينته من زر الدرجة الأولى.
        </p>
      </div>

      <div>
        <p className="mb-3 text-sm font-medium">ضبط كل درجة بالسنت (−50 إلى +50)</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {frequencies.map((frequency, index) => {
            const adjustment = tuning.degreeAdjustmentsCents[index] ?? 0;
            return (
              <div key={index} className="min-w-0 rounded-lg border border-border bg-card p-3">
                <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="font-medium">درجة {index + 1}</span>
                    <span className="ms-2 text-xs text-muted-foreground">
                      {preset.guideNotes[index]}{tonic !== originalTonic ? " (مرجع)" : ""}
                    </span>
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`استماع للدرجة ${index + 1}`}
                    title="استماع للدرجة"
                    onClick={() => listenDegree(index)}
                  >
                    <Volume2 className="size-4" />
                  </Button>
                </div>
                <div className="mb-2 flex items-center justify-between text-xs tabular-nums">
                  <span dir="ltr" className="text-muted-foreground">{frequency.toFixed(1)} Hz</span>
                  <span dir="ltr" className="text-primary">{adjustment > 0 ? "+" : ""}{adjustment} cents</span>
                </div>
                <Slider
                  dir="ltr"
                  min={-50}
                  max={50}
                  step={5}
                  disabled={index === 0}
                  value={[adjustment]}
                  onValueChange={([value]) => setDegree(index, value ?? 0)}
                  aria-label={`ضبط الدرجة ${index + 1} بالسنت`}
                />
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          الدرجة الأولى مثبتة عند القرار، ويمكن تعديل الدرجات 2–7. اختلاف الضبط بين مدارس الأداء أمر متوقع.
        </p>
      </div>

      <div className="space-y-2 rounded-lg border border-border bg-card p-3">
        <label className="block text-sm font-medium" htmlFor="maqam-transition">تغيير مقامي تجريبي في النصف الثاني</label>
        <Select
          value={transitionMaqam ?? "none"}
          onValueChange={(value) => setTransitionMaqam(value === "none" ? null : value)}
        >
          <SelectTrigger id="maqam-transition" dir="rtl" className="min-h-11 w-full"><SelectValue /></SelectTrigger>
          <SelectContent dir="rtl">
            <SelectItem value="none">بدون تغيير — المقام الأصلي بالكامل</SelectItem>
            {MAQAM_PRESETS.filter((option) => option.id !== maqam).map((option) => (
              <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          هذا تبديل تجريبي لدرجات السلم مع الاحتفاظ بنفس القرار، وليس انتقالًا
          مقاميًا موثقًا أو تنفيذًا لقواعد السير والأجناس.
        </p>
      </div>
    </section>
  );
}
