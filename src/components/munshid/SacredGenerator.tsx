import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Waveform } from "./Waveform";
import { INSTRUMENTS, useMunshid } from "@/lib/munshid-store";
import { synthesizeInstrumental } from "@/lib/instrumental";
import { cn } from "@/lib/utils";

/**
 * المولّد الشرعي: يعرض تحليل المقام ويولّد مقطوعة حسب الإعدادات.
 * Sacred generator: shows the analysis and requests an instrumental.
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
  } = useMunshid();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const generate = async () => {
    if (!analysis) return;
    if (instruments.length === 0) {
      toast.error("اختر آلة واحدة على الأقل");
      return;
    }
    setStatus("generating");
    try {
      const res = await fetch("/api/claude-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maqam: analysis.maqam,
          iqaa: analysis.iqaa,
          bpm,
          instruments,
          duration,
        }),
      });
      if (!res.ok) throw new Error("generation failed");
      const data = await res.json();
      // ريثما يُربط Claude: نولّد معاينة محلياً / local preview until Claude is wired
      const url = synthesizeInstrumental({ maqam: analysis.maqam, bpm, instruments, duration });
      setPreviewUrl(url);
      setGeneration({ ...data, audioUrl: url });
      toast.success("تم توليد المقطوعة");
    } catch {
      toast.error("تعذّر توليد المقطوعة");
    } finally {
      setStatus("idle");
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
          <Badge variant="secondary">دقة {Math.round(analysis.confidence * 100)}٪</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-7">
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
          <p className="mb-3 text-sm">الآلات</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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

        <Button className="w-full" disabled={busy} onClick={generate}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          توليد مقطوعة
        </Button>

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
