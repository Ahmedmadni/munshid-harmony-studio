import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { mixNasheedTakes } from "@/lib/mastering";
import { prepareSoloAuditionTake } from "@/lib/mixer-audition";
import type { Effects } from "@/lib/munshid-store";
import { Headphones, Mic2, Save, FolderOpen, RotateCcw, SlidersHorizontal, Trash2, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { WaveformTimeline } from "./WaveformTimeline";
import { type VocalTake, MAX_VOCAL_TAKES } from "@/lib/vocal-takes";

type Props = {
  takes: VocalTake[];
  effects?: Effects | undefined;
  disabled: boolean;
  guideReady: boolean;
  onPrepareGuide: () => void;
  onSaveSession: () => void;
  onRestoreSession: () => void;
  onUpdate: (next: VocalTake[]) => void;
};

function TakeRow({ take, index, disabled, effects, solo, soloUrl, soloBusy, onSolo, onChange, onRemove }: {
  take: VocalTake;
  index: number;
  disabled: boolean;
  effects?: Effects | undefined;
  solo: boolean;
  soloUrl: string;
  soloBusy: boolean;
  onSolo: () => void;
  onChange: (patch: Partial<VocalTake>) => void;
  onRemove: () => void;
}) {
  const [url, setUrl] = useState("");
  const [processedUrl, setProcessedUrl] = useState("");
  const [rendering, setRendering] = useState(false);
  const processedRef = useRef("");
  const previewVersion = useRef(0);
  const processingEnabled = take.offlineFxEnabled ?? !take.fxAppliedOnCapture;

  useEffect(() => {
    previewVersion.current += 1;
    if (processedRef.current) URL.revokeObjectURL(processedRef.current);
    processedRef.current = "";
    setProcessedUrl("");
  }, [take, effects]);

  useEffect(() => () => {
    previewVersion.current += 1;
    if (processedRef.current) URL.revokeObjectURL(processedRef.current);
  }, []);

  const previewProcessed = async () => {
    if (rendering || disabled) return;
    const version = ++previewVersion.current;
    setRendering(true);
    try {
      const blob = await mixNasheedTakes(
        [{ ...take, muted: false, gain: 1, pan: 0, offsetMs: 0 }],
        undefined, 0, 0, effects,
      );
      if (version !== previewVersion.current) return;
      if (processedRef.current) URL.revokeObjectURL(processedRef.current);
      const next = URL.createObjectURL(blob);
      processedRef.current = next;
      setProcessedUrl(next);
    } catch {
      toast.error("تعذّرت معاينة معالجة هذا المسار.");
    } finally {
      setRendering(false);
    }
  };
  useEffect(() => {
    const objectUrl = URL.createObjectURL(take.blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [take.blob]);

  return (
    <div className="space-y-3 rounded-xl border border-border bg-secondary/20 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
            <Mic2 className="size-4" />
          </span>
          <span className="text-xs text-muted-foreground">{index + 1} — {take.role === "lead" ? "صوت أساسي" : "تسجيل كورال منفصل"}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant={solo ? "default" : "outline"}
            className="min-h-10"
            disabled={disabled || soloBusy}
            aria-pressed={solo}
            aria-label={solo ? `إيقاف الاستماع المنفرد إلى ${take.name}` : `الاستماع منفردًا إلى ${take.name}`}
            onClick={onSolo}
          >
            <Headphones className="size-4" />
            {solo ? "إنهاء المنفرد" : "منفرد"}
          </Button>
          <Button type="button" size="icon" variant="ghost" disabled={disabled} aria-label={take.muted ? "تفعيل المسار" : "كتم المسار"} onClick={() => onChange({ muted: !take.muted })}>
            {take.muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
          </Button>
          <Button type="button" size="icon" variant="ghost" disabled={disabled} aria-label="حذف المسار" onClick={onRemove}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>
      <Input
        dir="rtl"
        disabled={disabled}
        aria-label={`اسم المسار ${index + 1}`}
        maxLength={80}
        value={take.name}
        onChange={(event) => onChange({ name: event.target.value })}
      />
      {solo && (
        <div className="space-y-2 rounded-lg border border-foreground/20 bg-secondary p-3">
          <p className="text-xs text-muted-foreground">استماع منفرد للمراجعة فقط؛ لا يتغير المزج النهائي أو وضع كتم المسار.</p>
          {soloBusy && <p role="status" className="text-sm">جارٍ تجهيز الاستماع المنفرد...</p>}
          {soloUrl && <audio controls autoPlay={false} preload="metadata" className="w-full" src={soloUrl} aria-label={`استماع منفرد ${take.name}`} />}
        </div>
      )}
      <div className="space-y-3">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <div className="flex justify-between gap-2 text-xs"><span>مستوى الصوت</span><span dir="ltr">{Math.round(take.gain * 100)}%</span></div>
            <Slider min={0} max={150} step={5} value={[Math.round(take.gain * 100)]} disabled={disabled} onValueChange={([value]) => onChange({ gain: (value ?? 0) / 100 })} aria-label={`مستوى مسار ${take.name}`} />
          </div>
          <div className="space-y-2">
            <div className="flex justify-between gap-2 text-xs"><span>يمين / يسار</span><span dir="ltr">{Math.round(take.pan * 100)}</span></div>
            <Slider dir="ltr" min={-100} max={100} step={10} value={[Math.round(take.pan * 100)]} disabled={disabled} onValueChange={([value]) => onChange({ pan: (value ?? 0) / 100 })} aria-label={`توزيع مسار ${take.name}`} />
          </div>
  
        </div>
        <Button type="button" variant="ghost" size="sm" className="min-h-10"
          disabled={disabled} onClick={() => onChange({
            gain: take.role === "lead" ? 1 : 0.65,
            pan: take.role === "lead" ? 0 : index % 2 === 1 ? -0.4 : 0.4,
          })}>
          <RotateCcw className="size-4" /> إعادة ضبط مستوى المسار وتوزيعه
        </Button>
      </div>
      <details className="group rounded-lg border border-border bg-card">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          <SlidersHorizontal className="size-4" />
          المؤثرات الصوتية والقص والتوقيت
          <span className="ms-auto text-xs text-muted-foreground group-open:hidden">إظهار</span>
          <span className="ms-auto hidden text-xs text-muted-foreground group-open:inline">إخفاء</span>
        </summary>
        <div className="space-y-3 border-t border-border p-3">
      {url && <audio controls preload="none" className="w-full" src={url} aria-label={`معاينة المسار الأصلي ${take.name}`} />}
      <div className="space-y-3 rounded-lg border border-border bg-card p-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">مؤثرات هذا المسار</p>
            <p className="text-xs text-muted-foreground">
              {take.fxAppliedOnCapture ? "هذا التسجيل يحتوي على مؤثرات الالتقاط بالفعل." : "يمكن تخصيص المعالجة دون تعديل الملف الأصلي."}
            </p>
          </div>
          <Switch
            checked={processingEnabled}
            disabled={disabled || !effects}
            onCheckedChange={(value) => onChange({ offlineFxEnabled: value })}
            aria-label={`تفعيل معالجة مسار ${take.name}`}
          />
        </div>
        {effects && processingEnabled && (
          <div className="grid gap-4 sm:grid-cols-2">
            {([
              { key: "reverbLevel" as const, label: "الصدى", defaultValue: effects.reverb },
              { key: "compressionLevel" as const, label: "الضغط", defaultValue: effects.compression },
            ]).map((setting) => (
              <div key={setting.key} className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span>{setting.label}</span>
                  <span dir="ltr">{take[setting.key] ?? setting.defaultValue}%</span>
                </div>
                <Slider
                  min={0} max={100} step={5}
                  value={[take[setting.key] ?? setting.defaultValue]}
                  disabled={disabled}
                  onValueChange={([value]) => onChange({ [setting.key]: value ?? setting.defaultValue })}
                  aria-label={`${setting.label} ${take.name}`}
                />
              </div>
            ))}
          </div>
        )}
        <Button type="button" variant="outline" size="sm" disabled={disabled || rendering} onClick={() => void previewProcessed()}>
          {rendering ? "جارٍ تجهيز المعاينة..." : "معاينة هذا المسار بعد المعالجة"}
        </Button>
        {processedUrl && <audio controls src={processedUrl} className="w-full" aria-label={`معاينة معالجة ${take.name}`} />}
      </div>
      <WaveformTimeline take={take} disabled={disabled} onChange={onChange} />
        </div>
      </details>
      {take.muted && <p className="text-xs text-muted-foreground">هذا المسار مكتوم ولا يدخل في الملف النهائي.</p>}
    </div>
  );
}

export function ChorusMixer({ takes, effects, disabled, guideReady, onPrepareGuide, onSaveSession, onRestoreSession, onUpdate }: Props) {
  const [soloId, setSoloId] = useState<string | null>(null);
  const [soloUrl, setSoloUrl] = useState("");
  const [soloBusy, setSoloBusy] = useState(false);
  const soloBlobRef = useRef("");
  const soloRequestRef = useRef(0);

  useEffect(() => {
    soloRequestRef.current += 1;
    if (soloBlobRef.current) URL.revokeObjectURL(soloBlobRef.current);
    soloBlobRef.current = "";
    setSoloUrl("");
    setSoloBusy(false);
  }, [takes, effects]);

  useEffect(() => () => {
    soloRequestRef.current += 1;
    if (soloBlobRef.current) URL.revokeObjectURL(soloBlobRef.current);
  }, []);

  const soloAudition = async (take: VocalTake) => {
    if (disabled || soloBusy) return;
    const version = ++soloRequestRef.current;
    if (soloBlobRef.current) URL.revokeObjectURL(soloBlobRef.current);
    soloBlobRef.current = "";
    setSoloUrl("");
    if (soloId === take.id) {
      setSoloId(null);
      return;
    }
    setSoloId(take.id);
    setSoloBusy(true);
    try {
      const blob = await mixNasheedTakes(
        [prepareSoloAuditionTake(take)], undefined, 0, 0, effects,
      );
      if (version !== soloRequestRef.current) return;
      const url = URL.createObjectURL(blob);
      soloBlobRef.current = url;
      setSoloUrl(url);
    } catch {
      if (version === soloRequestRef.current) {
        setSoloId(null);
        toast.error("تعذّر تجهيز الاستماع المنفرد لهذا المسار.");
      }
    } finally {
      if (version === soloRequestRef.current) setSoloBusy(false);
    }
  };

  const edit = (id: string, patch: Partial<VocalTake>) => {
    onUpdate(takes.map((take) => take.id === id ? { ...take, ...patch } : take));
  };
  return (
    <section className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-3 sm:p-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg">مسارات المنشد والكورال الحقيقية</h3>
        <span className="text-xs text-muted-foreground">{takes.length} / {MAX_VOCAL_TAKES} مسارات</span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        زر «منفرد» يستمع إلى مسار واحد دون التأثير على مزيج التصدير؛ أدوات القص والمؤثرات ضمن القائمة القابلة للفتح.
      </p>
      <p className="text-xs leading-relaxed text-muted-foreground">
        كل طبقة كورال تسجيل ميكروفون مستقل، وليست نسخًا رقمية وهمية للصوت. اضبط مستوى الصوت والتوزيع الاستريو والتوقيت لكل طبقة على حدة.
        المسارات تبقى في جلسة المتصفح الحالية؛ احفظ مشروع الطبقات الخام محليًا للعودة لتعديل القص والمزج لاحقًا، ثم صدّر الملف النهائي للأرشيف.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" type="button" disabled={disabled || !takes.length} onClick={onSaveSession}>
          <Save className="size-4" /> حفظ طبقات الجلسة محليًا
        </Button>
        <Button variant="outline" size="sm" type="button" disabled={disabled} onClick={onRestoreSession}>
          <FolderOpen className="size-4" /> استعادة الجلسة المحفوظة
        </Button>
      </div>
      {takes.map((take, index) => (
        <TakeRow
          key={take.id}
          take={take}
          index={index}
          disabled={disabled}
          effects={effects}
          solo={soloId === take.id}
          soloUrl={soloId === take.id ? soloUrl : ""}
          soloBusy={soloId === take.id && soloBusy}
          onSolo={() => void soloAudition(take)}
          onChange={(patch) => edit(take.id, patch)}
          onRemove={() => onUpdate(takes.filter((entry) => entry.id !== take.id))}
        />
      ))}
      {takes.length < MAX_VOCAL_TAKES && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
          <p className="text-sm">لإضافة طبقة أخرى، اضغط «تسجيل» مرة أخرى بعد إنهاء الطبقة الحالية.</p>
          <Button type="button" variant="secondary" size="sm" onClick={onPrepareGuide} disabled={disabled || takes.length === 0 || takes.every(t => t.muted || t.gain === 0)}>
            <Headphones className="size-4" />
            {guideReady ? "تحديث معاينة الطبقات للسماعة" : "تحضير الطبقات لسماعها أثناء التسجيل"}
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        استخدم سماعة رأس عند تسجيل الطبقات المتتالية لتجنب تسجيل صوت المصاحبة والطبقات السابقة داخل الميكروفون.
      </p>
    </section>
  );
}
