import { useState } from "react";
import { Ear, Mic2, Music2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getMaqamPreset, MAQAM_PRESETS } from "@/lib/maqam-presets";
import { useMunshid } from "@/lib/munshid-store";

/**
 * Entry into the nasheed workflow: composing or voice-only recording does not
 * depend on mock AI analysis. Audio analysis is explicitly marked unavailable
 * until a real, validated service is connected.
 */
export function SmartListener() {
  const [selectedMaqam, setSelectedMaqam] = useState("بياتي");
  const {
    bpm,
    setSourceName,
    setAnalysis,
    setGeneration,
    resetTuning,
    setDefDuringRecording,
    setStep,
    status,
  } = useMunshid();

  const preset = getMaqamPreset(selectedMaqam);
  const busy = status === "recording" || status === "preparing" || status === "generating" || status === "analyzing";

  const enterStudio = (voiceOnly: boolean) => {
    const manual = {
      maqam: preset.id,
      iqaa: "حر",
      confidence: 0,
      description: preset.description,
      origin: "manual" as const,
    };
    setAnalysis(manual);
    resetTuning(preset.id);
    setSourceName("اختيار المقام يدويًا");
    setGeneration(
      voiceOnly
        ? {
            audioUrl: "",
            midiFile: "",
            metadata: {
              bpm,
              instruments: [],
              duration: 0,
              maqam: preset.id,
              iqaa: "بدون إيقاع",
            },
          }
        : null,
    );
    if (voiceOnly) setDefDuringRecording(false);
    setStep(voiceOnly ? 2 : 1);
    toast.success(voiceOnly ? "استوديو التسجيل الصوتي جاهز" : "يمكنك الآن بناء لحن الإنشاد");
  };

  return (
    <Card className="border-border/80 bg-card">
      <CardHeader>
        <CardTitle className="font-display text-2xl">ابدأ مقطوعة إنشاد</CardTitle>
        <p className="text-sm text-muted-foreground">
          اختر مقامًا لقصيدتك ثم انتقل إلى التلحين أو سجل إنشادًا صوتيًا خالصًا.
          لا تحتاج إلى تسجيل مرجعي للبدء.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="ring-gold space-y-4 rounded-2xl bg-[image:var(--gradient-gold-soft)] p-4 sm:p-5">
          <label className="block font-display text-base" htmlFor="maqam-select">
            المقام الأساسي
          </label>
          <Select value={selectedMaqam} onValueChange={setSelectedMaqam}>
            <SelectTrigger id="maqam-select" dir="rtl" className="w-full">
              <SelectValue placeholder="اختر مقام الإنشاد" />
            </SelectTrigger>
            <SelectContent dir="rtl">
              {MAQAM_PRESETS.map((maqam) => (
                <SelectItem key={maqam.id} value={maqam.id}>{maqam.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">{preset.description}</p>
          <div className="flex flex-wrap gap-1.5" aria-label="درجات المقام الاسترشادية">
            {preset.guideNotes.map((note, i) => (
              <span key={i} className="rounded-md border border-primary/25 bg-background/70 px-2 py-1 text-xs text-primary/90">
                {note}
              </span>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            الدرجات استرشادية؛ الضبط الدقيق للمقام يتوقف على نظام التنغيم ومسار الجملة اللحنية.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button className="min-h-12" disabled={busy} onClick={() => enterStudio(false)}>
              <Music2 className="size-4" /> تأليف مقطوعة إنشاد
            </Button>
            <Button variant="secondary" className="min-h-12" disabled={busy} onClick={() => enterStudio(true)}>
              <Mic2 className="size-4" /> إنشاد صوتي فقط
            </Button>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-secondary/20 p-4">
          <div className="flex items-center gap-2 font-display">
            <Ear className="size-4" />
            تحليل مقام التسجيل تلقائيًا
            <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">غير متاح حاليًا</span>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            خدمة تحليل التسجيل الحالية لم تكن تحلل الصوت فعليًا وكانت تعيد مقامات عشوائية.
            لذلك أُوقفت حتى يتم توصيل محرك تحليل حقيقي والتحقق من دقته.
            يمكنك استخدام الاختيار اليدوي بالأعلى دون أي اعتماد على هذه الخدمة.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
