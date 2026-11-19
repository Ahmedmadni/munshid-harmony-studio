import { useState } from "react";
import { Loader2, RefreshCw, Sparkles, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Waveform } from "./Waveform";
import { INSTRUMENTS, useMunshid } from "@/lib/munshid-store";
import { synthesizeInstrumental } from "@/lib/instrumental";
import { PERC_TYPES, RHYTHMS, type PercType } from "@/lib/def-engine";
import { getDefEngine } from "@/lib/def-live";
import { cn } from "@/lib/utils";
import { ManualComposer } from "@/components/ManualComposer";
import { HumanizeChart } from "./HumanizeChart";
import { MaqamTuningPanel } from "./MaqamTuningPanel";

/**
 * المولّد الشرعي: توليد ذكي + تحكم يدوي كامل ببناء المقطوعة.
 * Sacred generator: AI generation plus a full manual builder.
 */
export function SacredGenerator() {
  const {
    analysis,
    bpm,
    setBpm,
    instruments,
    toggleInstrument,
    duration,
    setDuration,
    generation,
    setGeneration,
    setStatus,
    setStep,
    status,
    seed,
    setSeed,
    rhythm,
    setRhythm,
    pitch,
    setPitch,
    tuning,
    transitionMaqam,
    percussion,
    setPercussion,
    humanize,
    setHumanize,
  } = useMunshid();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<"manual" | "local">("manual");

  const render = (nextSeed: number) => {
    if (!analysis) return null;
    return synthesizeInstrumental({
      maqam: analysis.maqam,
      bpm,
      instruments,
      duration,
      seed: nextSeed,
      rhythm,
      pitch,
      percussion,
      tonicMidi: tuning.tonicMidi,
      degreeAdjustmentsCents: tuning.degreeAdjustmentsCents,
      ...(transitionMaqam ? { transitionMaqam } : {}),
    });
  };

  const generate = async (nextSeed = Date.now() % 100000) => {
    if (!analysis) return;
    if (instruments.length === 0) {
      toast.error("اختر آلة واحدة على الأقل");
      return;
    }
    setStatus("generating");
    setSeed(nextSeed);
    try {
      // Deterministic local synthesis; the former API endpoint returned a demo URL.
      const url = render(nextSeed)!;
      setPreviewUrl(url);
      setGeneration({
        audioUrl: url,
        midiFile: "",
        metadata: { bpm, instruments, duration, maqam: analysis.maqam, iqaa: analysis.iqaa },
      });
      toast.success("تم توليد المقطوعة");
    } catch {
      toast.error("تعذّر توليد المقطوعة");
    } finally {
      setStatus("idle");
    }
  };

  /** بناء يدوي بدون أي نداء للذكاء الاصطناعي / fully local manual build */
  const buildManual = () => {
    if (!analysis) return;
    if (instruments.length === 0) {
      toast.error("اختر آلة واحدة على الأقل");
      return;
    }
    const nextSeed = Date.now() % 100000;
    setSeed(nextSeed);
    const url = render(nextSeed)!;
    setPreviewUrl(url);
    setGeneration({
      audioUrl: url,
      midiFile: "",
      metadata: { bpm, instruments, duration, maqam: analysis.maqam, iqaa: analysis.iqaa },
    });
    toast.success("تم بناء المقطوعة يدوياً");
  };

  const previewPerc = (type: PercType) => {
    try {
      getDefEngine().playDef(type, 0.9);
    } catch {
      toast.error("تعذّر تشغيل الصوت");
    }
  };

  const previewRhythm = () => {
    try {
      const engine = getDefEngine();
      engine.setHumanize(humanize / 100);
      engine.startRhythm(rhythm, bpm, 0.85);
      setTimeout(() => engine.stopRhythm(), 6000);
      toast.success("معاينة الإيقاع (٦ ثوانٍ)");
    } catch {
      toast.error("تعذّر تشغيل الإيقاع");
    }
  };

  const changeHumanize = (v: number) => {
    setHumanize(v);
    try {
      getDefEngine().setHumanize(v / 100);
    } catch {
      /* المحرك غير جاهز بعد */
    }
  };

  if (!analysis) return null;
  const busy = status === "generating";
  const url = previewUrl ?? generation?.audioUrl ?? null;

  return (
    <Card className="border-border/80 bg-card">
      <CardHeader>
        <CardTitle className="font-display text-2xl">المولّد الشرعي</CardTitle>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Badge className="bg-primary/15 text-primary">مقام {analysis.maqam}</Badge>
          <Badge className="bg-accent/15 text-accent">إيقاع {analysis.iqaa}</Badge>
          {analysis.origin !== "manual" && (
            <Badge variant="secondary">دقة {Math.round(analysis.confidence * 100)}٪</Badge>
          )}
          {analysis.origin === "manual" && <Badge variant="secondary">مقام مختار يدويًا</Badge>}
          <Badge variant="outline">بذرة {seed}</Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-8">
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-secondary/30 p-1">
          <button
            type="button"
            onClick={() => setMode("manual")}
            className={cn(
              "min-h-11 rounded-lg font-display text-base transition-colors",
              mode === "manual" ? "bg-primary/20 text-primary" : "text-muted-foreground",
            )}
          >
            🖐️ تحكم يدوي
          </button>
          <button
            type="button"
            onClick={() => setMode("local")}
            className={cn(
              "min-h-11 rounded-lg font-display text-base transition-colors",
              mode === "local" ? "bg-accent/20 text-accent" : "text-muted-foreground",
            )}
          >
            🎵 توليد محلي
          </button>
        </div>

        {mode === "manual" && <ManualComposer />}

        {mode === "local" && (
          <MaqamTuningPanel maqam={analysis.maqam} />
        )}

        {mode === "local" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* التوليد الذكي / AI generation */}
          <div className="space-y-5 rounded-xl border border-accent/25 bg-accent/5 p-5">

            <h3 className="flex items-center gap-2 font-display text-lg text-accent">
              <Sparkles className="size-4" /> توليد لحن محلي مضبوط بالمقام
            </h3>

            <div>
              <div className="mb-3 flex items-center justify-between text-sm">
                <span>مدة المقطوعة</span>
                <span className="font-display text-primary">{duration} ث</span>
              </div>
              <Slider
                dir="rtl"
                min={10}
                max={120}
                step={5}
                value={[duration]}
                onValueChange={([v]) => setDuration(v ?? duration)}
              />
            </div>

            <div>
              <p className="mb-3 text-sm">الآلات اللحنية</p>
              <div className="grid grid-cols-2 gap-2">
                {INSTRUMENTS.map((inst) => (
                  <button
                    key={inst.id}
                    type="button"
                    onClick={() => toggleInstrument(inst.id)}
                    className={cn(
                      "rounded-xl border px-3 py-3 font-display text-base transition-colors",
                      instruments.includes(inst.id)
                        ? "border-primary/60 bg-primary/15 text-primary"
                        : "border-border bg-secondary/40 text-muted-foreground hover:bg-secondary",
                    )}
                  >
                    {inst.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/30 px-3 py-2 text-sm">
              <span>طبقة الدف داخل المقطوعة</span>
              <Switch checked={percussion} onCheckedChange={setPercussion} />
            </div>

            <div className="flex flex-col gap-2">
              <Button className="w-full" disabled={busy} onClick={() => void generate()}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                توليد مقطوعة محلية
              </Button>
              <Button
                variant="secondary"
                className="w-full"
                disabled={busy}
                onClick={() => void generate(Date.now() % 100000)}
              >
                <RefreshCw className="size-4" />
                توليد لحن جديد (تنويع)
              </Button>
            </div>
          </div>

          {/* التحكم اليدوي / manual control */}
          <div className="space-y-5 rounded-xl border border-primary/25 bg-primary/5 p-5">
            <h3 className="flex items-center gap-2 font-display text-lg text-primary">
              <Wrench className="size-4" /> التحكم اليدوي
            </h3>

            <div>
              <p className="mb-3 text-sm">معاينة آلات الإيقاع</p>
              <div className="grid grid-cols-4 gap-2">
                {PERC_TYPES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => previewPerc(p.id)}
                    className="rounded-lg border border-border bg-secondary/40 px-2 py-3 text-center transition-colors hover:border-primary/50 hover:bg-primary/15"
                  >
                    <span className="block text-xl">{p.emoji}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between text-sm">
                <span>السرعة (BPM)</span>
                <span className="font-display text-primary">{bpm}</span>
              </div>
              <Slider
                dir="rtl"
                min={40}
                max={200}
                step={1}
                value={[bpm]}
                onValueChange={([v]) => setBpm(v ?? bpm)}
              />
            </div>

            <div>
              <p className="mb-2 text-sm">النمط الإيقاعي</p>
              <Select value={rhythm} onValueChange={setRhythm}>
                <SelectTrigger dir="rtl" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent dir="rtl">
                  {RHYTHMS.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" onClick={previewRhythm}>
                  🪘 معاينة الإيقاع
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => getDefEngine().playRoll(bpm, 1.2)}
                >
                  🌀 رول دف
                </Button>
                <Button variant="ghost" size="sm" onClick={() => getDefEngine().playFlam()}>
                  💥 فلام
                </Button>
              </div>

            </div>

            <div>
              <div className="mb-3 flex items-center justify-between text-sm">
                <span>نقل الطبقة الإضافي (نصف درجة)</span>
                <span className="font-display text-primary">
                  {pitch > 0 ? `+${pitch}` : pitch}
                </span>
              </div>
              <Slider
                dir="rtl"
                min={-12}
                max={12}
                step={1}
                value={[pitch]}
                onValueChange={([v]) => setPitch(v ?? pitch)}
              />
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between text-sm">
                <span>العشوائية المحسوبة (Humanization)</span>
                <span className="font-display text-primary">{humanize}٪</span>
              </div>
              <Slider
                dir="rtl"
                min={0}
                max={100}
                step={5}
                value={[humanize]}
                onValueChange={([v]) => changeHumanize(v ?? humanize)}
              />
            </div>

            <HumanizeChart active={mode === "local"} />

            <Button className="w-full" onClick={buildManual}>
              🎵 بناء المقطوعة
            </Button>
          </div>
        </div>
        )}


        {url && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">معاينة المقطوعة</p>
            <Waveform url={url} />
            <Button variant="secondary" className="w-full" onClick={() => setStep(2)}>
              الانتقال إلى استوديو التسجيل
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
