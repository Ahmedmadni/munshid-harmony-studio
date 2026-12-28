import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Download, Headphones, Loader2, Mic, Moon, Save, Share2, Square, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Waveform } from "./Waveform";
import { ChorusMixer } from "./ChorusMixer";
import { LyricsPrompter } from "./LyricsPrompter";
import { createVocalChain, type VocalChain } from "@/lib/audio-engine";
import { PERC_TYPES, type PercType } from "@/lib/def-engine";
import { getDefEngine } from "@/lib/def-live";
import { downloadBlob, mixAndMasterNasheedTakes, mixNasheedTakes } from "@/lib/mastering";
import { defaultVocalTake, MAX_VOCAL_TAKES, type VocalTake } from "@/lib/vocal-takes";
import { loadVocalSession, saveVocalSession } from "@/lib/vocal-session";
import {
  deleteRecording,
  listRecordings,
  saveRecording,
  type SavedRecording,
} from "@/lib/recordings";
import { VOCAL_MASTER_PRESETS, type VocalMasterPreset } from "@/lib/vocal-master-presets";
import { useMunshid, type Effects } from "@/lib/munshid-store";
import { cn } from "@/lib/utils";

const FX: { key: keyof Effects; label: string; min: number; max: number; unit: string }[] = [
  { key: "reverb", label: "الصدى (Reverb)", min: 0, max: 100, unit: "٪" },
  { key: "delay", label: "التأخير (Delay)", min: 0, max: 100, unit: "٪" },
  { key: "compression", label: "الضغط (Compression)", min: 0, max: 100, unit: "٪" },
  { key: "chorus", label: "تضخيم الصوت (Chorus)", min: 0, max: 100, unit: "٪" },
  { key: "distortion", label: "التأثير القوي (Distortion)", min: 0, max: 100, unit: "٪" },
  { key: "highPass", label: "مرشح الترددات العالية", min: 20, max: 800, unit: "هرتز" },
  { key: "lowPass", label: "مرشح الترددات المنخفضة", min: 2000, max: 20000, unit: "هرتز" },
];

const shareText = "استمع إلى إنشادي من استوديو منشد 🎙️";

/**
 * استوديو التسجيل: تشغيل المقطوعة والدف في السماعة وتسجيل الصوت فقط مع مؤثرات حية.
 * Recording studio: instrumental + def to headphones, voice-only capture with live FX.
 */
