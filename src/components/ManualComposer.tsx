import { useEffect, useMemo, useRef, useState } from "react";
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
import { applyNoteCents, manualMidiCents } from "@/lib/note-tuning";
import {
  renderManualMelody,
  renderManualMelodyBlob,
  type GridNote,
  type MelodyFx,
  type NoteFx,
} from "@/lib/manual-render";
import { downloadBlob } from "@/lib/mastering";
import { wavToMp3 } from "@/lib/mp3-export";
import { listTemplates, saveTemplate, type MelodyTemplate } from "@/lib/melody-templates";
import { MelodyLibrary } from "@/components/MelodyLibrary";
import { useMunshid } from "@/lib/munshid-store";
import { cn } from "@/lib/utils";

const STEPS = 16;

/** سلّم كل آلة (فهارس النغمات) / per-instrument scale */
const SCALES: Record<MelodicId, number[]> = {
  oud: [0, 2, 5, 7, 9, 11, 13],
  qanun: [0, 2, 6, 7, 9, 12, 13],
  nay: [2, 5, 7, 9, 11, 13, 0],
  violin: [9, 11, 13, 0, 2, 5, 7],
  santur: [0, 3, 5, 7, 9, 12, 13],
  piano: [0, 2, 5, 7, 9, 11, 13],
};

/** لون كل آلة على شريط التوليد / note color per instrument */
const INSTRUMENT_COLOR: Record<MelodicId, string> = {
  oud: "#c9a84c",
  qanun: "#4a9eff",
  nay: "#6fcf97",
  violin: "#bb6bd9",
  santur: "#f2994a",
  piano: "#f2c94a",
};

const FX_LIST: { id: NoteFx; label: string }[] = [
  { id: "normal", label: "عادي" },
  { id: "staccato", label: "ستاكاتو" },
  { id: "legato", label: "ليجاتو" },
  { id: "arpeggio", label: "تتابع" },
];

const FX_OPACITY: Record<NoteFx, string> = {
  normal: "1",
  staccato: "0.55",
  legato: "0.8",
  arpeggio: "0.35",
};

/**
 * لوحة التحكم اليدوي لبناء الألحان / manual melody builder.
 */
