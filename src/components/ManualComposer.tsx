import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PERC_TYPES, RHYTHMS, type PercType } from "@/lib/def-engine";
import { getDefEngine } from "@/lib/def-live";
import { getMelodyEngine } from "@/lib/melody-live";
import { MELODIC_INSTRUMENTS, NOTES, type MelodicId } from "@/lib/melody-engine";
import { buildMidi } from "@/lib/midi-export";
import { renderManualMelody, type GridNote } from "@/lib/manual-render";
import { downloadBlob } from "@/lib/mastering";
import { useMunshid } from "@/lib/munshid-store";
import { cn } from "@/lib/utils";

const STEPS = 16;

/**
 * لوحة التحكم اليدوي لبناء الألحان / manual melody builder.
 * عزف فوري للآلات والنغمات + شريط توليد (MIDI roll) + تصدير.
 */
export function ManualComposer() {
  const { bpm, setBpm, rhythm, setRhythm, analysis, setGeneration, setStep } = useMunshid();
  const [instrument, setInstrument] = useState<MelodicId>("oud");
  const [notes, setNotes] = useState<GridNote[]>([]);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [rhythmOn, setRhythmOn] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const [busy, setBusy] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const recStart = useRef(0);

  const eighth = 30 / bpm;

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const hitNote = (row: number) => {
    const note = NOTES[row];
    if (!note) return;
    try {
      getMelodyEngine().playNote(note.freq, instrument, 0.7);
    } catch {
      toast.error("تعذّر تشغيل الصوت");
      return;
    }
    if (recording) {
      const step = Math.round((performance.now() - recStart.current) / 1000 / eighth) % STEPS;
      setNotes((n) =>
        n.some((x) => x.row === row && x.step === step) ? n : [...n, { row, step }],
      );
    }
  };

  const hitPerc = (type: PercType) => {
    try {
      getDefEngine().playDef(type, 0.9);
    } catch {
      toast.error("تعذّر تشغيل الصوت");
    }
  };

  const toggleCell = (row: number, step: number) =>
    setNotes((n) =>
      n.some((x) => x.row === row && x.step === step)
        ? n.filter((x) => !(x.row === row && x.step === step))
        : [...n, { row, step }],
    );

  const stopAll = () => {
    clearTimers();
    setPlaying(false);
    setCursor(-1);
    try {
      getDefEngine().stopRhythm();
    } catch {
      /* noop */
    }
  };

  const play = () => {
    if (notes.length === 0 && !rhythmOn) {
      toast.error("أضف نغمات إلى الشريط أولاً");
      return;
    }
    stopAll();
    setPlaying(true);
    try {
      const melody = getMelodyEngine();
      for (const n of notes) {
        const note = NOTES[n.row];
        if (note) melody.playNote(note.freq, instrument, eighth * 1.6, n.step * eighth);
      }
      if (rhythmOn) getDefEngine().startRhythm(rhythm, bpm, 0.8);
    } catch {
      toast.error("تعذّر تشغيل اللحن");
      setPlaying(false);
      return;
    }
    for (let s = 0; s < STEPS; s++) {
      timers.current.push(setTimeout(() => setCursor(s), s * eighth * 1000));
    }
    timers.current.push(setTimeout(stopAll, STEPS * eighth * 1000 + 400));
  };

  const toggleRecord = () => {
    if (recording) {
      setRecording(false);
      toast.success("تم إيقاف التسجيل اليدوي");
      return;
    }
    recStart.current = performance.now();
    setRecording(true);
    toast.success("سجّل عزفك — اضغط المفاتيح الآن");
  };

  const exportMidi = () => {
    if (notes.length === 0) {
      toast.error("لا توجد نغمات للتصدير");
      return;
    }
    const midi = buildMidi(
      notes.map((n) => ({ step: n.step, midi: NOTES[n.row]?.midi ?? 60, length: 1 })),
      bpm,
    );
    downloadBlob(midi, "munshid-melody.mid");
    toast.success("تم تصدير ملف MIDI");
  };

  const toStudio = async () => {
    if (notes.length === 0) {
      toast.error("ابنِ لحناً أولاً");
      return;
    }
    setBusy(true);
    try {
      const url = await renderManualMelody({
        notes,
        steps: STEPS,
        bpm,
        instrument,
        rhythm: rhythmOn ? rhythm : null,
        repeats: 4,
      });
      setGeneration({
        audioUrl: url,
        midiFile: "",
        metadata: {
          bpm,
          instruments: [instrument],
          duration: Math.round(((STEPS * 30) / bpm) * 4),
          maqam: analysis?.maqam ?? "يدوي",
          iqaa: rhythmOn ? rhythm : "بدون",
        },
      });
      setStep(2);
      toast.success("جاهز للتسجيل مع اللحن");
    } catch {
      toast.error("تعذّر تجهيز اللحن");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* الإعدادات */}
      <div className="grid gap-4 rounded-xl border border-border bg-secondary/20 p-4 sm:grid-cols-2">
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
          <div className="mt-2 flex gap-2">
            <Button
              size="sm"
              variant={rhythmOn ? "default" : "secondary"}
              onClick={() => {
                const next = !rhythmOn;
                setRhythmOn(next);
                try {
                  if (next) getDefEngine().startRhythm(rhythm, bpm, 0.8);
                  else getDefEngine().stopRhythm();
                } catch {
                  toast.error("تعذّر تشغيل الإيقاع");
                }
              }}
            >
              {rhythmOn ? "⏹️ إيقاف الإيقاع" : "▶️ تشغيل الإيقاع"}
            </Button>
            <Badge variant="outline" className="self-center">
              الآلة: {MELODIC_INSTRUMENTS.find((i) => i.id === instrument)?.label}
            </Badge>
          </div>
        </div>
      </div>

      {/* لوحة الإيقاع */}
      <div>
        <p className="mb-2 text-sm">🥁 لوحة الإيقاع</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {PERC_TYPES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => hitPerc(p.id)}
              className="min-h-14 rounded-lg border border-border bg-secondary/40 px-2 py-2 text-center transition-transform hover:border-primary/50 hover:bg-primary/15 active:scale-95"
            >
              <span className="block text-xl">{p.emoji}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{p.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* لوحة الآلات اللحنية */}
      <div>
        <p className="mb-2 text-sm">🎸 لوحة الآلات اللحنية</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {MELODIC_INSTRUMENTS.map((i) => (
            <button
              key={i.id}
              type="button"
              onClick={() => {
                setInstrument(i.id);
                try {
                  getMelodyEngine().playNote(293.66, i.id, 0.7);
                } catch {
                  /* noop */
                }
              }}
              className={cn(
                "min-h-14 rounded-lg border px-2 py-2 text-center transition-transform active:scale-95",
                instrument === i.id
                  ? "border-primary/60 bg-primary/15 text-primary"
                  : "border-border bg-secondary/40 text-muted-foreground hover:bg-secondary",
              )}
            >
              <span className="block text-xl">{i.emoji}</span>
              <span className="mt-1 block text-xs">{i.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* لوحة النغمات */}
      <div>
        <p className="mb-2 text-sm">🎹 لوحة النغمات (مع أرباع الأنغام)</p>
        <div className="flex flex-wrap gap-2">
          {NOTES.map((n, row) => (
            <button
              key={n.name}
              type="button"
              onClick={() => hitNote(row)}
              className={cn(
                "min-h-12 min-w-16 flex-1 rounded-lg border px-2 text-sm transition-transform active:scale-95",
                n.quarter
                  ? "border-accent/40 bg-accent/10 text-accent"
                  : "border-border bg-secondary/50 hover:bg-secondary",
              )}
            >
              {n.name}
            </button>
          ))}
        </div>
      </div>

      {/* شريط التوليد */}
      <div>
        <p className="mb-2 text-sm">📜 شريط التوليد — انقر لإضافة/حذف نغمة</p>
        <div className="overflow-x-auto rounded-lg border border-border bg-background/60 p-2">
          <div className="min-w-[560px] space-y-1">
            {NOTES.map((n, row) => (
              <div key={n.name} className="flex items-center gap-1">
                <span className="w-24 shrink-0 truncate text-[11px] text-muted-foreground">
                  {n.name}
                </span>
                <div className="grid flex-1 grid-cols-16 gap-1" style={{ gridTemplateColumns: `repeat(${STEPS}, minmax(0,1fr))` }}>
                  {Array.from({ length: STEPS }, (_, step) => {
                    const on = notes.some((x) => x.row === row && x.step === step);
                    return (
                      <button
                        key={step}
                        type="button"
                        onClick={() => toggleCell(row, step)}
                        className={cn(
                          "h-5 rounded-sm transition-colors",
                          on
                            ? "bg-primary"
                            : step % 4 === 0
                              ? "bg-secondary/80 hover:bg-primary/30"
                              : "bg-secondary/40 hover:bg-primary/20",
                          cursor === step && "ring-1 ring-accent",
                        )}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* أزرار التحكم */}
      <div className="flex flex-wrap gap-2">
        <Button onClick={play} disabled={playing}>
          ▶️ تشغيل
        </Button>
        <Button variant="secondary" onClick={stopAll}>
          ⏹️ إيقاف
        </Button>
        <Button variant={recording ? "destructive" : "secondary"} onClick={toggleRecord}>
          🔴 {recording ? "إيقاف التسجيل" : "تسجيل عزفي"}
        </Button>
        <Button variant="ghost" onClick={() => setNotes([])}>
          🗑️ مسح
        </Button>
        <Button variant="ghost" onClick={exportMidi}>
          🎵 تصدير MIDI
        </Button>
      </div>

      <Button className="w-full" disabled={busy} onClick={() => void toStudio()}>
        🎤 تسجيل مع الإنشاد
      </Button>
    </div>
  );
}
