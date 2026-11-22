import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { formatSeconds } from "@/lib/waveform-editor";
import { MAX_VOCAL_SEGMENTS, splitSegment, type VocalSegment, type VocalTake } from "@/lib/vocal-takes";

type Props = {
  take: VocalTake;
  durationMs: number;
  disabled: boolean;
  onChange: (patch: Partial<VocalTake>) => void;
};

/**
 * Splits are stored as references to the original recording. Nothing is
 * permanently cut or re-encoded; each piece can be moved or removed.
 */
export function SegmentEditor({ take, durationMs, disabled, onChange }: Props) {
  const segments = take.segments;
  const [splitPositions, setSplitPositions] = useState<Record<string, number>>({});
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const activate = () => {
    if (durationMs < 80) return;
    const trimStart = take.trimStartMs ?? 0;
    const trimEnd = take.trimEndMs ?? 0;
    const usable = durationMs - trimStart - trimEnd;
    if (usable < 80) return;
    onChange({
      segments: [{ id: "clip-1", sourceStartMs: trimStart, durationMs: usable, timelineStartMs: 0 }],
    });
  };
  const update = (id: string, patch: Partial<VocalSegment>) => {
    onChange({ segments: segments?.map(s => s.id === id ? { ...s, ...patch } : s) });
  };
  const split = (index: number) => {
    if (!segments || segments.length >= MAX_VOCAL_SEGMENTS) return;
    const segment = segments[index]!;
    if (segment.durationMs < 80) return;
    const point = Math.max(40, Math.min(segment.durationMs - 40, splitPositions[segment.id] ?? Math.floor(segment.durationMs / 2)));
    const [left, right] = splitSegment(segment, point);
    const next = [...segments];
    right.id = `clip-${Date.now()}-${index}`;
    next.splice(index, 1, left, right);
    onChange({ segments: next });
  };

  return (
    <div className="space-y-3 rounded-lg border border-border p-3" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-sm">تحرير المقاطع المستقلة</strong>
        {segments !== undefined ? (
          <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => onChange({ segments: undefined })}>العودة للمسار الأصلي</Button>
        ) : (
          <Button type="button" size="sm" variant="secondary" disabled={disabled || durationMs < 80} onClick={activate}>تفعيل تقسيم المسار</Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        اختر موضع التقسيم داخل التسجيل، حرّك المقاطع، واضبط تدرج الدخول والخروج. يمكنك حذف جميع المقاطع من هذا المسار واستعادة التسجيل الأصلي في أي وقت.
      </p>
      {segments?.length === 0 && <p className="text-xs text-muted-foreground">كل المقاطع محذوفة من هذا المسار. التسجيل الأصلي ما زال محفوظا ويمكن استعادته.</p>}
      {segments?.map((segment, index) => (
        <div key={segment.id} className="space-y-2 rounded-lg border border-primary/20 bg-primary/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>مقطع {index + 1} — {formatSeconds(segment.durationMs / 1000)}</span>
            <div className="flex flex-wrap gap-1">
              <Button type="button" size="sm" variant="outline" onClick={() => setCollapsed(prev => ({ ...prev, [segment.id]: !prev[segment.id] }))}>{collapsed[segment.id] ? "إظهار الأدوات" : "طي الأدوات"}</Button>
              <Button type="button" size="sm" variant="outline" disabled={disabled || segments.length >= MAX_VOCAL_SEGMENTS || segment.durationMs < 80} onClick={() => split(index)}>تقسيم عند المؤشر</Button>
              <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange({ segments: segments.filter(s => s.id !== segment.id) })}>حذف المقطع</Button>
            </div>
          </div>
          {!collapsed[segment.id] && <><div className="flex items-center justify-between text-xs"><span>نقطة التقسيم داخل المقطع</span><span dir="ltr">{formatSeconds((splitPositions[segment.id] ?? Math.floor(segment.durationMs / 2)) / 1000)}</span></div>
          <Slider dir="ltr" min={40} max={Math.max(40, segment.durationMs - 40)} step={10} disabled={disabled || segment.durationMs < 80} value={[splitPositions[segment.id] ?? Math.floor(segment.durationMs / 2)]} onValueChange={([value]) => setSplitPositions(prev => ({ ...prev, [segment.id]: value ?? 40 }))} aria-label={`نقطة تقسيم المقطع ${index + 1}`} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><div className="flex justify-between text-xs"><span>تدرج الدخول</span><span>{segment.fadeInMs ?? 8}ms</span></div><Slider dir="ltr" min={0} max={Math.min(3000, segment.durationMs - (segment.fadeOutMs ?? 8))} step={10} disabled={disabled} value={[segment.fadeInMs ?? 8]} onValueChange={([value]) => update(segment.id, { fadeInMs: value ?? 0 })} aria-label={`تدرج دخول المقطع ${index + 1}`} /></div>
            <div className="space-y-1"><div className="flex justify-between text-xs"><span>تدرج الخروج</span><span>{segment.fadeOutMs ?? 8}ms</span></div><Slider dir="ltr" min={0} max={Math.min(3000, segment.durationMs - (segment.fadeInMs ?? 8))} step={10} disabled={disabled} value={[segment.fadeOutMs ?? 8]} onValueChange={([value]) => update(segment.id, { fadeOutMs: value ?? 0 })} aria-label={`تدرج خروج المقطع ${index + 1}`} /></div>
          </div>
          <div className="flex items-center justify-between text-xs"><span>موضع بداية المقطع في الأنشودة</span><span dir="ltr">{formatSeconds(segment.timelineStartMs / 1000)}</span></div>
          <Slider dir="ltr" min={0} max={210000} step={50} disabled={disabled} value={[segment.timelineStartMs]} onValueChange={([value]) => update(segment.id, { timelineStartMs: value ?? 0 })} aria-label={`تحريك المقطع ${index + 1}`} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => update(segment.id, { timelineStartMs: Math.max(0, segment.timelineStartMs - 250) })}>−250ms</Button>
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => update(segment.id, { timelineStartMs: Math.min(210000, segment.timelineStartMs + 250) })}>+250ms</Button>
          </div></>}
        </div>
      ))}
      {segments !== undefined && <p className="text-xs text-muted-foreground">عدد المقاطع: {segments.length} / {MAX_VOCAL_SEGMENTS}. الحفظ المحلي يحتفظ بهذه التعديلات.</p>}
    </div>
  );
}