export function ManualComposer() {
  const { bpm, setBpm, rhythm, setRhythm, analysis, setGeneration, setStep } = useMunshid();
  const [instrument, setInstrument] = useState<MelodicId>("oud");
  const [notes, setNotes] = useState<GridNote[]>([]);
  const [brush, setBrush] = useState<NoteFx>("normal");
  const [brushCents, setBrushCents] = useState(0);
  const [melodyFx, setMelodyFx] = useState<MelodyFx>({
    reverb: false,
    delay: false,
    chorus: false,
  });
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [rhythmOn, setRhythmOn] = useState(false);
  const [loop, setLoop] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const recStart = useRef(0);

  const eighth = 30 / bpm;
  const seconds = useMemo(() => Math.round(STEPS * eighth * 10) / 10, [eighth]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const hitNote = (row: number) => {
    const note = NOTES[row];
    if (!note) return;
    try {
      getMelodyEngine().playNote(applyNoteCents(note.freq, brushCents), instrument, 0.7);
    } catch {
      toast.error("تعذّر تشغيل الصوت");
      return;
    }
    if (recording) {
      const step = Math.round((performance.now() - recStart.current) / 1000 / eighth) % STEPS;
      setNotes((n) =>
        n.some((x) => x.row === row && x.step === step) ? n : [...n, { row, step, fx: brush, cents: brushCents }],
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

  /** معاينة سلّم الآلة / play the instrument scale */
  const playScale = (id: MelodicId) => {
    try {
      const melody = getMelodyEngine();
      (SCALES[id] ?? SCALES.oud).forEach((row, i) => {
        const note = NOTES[row];
        if (note) melody.playNote(note.freq, id, 0.35, i * 0.2);
      });
      toast.success(`سلّم ${MELODIC_INSTRUMENTS.find((x) => x.id === id)?.label}`);
    } catch {
      toast.error("تعذّر تشغيل السلّم");
    }
  };

  const toggleCell = (row: number, step: number) =>
    setNotes((n) => {
      const existing = n.find((x) => x.row === row && x.step === step);
      if (!existing) return [...n, { row, step, fx: brush, cents: brushCents }];
      if ((existing.fx ?? "normal") !== brush || (existing.cents ?? 0) !== brushCents)
        return n.map((x) => (x === existing ? { ...x, fx: brush, cents: brushCents } : x));
      return n.filter((x) => x !== existing);
    });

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

  const playOnce = (offset: number) => {
    const melody = getMelodyEngine();
    for (const n of notes) {
      const note = NOTES[n.row];
      if (!note) continue;
      const at = offset + n.step * eighth;
      const fx = n.fx ?? "normal";
      const frequency = applyNoteCents(note.freq, n.cents ?? 0);
      if (fx === "arpeggio") {
        for (let i = 0; i < 4; i++)
          melody.playNote(
            frequency * Math.pow(2, [0, 4, 7, 12][i]! / 12),
            instrument,
            eighth * 0.4,
            at + i * eighth * 0.25,
          );
      } else {
        const mult = fx === "staccato" ? 0.5 : fx === "legato" ? 2.6 : 1.6;
        melody.playNote(frequency, instrument, eighth * mult, at);
      }
    }
  };

  const play = () => {
    if (notes.length === 0 && !rhythmOn) {
      toast.error("أضف نغمات إلى الشريط أولاً");
      return;
    }
    stopAll();
    setPlaying(true);
    const cycles = loop ? 4 : 1;
    try {
      for (let c = 0; c < cycles; c++) playOnce(c * STEPS * eighth);
      if (rhythmOn) getDefEngine().startRhythm(rhythm, bpm, 0.8);
    } catch {
      toast.error("تعذّر تشغيل اللحن");
      setPlaying(false);
      return;
    }
    for (let s = 0; s < STEPS * cycles; s++) {
      timers.current.push(setTimeout(() => setCursor(s % STEPS), s * eighth * 1000));
    }
    timers.current.push(setTimeout(stopAll, STEPS * cycles * eighth * 1000 + 400));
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
      notes.map((n) => ({
        step: n.step,
        midi: NOTES[n.row]?.midi ?? 60,
        length: 1,
        cents: manualMidiCents(Boolean(NOTES[n.row]?.quarter), n.cents ?? 0),
      })),
      bpm,
    );
    downloadBlob(midi, "munshid-melody.mid");
    toast.success("تم تصدير ملف MIDI");
  };

  const renderOpts = () => ({
    notes,
    steps: STEPS,
    bpm,
    instrument,
    rhythm: rhythmOn ? rhythm : null,
    repeats: 4,
    fx: melodyFx,
  });

  const exportAudio = async (kind: "wav" | "mp3") => {
    if (notes.length === 0) {
      toast.error("ابنِ لحناً أولاً");
      return;
    }
    setBusy(true);
    try {
      const wav = await renderManualMelodyBlob(renderOpts());
      if (kind === "wav") {
        downloadBlob(wav, `munshid-melody-${Date.now()}.wav`);
      } else {
        toast.info("جارٍ تحويل اللحن إلى MP3…");
        const mp3 = await wavToMp3(wav);
        downloadBlob(mp3, `munshid-melody-${Date.now()}.mp3`);
      }
      toast.success(kind === "wav" ? "تم تصدير WAV" : "تم تصدير MP3");
    } catch {
      toast.error("تعذّر التصدير");
    } finally {
      setBusy(false);
    }
  };

  const saveCurrent = () => {
    if (notes.length === 0) {
      toast.error("لا يوجد لحن للحفظ");
      return;
    }
    saveTemplate({
      name: `لحن ${new Date().toLocaleDateString("ar")} — ${
        MELODIC_INSTRUMENTS.find((i) => i.id === instrument)?.label
      }`,
      notes,
      bpm,
      rhythm,
      instrument,
    });
    toast.success("تم حفظ اللحن كقالب");
    setShowLibrary(true);
  };

  const loadTemplate = (t: MelodyTemplate) => {
    stopAll();
    setNotes(t.notes ?? []);
    setBpm(t.bpm);
    setRhythm(t.rhythm);
    if (MELODIC_INSTRUMENTS.some((i) => i.id === t.instrument))
      setInstrument(t.instrument as MelodicId);
  };

  const toStudio = async () => {
    if (notes.length === 0) {
      toast.error("ابنِ لحناً أولاً");
      return;
    }
    setBusy(true);
    try {
      const url = await renderManualMelody(renderOpts());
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

  const [savedCount, setSavedCount] = useState(0);
  useEffect(() => {
    const sync = () => setSavedCount(listTemplates().length);
    sync();
    window.addEventListener("munshid:templates", sync);
    return () => window.removeEventListener("munshid:templates", sync);
  }, []);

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
          <div className="mt-2 flex flex-wrap gap-2">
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
        <p className="mb-2 text-sm">
          🎸 لوحة الآلات اللحنية{" "}
          <span className="text-xs text-muted-foreground">
            (نقرة للاختيار، نقرة مزدوجة لعزف السلّم)
          </span>
        </p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {MELODIC_INSTRUMENTS.map((i) => (
            <button
              key={i.id}
              type="button"
              onDoubleClick={() => playScale(i.id)}
              onClick={() => {
                if (instrument === i.id) {
                  playScale(i.id);
                  return;
                }
                setInstrument(i.id);
                try {
                  getMelodyEngine().playNote(293.66, i.id, 0.7);
                } catch {
                  /* noop */
                }
              }}
              style={{ borderColor: instrument === i.id ? INSTRUMENT_COLOR[i.id] : undefined }}
              className={cn(
                "min-h-14 rounded-lg border px-2 py-2 text-center transition-transform select-none active:scale-95",
                instrument === i.id
                  ? "bg-primary/15 text-primary"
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

      {/* مؤثرات النغمة */}
      <div className="rounded-xl border border-border bg-secondary/20 p-4">
        <p className="mb-2 text-sm">🎼 تأثير النغمة (يُطبَّق عند النقر على الشريط)</p>
        <div className="grid grid-cols-4 gap-2">
          {FX_LIST.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setBrush(f.id)}
              className={cn(
                "min-h-11 rounded-lg border text-sm transition-colors",
                brush === f.id
                  ? "border-primary/60 bg-primary/15 text-primary"
                  : "border-border bg-secondary/40 text-muted-foreground hover:bg-secondary",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* ضبط النغمة لكل خلية في اللحن اليدوي */}
      <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-display text-sm sm:text-base">ضبط النغمة المضافة بالسنت</p>
          <span dir="ltr" className="font-mono text-sm text-primary">{brushCents > 0 ? "+" : ""}{brushCents} cents</span>
        </div>
        <p className="text-xs text-muted-foreground">
          ينطبق الضبط على الخلية الجديدة في الشريط، ويُحفظ معها أثناء تشغيل اللحن وتصدير WAV وMIDI.
          اضغط على خلية موجودة بعد تغيير القيمة لتحديثها.
        </p>
        <div className="flex flex-wrap gap-2">
          {[-25, 0, 25].map((cents) => (
            <Button
              key={cents}
              type="button"
              size="sm"
              variant={brushCents === cents ? "default" : "secondary"}
              onClick={() => setBrushCents(cents)}
            >
              {cents > 0 ? "+" : ""}{cents} سنت
            </Button>
          ))}
        </div>
      </div>

      {/* مؤثرات اللحن */}
      <div className="rounded-xl border border-accent/25 bg-accent/5 p-4">
        <p className="mb-2 text-sm">🎛️ مؤثرات اللحن (على التصدير والاستوديو)</p>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { k: "reverb", label: "🔊 صدى ٦٠٪" },
              { k: "delay", label: "⏳ تأخير ٤٠٪" },
              { k: "chorus", label: "🎵 كورس ٥٠٪" },
            ] as const
          ).map((f) => (
            <button
              key={f.k}
              type="button"
              onClick={() => setMelodyFx((s) => ({ ...s, [f.k]: !s[f.k] }))}
              className={cn(
                "min-h-11 rounded-lg border text-sm transition-colors",
                melodyFx[f.k]
                  ? "border-accent/60 bg-accent/20 text-accent"
                  : "border-border bg-secondary/40 text-muted-foreground hover:bg-secondary",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* شريط التوليد */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>📜 شريط التوليد — انقر لإضافة/حذف نغمة</span>
          <span className="text-xs text-muted-foreground">
            عدد النغمات: {notes.length} | المدة: {seconds} ثانية
          </span>
        </div>
        <div className="overflow-x-auto rounded-lg border border-border bg-background/60 p-2">
          <div className="min-w-[560px] space-y-1">
            {NOTES.map((n, row) => (
              <div key={n.name} className="flex items-center gap-1">
                <span className="w-24 shrink-0 truncate text-[11px] text-muted-foreground">
                  {n.name}
                </span>
                <div
                  className="grid flex-1 gap-1"
                  style={{ gridTemplateColumns: `repeat(${STEPS}, minmax(0,1fr))` }}
                >
                  {Array.from({ length: STEPS }, (_, step) => {
                    const cell = notes.find((x) => x.row === row && x.step === step);
                    return (
                      <button
                        key={step}
                        type="button"
                        onClick={() => toggleCell(row, step)}
                        style={
                          cell
                            ? {
                                backgroundColor: INSTRUMENT_COLOR[instrument],
                                opacity: Number(FX_OPACITY[cell.fx ?? "normal"]),
                              }
                            : undefined
                        }
                        className={cn(
                          "h-5 rounded-sm transition-colors",
                          !cell &&
                            (step % 4 === 0
                              ? "bg-secondary/80 hover:bg-primary/30"
                              : "bg-secondary/40 hover:bg-primary/20"),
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
        <Button variant={loop ? "default" : "secondary"} onClick={() => setLoop((l) => !l)}>
          🔁 تكرار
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
        <Button variant="ghost" disabled={busy} onClick={() => void exportAudio("wav")}>
          💽 تصدير WAV
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void exportAudio("mp3")}>
          🎧 تصدير MP3
        </Button>
      </div>

      {/* القوالب */}
      <div className="space-y-3 rounded-xl border border-border bg-secondary/20 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={saveCurrent}>
            💾 حفظ كقالب
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setShowLibrary((s) => !s)}>
            📚 مكتبة الألحان ({savedCount})
          </Button>
        </div>
        {showLibrary && <MelodyLibrary onLoad={loadTemplate} />}
      </div>

      <Button className="w-full" disabled={busy} onClick={() => void toStudio()}>
        🎤 تسجيل مع الإنشاد
      </Button>
    </div>
  );
}