export function RecordingStudio() {
  const {
    generation,
    analysis,
    nasheedProject,
    setVocalBlob,
    vocalTakes,
    setVocalTakes,
    effects,
    setEffect,
    setStatus,
    vocalUrl,
    setVocalUrl,
    bpm,
    rhythm,
    defDuringRecording,
    setDefDuringRecording,
    tahajjud,
    setTahajjud,
  } = useMunshid();
  const chainRef = useRef<VocalChain | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const startedAt = useRef<number>(0);
  const [recording, setRecording] = useState(false);
  const [importing, setImporting] = useState(false);
  const [level, setLevel] = useState(0);
  const [mastering, setMastering] = useState(false);
  const [offlineFxEnabled, setOfflineFxEnabled] = useState(true);
  const [masterPreset, setMasterPreset] = useState<VocalMasterPreset>("clear");
  const [saved, setSaved] = useState<SavedRecording[]>([]);
  const [archiveError, setArchiveError] = useState(false);
  const [archiveSaving, setArchiveSaving] = useState(false);
  const archiveSavingRef = useRef(false);
  const archiveRefreshVersion = useRef(0);
  const [lastDuration, setLastDuration] = useState(0);
  const [backingLevel, setBackingLevel] = useState(38);
  const [backingOffsetMs, setBackingOffsetMs] = useState(0);
  const [mixedPreviewUrl, setMixedPreviewUrl] = useState<string | null>(null);
  const mixedUrlRef = useRef<string | null>(null);
  // Keep the last mastered output until something that affects audio changes.
  const masterRevisionRef = useRef(0);
  const masterCacheRef = useRef<{ revision: number; output: Blob } | null>(null);
  const guideRef = useRef<HTMLAudioElement>(null);
  const guideUrlRef = useRef<string | null>(null);
  const [guideUrl, setGuideUrl] = useState<string | null>(null);
  const [preparingGuide, setPreparingGuide] = useState(false);
  const [rehearsalSeconds, setRehearsalSeconds] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const stoppingRef = useRef(false);
  const startingRef = useRef(false);

  const refresh = useCallback(() => {
    const version = ++archiveRefreshVersion.current;
    void listRecordings()
      .then((records) => {
        if (version !== archiveRefreshVersion.current) return;
        setSaved(records);
        setArchiveError(false);
      })
      .catch(() => {
        if (version === archiveRefreshVersion.current) setArchiveError(true);
      });
  }, []);

  useEffect(() => refresh(), [refresh]);

  useEffect(() => {
    masterRevisionRef.current += 1;
    masterCacheRef.current = null;
    if (mixedUrlRef.current) {
      URL.revokeObjectURL(mixedUrlRef.current);
      mixedUrlRef.current = null;
      setMixedPreviewUrl(null);
    }
  }, [backingLevel, backingOffsetMs, vocalTakes, generation?.audioUrl, masterPreset, effects, offlineFxEnabled]);

  useEffect(() => () => {
    masterRevisionRef.current += 1;
    masterCacheRef.current = null;
    if (mixedUrlRef.current) URL.revokeObjectURL(mixedUrlRef.current);
    if (guideUrlRef.current) URL.revokeObjectURL(guideUrlRef.current);
  }, []);

  useEffect(() => {
    guideRef.current?.pause();
    if (guideUrlRef.current) URL.revokeObjectURL(guideUrlRef.current);
    guideUrlRef.current = null;
    setGuideUrl(null);
  }, [vocalTakes, effects, offlineFxEnabled]);

  // تحديث المؤثرات فوراً أثناء التسجيل / apply FX changes live
  useEffect(() => {
    chainRef.current?.update(effects);
  }, [effects]);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.max(0, (performance.now() - startedAt.current) / 1000));
    }, 125);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => () => {
    const chain = chainRef.current;
    if (chain) {
      try {
        if (chain.recorder.state !== "inactive") chain.recorder.stop();
      } catch {
        // Best-effort cleanup when the page is closed or navigated away.
      }
      chain.dispose();
      chainRef.current = null;
    }
    try {
      getDefEngine().stopRhythm();
    } catch {
      // No percussion engine is required for voice-only recording.
    }
    useMunshid.getState().setStatus("idle");
  }, []);

  const importVocal = async (file: File | undefined) => {
    if (!file || recording || starting || stopping || importing || mastering) return;
    if (vocalTakes.length >= MAX_VOCAL_TAKES) {
      toast.error("وصلت إلى الحد الأقصى للمسارات (6).");
      return;
    }
    if (file.type && !file.type.startsWith("audio/")) {
      toast.error("اختر ملفًا صوتيًا مدعومًا.");
      return;
    }
    if (file.size === 0 || file.size > 80 * 1024 * 1024) {
      toast.error("يجب أن يكون الملف الصوتي غير فارغ وأقل من 80 ميجابايت.");
      return;
    }
    setImporting(true);
    try {
      const ctx = new AudioContext();
      let duration: number;
      try {
        const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
        duration = decoded.duration;
      } finally {
        await ctx.close();
      }
      if (!Number.isFinite(duration) || duration <= 0 || duration > 180) {
        toast.error("مدة المقطع يجب أن تكون بين ثانية تقريبًا و3 دقائق كحد أقصى.");
        return;
      }
      const take = defaultVocalTake(file, vocalTakes.length, crypto.randomUUID());
      take.name = file.name.replace(/\\.[^.]+$/, "").slice(0, 80) || take.name;
      updateTakes([...vocalTakes, take]);
      setLastDuration(Math.round(duration));
      toast.success("تم استيراد المقطع. يمكنك الآن قصه وضبط مستواه ومزجه مع الموسيقى.");
    } catch {
      toast.error("تعذّر قراءة الملف الصوتي؛ جرّب WAV أو MP3 أو صيغة يدعمها متصفحك.");
    } finally {
      setImporting(false);
    }
  };

  const start = async () => {
    if (startingRef.current || chainRef.current) return;
    if (vocalTakes.length >= MAX_VOCAL_TAKES) {
      toast.error("وصلت إلى الحد الأقصى للمسارات. احذف مسارًا لإضافة آخر.");
      return;
    }
    startingRef.current = true;
    setStarting(true);
    setStatus("preparing");
    try {
      const chain = await createVocalChain(effects);
      chain.onLevel((l) => setLevel(l));
      chainRef.current = chain;
      chain.recorder.start();
      startedAt.current = performance.now();
      setElapsedSeconds(0);
      setRehearsalSeconds(0);
      setRecording(true);
      setStatus("recording");
      if (guideUrl && guideRef.current) {
        guideRef.current.currentTime = 0;
        void guideRef.current.play().catch(() => toast.info("تعذّرت معاينة الطبقات السابقة، يستمر التسجيل دونها."));
      }
      if (generation?.audioUrl && audioRef.current) {
        audioRef.current.currentTime = 0;
        void audioRef.current.play().catch(() => {
          toast.error("تعذّرت معاينة اللحن؛ يستمر تسجيل الصوت دون مصاحبة.");
        });
      }
      // Accompaniment failure must never prevent the microphone from recording.
      if (defDuringRecording) {
        try {
          getDefEngine().startRhythm(rhythm, bpm, 0.7);
        } catch {
          toast.error("تعذّر تشغيل الدف؛ يستمر التسجيل الصوتي.");
        }
      }
    } catch {
      chainRef.current?.dispose();
      chainRef.current = null;
      setRecording(false);
      setStatus("idle");
      toast.error("تعذّر بدء التسجيل. تحقق من إذن الميكروفون ودعم المتصفح.");
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  const stop = async () => {
    const chain = chainRef.current;
    if (!chain || stoppingRef.current) return;
    stoppingRef.current = true;
    setStopping(true);
    audioRef.current?.pause();
    guideRef.current?.pause();
    try {
      getDefEngine().stopRhythm();
    } catch {
      // The percussion engine may not have initialized for voice-only sessions.
    }
    try {
      const blob = await chain.stop();
      const take = defaultVocalTake(blob, vocalTakes.length, crypto.randomUUID());
      take.fxAppliedOnCapture = true;
      setVocalTakes([...vocalTakes, take]);
      setVocalBlob(blob);
      const durationSeconds = Math.max(0, (performance.now() - startedAt.current) / 1000);
      setLastDuration(Math.round(durationSeconds));
      setElapsedSeconds(durationSeconds);
      setRehearsalSeconds(0);
      if (vocalUrl?.startsWith("blob:")) URL.revokeObjectURL(vocalUrl);
      setVocalUrl(URL.createObjectURL(blob));
      toast.success("تم حفظ التسجيل الصوتي");
    } catch {
      toast.error("تعذّر إكمال التسجيل. حاول مرة أخرى.");
    } finally {
      chain.dispose();
      chainRef.current = null;
      setRecording(false);
      setStatus("idle");
      setLevel(0);
      stoppingRef.current = false;
      setStopping(false);
    }
  };

  const master = async (): Promise<Blob | null> => {
    if (vocalTakes.length === 0) return null;
    const revision = masterRevisionRef.current;
    const cached = masterCacheRef.current;
    if (cached?.revision === revision) return cached.output;
    if (mastering) return null;
    setMastering(true);
    try {
      const output = await mixAndMasterNasheedTakes(
        vocalTakes,
        masterPreset,
        generation?.audioUrl || undefined,
        backingLevel / 100,
        backingOffsetMs,
        offlineFxEnabled ? effects : undefined,
      );
      // Do not export a stale mix when sliders/tracks change mid-render.
      if (revision !== masterRevisionRef.current) {
        toast.info("تغيّرت إعدادات الصوت؛ أعد المعاينة للحصول على النسخة المحدّثة.");
        return null;
      }
      masterCacheRef.current = { revision, output };
      return output;
    } catch {
      toast.error("تعذّرت المعالجة النهائية");
      return null;
    } finally {
      setMastering(false);
    }
  };

  const updateTakes = (next: VocalTake[]) => {
    if (recording || starting || stopping) return;
    if (vocalTakes.at(-1)?.id !== next.at(-1)?.id) {
      const last = next.at(-1);
      if (vocalUrl?.startsWith("blob:")) URL.revokeObjectURL(vocalUrl);
      setVocalBlob(last?.blob ?? null);
      setVocalUrl(last ? URL.createObjectURL(last.blob) : null);
    }
    setVocalTakes(next);
  };

  const saveSession = async () => {
    if (!vocalTakes.length || recording) return;
    try {
      await saveVocalSession(nasheedProject.title, vocalTakes);
      toast.success("تم حفظ المسارات الخام في المتصفح؛ استعدها لاحقًا من نفس الجهاز.");
    } catch {
      toast.error("تعذّر حفظ جلسة الكورال؛ تحقق من مساحة التخزين المتاحة.");
    }
  };

  const restoreSession = async () => {
    if (recording || starting || stopping) return;
    try {
      const previous = await loadVocalSession();
      if (!previous) {
        toast.info("لا توجد جلسة كورال محفوظة على هذا الجهاز.");
        return;
      }
      updateTakes(previous.takes);
      toast.success(`تمت استعادة جلسة «${previous.title}» وعدد المسارات: ${previous.takes.length}`);
    } catch {
      toast.error("تعذّر فتح جلسة الكورال المحفوظة.");
    }
  };

  const prepareGuide = async () => {
    if (recording || mastering || preparingGuide || vocalTakes.length === 0) return;
    setPreparingGuide(true);
    try {
      const playable = await mixNasheedTakes(vocalTakes, undefined, 0, 0, offlineFxEnabled ? effects : undefined);
      if (guideUrlRef.current) URL.revokeObjectURL(guideUrlRef.current);
      const next = URL.createObjectURL(playable);
      guideUrlRef.current = next;
      setGuideUrl(next);
      toast.success("تجهيز سماع الطبقات السابقة تم — استخدم سماعات الرأس.");
    } catch {
      toast.error("تعذّر تجهيز الطبقات للمعاينة، تحقق من المسارات غير المكتومة.");
    } finally {
      setPreparingGuide(false);
    }
  };

  const previewFinal = async () => {
    const out = await master();
    if (!out) return;
    if (mixedUrlRef.current) URL.revokeObjectURL(mixedUrlRef.current);
    const url = URL.createObjectURL(out);
    mixedUrlRef.current = url;
    setMixedPreviewUrl(url);
  };

  const exportFinal = async () => {
    const out = await master();
    if (!out) return;
    downloadBlob(out, `munshid-${Date.now()}.wav`);
    toast.success("تم تصدير المقطع بجودة عالية");
  };

  const store = async () => {
    if (archiveSavingRef.current) return;
    archiveSavingRef.current = true;
    setArchiveSaving(true);
    try {
      const out = await master();
      if (!out) return;
      await saveRecording({
        id: crypto.randomUUID(),
        name: nasheedProject.title.trim() || `إنشاد ${saved.length + 1}`,
        date: new Date().toISOString(),
        maqam: analysis?.maqam ?? "غير محدد",
        duration: lastDuration,
        blob: out,
      });
      refresh();
      toast.success("تم حفظ التسجيل في أرشيفك");
    } catch {
      toast.error("تعذّر حفظ التسجيل في الأرشيف؛ تحقق من مساحة التخزين أو صدّر الملف للاحتفاظ به.");
    } finally {
      archiveSavingRef.current = false;
      setArchiveSaving(false);
    }
  };

  const removeSaved = async (id: string) => {
    try {
      await deleteRecording(id);
      refresh();
    } catch {
      toast.error("تعذّر حذف التسجيل من الأرشيف. حاول مرة أخرى.");
    }
  };

  const share = async () => {
    const out = await master();
    if (!out) return;
    const file = new File([out], "munshid.wav", { type: "audio/wav" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "منشد", text: shareText });
        return;
      } catch {
        /* المستخدم ألغى المشاركة */
      }
    }
    toast.info("صدّر المقطع أولاً ثم أرفقه في التطبيق");
  };

  const link = typeof window === "undefined" ? "" : window.location.href;

  const copyLink = async () => {
    await navigator.clipboard.writeText(link);
    toast.success("تم نسخ رابط الاستوديو (وليس ملف التسجيل)");
  };

  const hit = (type: PercType) => {
    try {
      getDefEngine().playDef(type, 0.9);
    } catch {
      toast.error("تعذّر تشغيل الصوت");
    }
  };



  return (
    <Card className={cn("border-border/80 bg-card", tahajjud && "brightness-[0.82] saturate-75")}>
      <CardHeader>
        <CardTitle className="font-display text-2xl">استوديو التسجيل</CardTitle>
        <p className="text-sm text-muted-foreground">
          {generation?.audioUrl
            ? "يُشغَّل اللحن في السماعات فقط ويُسجَّل صوتك وحده مع المؤثرات. استخدم سماعة رأس لتجنب تسرب الصوت."
            : "وضع الإنشاد الصوتي فقط: يسجّل صوتك مع المؤثرات دون آلات أو إيقاع، إلا إذا فعّلت الدف يدويًا."}
        </p>
      </CardHeader>
      <CardContent className="space-y-7">
        {/* المقطوعة للسماعة فقط، غير مسجَّلة / instrumental monitor, never recorded */}
        <audio ref={audioRef} src={generation?.audioUrl || undefined} loop className="hidden" />
        <audio ref={guideRef} src={guideUrl || undefined} className="hidden" />

        <button
          type="button"
          onClick={() => setTahajjud(!tahajjud)}
          className={cn(
            "w-full rounded-xl border p-4 text-start transition-colors",
            tahajjud
              ? "border-primary/60 bg-primary/15"
              : "border-border bg-secondary/40 hover:border-primary/40",
          )}
        >
          <span className="flex items-center gap-2 font-display text-lg">
            <Moon className="size-5 text-primary" /> وضعية التهجد
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">
            إضاءة خافتة + صدى عميق للإنشاد الليلي
          </span>
        </button>

        <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-2">
          <p className="font-display text-lg">ابدأ بصوتك</p>
          <p className="text-sm text-muted-foreground">سجّل إنشادًا جديدًا أو أضف مقطعًا صوتيًا لديك. لا يلزم إنشاء موسيقى أولًا؛ يمكنك تحسين الصوت والكورال وتصدير المقطع دون مصاحبة.</p>
          <label className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border border-primary/40 bg-secondary px-4 py-2 text-sm font-medium hover:bg-secondary/80 focus-within:ring-2 focus-within:ring-primary">
            <Upload className="size-4" /> {importing ? "جارٍ فحص الملف..." : "استيراد مقطع صوتي"}
            <input type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm" className="sr-only" disabled={importing || recording || starting || stopping || mastering || vocalTakes.length >= MAX_VOCAL_TAKES} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void importVocal(file); }} aria-label="استيراد إنشاد صوتي من الجهاز" />
          </label>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <label className="flex items-center justify-between gap-4 text-sm font-medium">
            معالجة المقاطع المستوردة عند المزج
            <Switch checked={offlineFxEnabled} onCheckedChange={setOfflineFxEnabled} aria-label="معالجة المقاطع المستوردة" />
          </label>
          <p className="mt-2 text-xs text-muted-foreground">تبقى الملفات الأصلية محفوظة دون تغيير. التسجيلات المعالجة أثناء الالتقاط لا تُعالج مرتين.</p>
        </div>
        <LyricsPrompter
          seconds={recording ? elapsedSeconds : rehearsalSeconds}
          recording={recording}
          onSeek={setRehearsalSeconds}
        />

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
            className="min-h-12 px-8"
            variant={recording ? "destructive" : "default"}
            disabled={starting || stopping || mastering || vocalTakes.length >= MAX_VOCAL_TAKES && !recording}
            onClick={() => (recording ? void stop() : void start())}
          >
            {recording ? <Square className="size-4" /> : <Mic className="size-4" />}
            {stopping ? "جارٍ إنهاء التسجيل" : recording ? "إيقاف التسجيل" : starting ? "جاري تجهيز الميكروفون" : vocalTakes.length >= MAX_VOCAL_TAKES ? "اكتملت 6 مسارات" : vocalTakes.length ? "تسجيل طبقة كورال جديدة" : "تسجيل صوت المنشد الرئيسي"}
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
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {PERC_TYPES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => hit(p.id)}
                className={cn(
                  "min-h-16 rounded-xl border border-border bg-secondary/40 px-2 py-4 text-center transition-colors",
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
                className="py-2 [&_[role=slider]]:size-6"
                min={f.min}
                max={f.max}
                step={f.key === "highPass" || f.key === "lowPass" ? 10 : 1}
                value={[effects[f.key]]}
                onValueChange={([v]) => setEffect(f.key, v ?? effects[f.key])}
              />
            </div>
          ))}
        </div>

        <ChorusMixer
          takes={vocalTakes}
          effects={offlineFxEnabled ? effects : undefined}
          disabled={recording || starting || stopping || mastering || preparingGuide}
          guideReady={Boolean(guideUrl)}
          onPrepareGuide={() => void prepareGuide()}
          onSaveSession={() => void saveSession()}
          onRestoreSession={() => void restoreSession()}
          onUpdate={updateTakes}
        />

        {vocalTakes.length > 0 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">معاينة آخر طبقة مسجلة</p>
            {vocalUrl && <Waveform url={vocalUrl} />}
            <section className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4" aria-label="إعدادات تحسين الصوت النهائي">
              <h3 className="font-display text-lg">تحسين صوت المنشد بعد التسجيل</h3>
              <p className="text-xs text-muted-foreground">اختر طابع الصوت للمزج النهائي. تُطبّق معادلة الترددات والضغط الديناميكي فعليًا عند المعاينة والتصدير، دون تغيير ملفات التسجيل الأصلية.</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(Object.entries(VOCAL_MASTER_PRESETS) as [VocalMasterPreset, typeof VOCAL_MASTER_PRESETS[VocalMasterPreset]][]).map(([key, profile]) => (
                  <button key={key} type="button" disabled={mastering} aria-pressed={masterPreset === key}
                    className={cn("min-h-12 rounded-lg border px-2 py-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-primary",
                      masterPreset === key ? "border-primary bg-primary/15 text-primary" : "border-border bg-card hover:border-primary/50")}
                    onClick={() => setMasterPreset(key)}>{profile.label}</button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{VOCAL_MASTER_PRESETS[masterPreset].description}</p>
            </section>
            <div className="space-y-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
              <p className="font-display text-base">المزج والتصدير النهائي</p>
              <p className="text-xs text-muted-foreground">
                تُطبق هذه المستويات على الملف المُصدّر والمحفوظ، ولا تغيّر معاينة التسجيل الخام.
              </p>
              {generation?.audioUrl && (
                <div>
                  <div className="mb-2 flex justify-between text-sm">
                    <span>اللحن المصاحب</span>
                    <span>{backingLevel}%</span>
                  </div>
                  <Slider min={0} max={100} step={5} value={[backingLevel]} onValueChange={([v]) => setBackingLevel(v ?? 38)} />
                  <div className="mt-4 space-y-2 border-t border-border pt-3">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span>ضبط تزامن الصوت والمصاحبة</span>
                      <span dir="ltr" className="font-mono text-primary">{backingOffsetMs > 0 ? "+" : ""}{backingOffsetMs} ms</span>
                    </div>
                    <Slider
                      dir="ltr"
                      min={-1000}
                      max={1000}
                      step={25}
                      value={[backingOffsetMs]}
                      onValueChange={([value]) => setBackingOffsetMs(value ?? 0)}
                      aria-label="تأخير أو تقديم المصاحبة عند التصدير"
                    />
                    <p className="text-xs text-muted-foreground">
                      الموجب يؤخر بداية المصاحبة، والسالب يقدمها بالنسبة للصوت المسجل.
                      الضبط يطبق على الملف النهائي فقط؛ راجع النتيجة السمعية.
                    </p>
                    <Button variant="ghost" size="sm" onClick={() => setBackingOffsetMs(0)}>إعادة ضبط التوقيت</Button>
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Button variant="secondary" className="w-full min-h-11" disabled={mastering} onClick={() => void previewFinal()}>
                {mastering ? <Loader2 className="size-4 animate-spin" /> : <Headphones className="size-4" />}
                معاينة المزيج النهائي قبل التنزيل
              </Button>
              {mixedPreviewUrl && (
                <audio className="w-full" controls src={mixedPreviewUrl} preload="metadata" aria-label="معاينة ملف الإنشاد بعد المزج" />
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-12 flex-1" disabled={mastering} onClick={() => void exportFinal()}>
                {mastering ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                تصدير نهائي (WAV مُتقَن)
              </Button>
              <Button
                variant="secondary"
                className="min-h-12 flex-1"
                disabled={mastering || archiveSaving}
                onClick={() => void store()}
              >
                {archiveSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} {archiveSaving ? "جارٍ الحفظ…" : "حفظ في الأرشيف"}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" className="min-h-12 flex-1" disabled={mastering} onClick={() => void share()}>
                <Share2 className="size-4" /> مشاركة الملف
              </Button>
              <a
                className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md bg-secondary/60 px-4 text-sm transition-colors hover:bg-secondary"
                href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${link}`)}`}
                target="_blank"
                rel="noreferrer"
              >
                رابط الاستوديو عبر واتساب
              </a>
              <a
                className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md bg-secondary/60 px-4 text-sm transition-colors hover:bg-secondary"
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(link)}`}
                target="_blank"
                rel="noreferrer"
              >
                رابط الاستوديو عبر إكس
              </a>
              <Button variant="secondary" className="min-h-12" onClick={() => void copyLink()}>
                <Copy className="size-4" /> نسخ الرابط
              </Button>
            </div>
          </div>
        )}

        {archiveError && (
          <div role="alert" className="space-y-2 rounded-xl border border-border p-3 text-sm">
            <p>تعذّر تحميل الأرشيف المحلي؛ لا يعني ذلك أن التسجيلات حُذفت.</p>
            <Button type="button" variant="secondary" size="sm" onClick={refresh}>إعادة المحاولة</Button>
          </div>
        )}
        {saved.length > 0 && (
          <div className="space-y-3">
            <p className="font-display text-lg">أرشيف تسجيلاتي</p>
            {saved.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-secondary/30 p-3"
              >
                <div className="text-sm">
                  <p className="font-display">{r.name}</p>
                  <p className="text-xs text-muted-foreground">
                    مقام {r.maqam} — {r.duration} ثانية —{" "}
                    {new Date(r.date).toLocaleDateString("ar")}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="min-h-10"
                    onClick={() => downloadBlob(r.blob, `${r.name}.wav`)}
                  >
                    <Download className="size-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="min-h-10"
                    onClick={() => void removeSaved(r.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
