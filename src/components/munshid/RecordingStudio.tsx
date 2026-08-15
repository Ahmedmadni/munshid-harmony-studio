import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Waveform } from "./Waveform";
import { createVocalChain, type VocalChain } from "@/lib/audio-engine";
import { PERC_TYPES, type PercType } from "@/lib/def-engine";
import { getDefEngine } from "@/lib/def-live";
import { useMunshid, type Effects } from "@/lib/munshid-store";
import { cn } from "@/lib/utils";

const FX: { key: keyof Effects; label: string; min: number; max: number; unit: string }[] = [
  { key: "reverb", label: "الصدى (Reverb)", min: 0, max: 100, unit: "٪" },
  { key: "delay", label: "التأخير (Delay)", min: 0, max: 100, unit: "٪" },
  { key: "compression", label: "الضغط (Compression)", min: 0, max: 100, unit: "٪" },
  { key: "highPass", label: "مرشح الترددات العالية", min: 20, max: 800, unit: "هرتز" },
  { key: "lowPass", label: "مرشح الترددات المنخفضة", min: 2000, max: 20000, unit: "هرتز" },
];

/**
 * استوديو التسجيل: تشغيل المقطوعة والدف في السماعة وتسجيل الصوت فقط مع مؤثرات حية.
 * Recording studio: instrumental + def to headphones, voice-only capture with live FX.
 */
export function RecordingStudio() {
  const {
    generation,
    effects,
    setEffect,
    setStatus,
    vocalUrl,
    setVocalUrl,
    bpm,
    rhythm,
    defDuringRecording,
    setDefDuringRecording,
  } = useMunshid();
  const chainRef = useRef<VocalChain | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [recording, setRecording] = useState(false);
  const [level, setLevel] = useState(0);

  // تحديث المؤثرات فوراً أثناء التسجيل / apply FX changes live
  useEffect(() => {
    chainRef.current?.update(effects);
  }, [effects]);

  useEffect(() => () => chainRef.current?.dispose(), []);

  const start = async () => {
    try {
      const chain = await createVocalChain(effects);
      chain.onLevel((l) => setLevel(l));
      chainRef.current = chain;
      chain.recorder.start();
      setRecording(true);
      setStatus("recording");
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        void audioRef.current.play();
      }
      // إيقاع الدف يُسمع في السماعة فقط ولا يدخل التسجيل
      if (defDuringRecording) getDefEngine().startRhythm(rhythm, bpm, 0.7);
    } catch {
      toast.error("لم يُسمح بالوصول إلى الميكروفون");
    }
  };

  const stop = async () => {
    const chain = chainRef.current;
    if (!chain) return;
    audioRef.current?.pause();
    getDefEngine().stopRhythm();
    const blob = await chain.stop();
    chain.dispose();
    chainRef.current = null;
    setRecording(false);
    setStatus("idle");
    setLevel(0);
    setVocalUrl(URL.createObjectURL(blob));
    toast.success("تم حفظ التسجيل الصوتي");
  };

  const hit = (type: PercType) => {
    try {
      getDefEngine().playDef(type, 0.9);
    } catch {
      toast.error("تعذّر تشغيل الصوت");
    }
  };

  if (!generation) return null;

  return (
    <Card className="border-border/80 bg-card">
      <CardHeader>
        <CardTitle className="font-display text-2xl">استوديو التسجيل</CardTitle>
        <p className="text-sm text-muted-foreground">
          تُشغَّل المقطوعة والدف في سماعتك فقط، ويُسجَّل صوتك وحده مع المؤثرات الحية. استخدم سماعة
          رأس.
        </p>
      </CardHeader>
      <CardContent className="space-y-7">
        {/* المقطوعة للسماعة فقط، غير مسجَّلة / instrumental monitor, never recorded */}
        <audio ref={audioRef} src={generation.audioUrl} loop className="hidden" />

        <div className="flex flex-col items-center gap-4 rounded-xl border border-border bg-secondary/30 py-8">
          <div className="flex h-16 items-end gap-1">
            {Array.from({ length: 24 }).map((_, i) => {
              const h = Math.max(4, Math.min(64, level * 900 * (0.5 + Math.sin(i) * 0.5 + 0.5)));
              return (
                <span
                  key={i}
                  className="w-1.5 rounded-full bg-primary/80 transition-[height] duration-75"
                  style={{ height: recording ? `${h}px` : "4px" }}
                />
              );
            })}
          </div>
          <Button
            size="lg"
            variant={recording ? "destructive" : "default"}
            onClick={() => (recording ? void stop() : void start())}
          >
            {recording ? <Square className="size-4" /> : <Mic className="size-4" />}
            {recording ? "إيقاف التسجيل" : "تسجيل متزامن"}
          </Button>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span>إيقاع الدف أثناء التسجيل</span>
            <Switch
              checked={defDuringRecording}
              onCheckedChange={(v) => {
                setDefDuringRecording(v);
                if (recording) {
                  if (v) getDefEngine().startRhythm(rhythm, bpm, 0.7);
                  else getDefEngine().stopRhythm();
                }
              }}
            />
          </div>
        </div>

        <div>
          <p className="mb-3 font-display text-lg">لوحة الإيقاع الحية</p>
          <div className="grid grid-cols-4 gap-2">
            {PERC_TYPES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => hit(p.id)}
                className={cn(
                  "rounded-xl border border-border bg-secondary/40 px-2 py-4 text-center transition-colors",
                  "hover:border-primary/50 hover:bg-primary/15 active:bg-primary/25",
                )}
              >
                <span className="block text-2xl">{p.emoji}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{p.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-5">
          <p className="font-display text-lg">شريط المؤثرات</p>
          {FX.map((f) => (
            <div key={f.key}>
              <div className="mb-2 flex items-center justify-between text-sm">
                <span>{f.label}</span>
                <span className="font-display text-primary">
                  {effects[f.key]} {f.unit}
                </span>
              </div>
              <Slider
                dir="rtl"
                min={f.min}
                max={f.max}
                step={f.key === "highPass" || f.key === "lowPass" ? 10 : 1}
                value={[effects[f.key]]}
                onValueChange={([v]) => setEffect(f.key, v ?? effects[f.key])}
              />
            </div>
          ))}
        </div>

        {vocalUrl && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">المسار الصوتي المسجَّل</p>
            <Waveform url={vocalUrl} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
