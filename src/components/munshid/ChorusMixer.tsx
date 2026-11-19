import { useEffect, useState } from "react";
import { Headphones, Mic2, Save, FolderOpen, Trash2, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { type VocalTake, MAX_VOCAL_TAKES } from "@/lib/vocal-takes";

type Props = {
  takes: VocalTake[];
  disabled: boolean;
  guideReady: boolean;
  onPrepareGuide: () => void;
  onSaveSession: () => void;
  onRestoreSession: () => void;
  onUpdate: (next: VocalTake[]) => void;
};

function TakeRow({ take, index, disabled, onChange, onRemove }: {
  take: VocalTake;
  index: number;
  disabled: boolean;
  onChange: (patch: Partial<VocalTake>) => void;
  onRemove: () => void;
}) {
  const [url, setUrl] = useState("");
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
        <div className="flex gap-1">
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
      {url && <audio controls preload="none" className="w-full" src={url} aria-label={`معاينة مسار ${take.name}`} />}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <div className="flex justify-between gap-2 text-xs"><span>مستوى الصوت</span><span dir="ltr">{Math.round(take.gain * 100)}%</span></div>
          <Slider min={0} max={150} step={5} value={[Math.round(take.gain * 100)]} disabled={disabled} onValueChange={([value]) => onChange({ gain: (value ?? 0) / 100 })} aria-label={`مستوى مسار ${take.name}`} />
        </div>
        <div className="space-y-2">
          <div className="flex justify-between gap-2 text-xs"><span>يمين / يسار</span><span dir="ltr">{Math.round(take.pan * 100)}</span></div>
          <Slider dir="ltr" min={-100} max={100} step={10} value={[Math.round(take.pan * 100)]} disabled={disabled} onValueChange={([value]) => onChange({ pan: (value ?? 0) / 100 })} aria-label={`توزيع مسار ${take.name}`} />
        </div>
        <div className="space-y-2">
          <div className="flex justify-between gap-2 text-xs"><span>تزامن المسار</span><span dir="ltr">{take.offsetMs > 0 ? "+" : ""}{take.offsetMs}ms</span></div>
          <Slider dir="ltr" min={-1000} max={1000} step={25} value={[take.offsetMs]} disabled={disabled} onValueChange={([value]) => onChange({ offsetMs: value ?? 0 })} aria-label={`توقيت مسار ${take.name}`} />
        </div>
      </div>
      {take.muted && <p className="text-xs text-muted-foreground">هذا المسار مكتوم ولا يدخل في الملف النهائي.</p>}
    </div>
  );
}

export function ChorusMixer({ takes, disabled, guideReady, onPrepareGuide, onSaveSession, onRestoreSession, onUpdate }: Props) {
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
        كل طبقة كورال تسجيل ميكروفون مستقل، وليست نسخًا رقمية وهمية للصوت. اضبط مستوى الصوت والتوزيع الاستريو والتوقيت لكل طبقة على حدة.
        المسارات تبقى في جلسة المتصفح الحالية؛ احفظ التصدير النهائي في الأرشيف قبل إغلاق الصفحة.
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
