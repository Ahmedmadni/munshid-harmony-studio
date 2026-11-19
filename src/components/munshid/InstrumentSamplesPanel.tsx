import { useState } from "react";
import { AudioLines, FileAudio, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { INSTRUMENTS } from "@/lib/munshid-store";
import { TONIC_OPTIONS } from "@/lib/maqam-tuning";
import { type LocalInstrument } from "@/lib/instrument-voices";
import {
  MAX_SAMPLE_SECONDS,
  validateInstrumentSample,
  type InstrumentSample,
  type InstrumentSampleBank,
} from "@/lib/sample-instruments";

type Props = {
  bank: InstrumentSampleBank;
  onChange: (next: InstrumentSampleBank) => void;
};

export function InstrumentSamplesPanel({ bank, onChange }: Props) {
  const [instrument, setInstrument] = useState<LocalInstrument>("oud");
  const [rootMidi, setRootMidi] = useState(62);
  const [busy, setBusy] = useState(false);
  const active = bank[instrument];

  const addSample = async (file: File | undefined) => {
    if (!file) return;
    if (file.size <= 0 || file.size > 8 * 1024 * 1024) {
      toast.error("حجم عينة الآلة يجب ألا يتجاوز 8 ميجابايت");
      return;
    }
    setBusy(true);
    let context: AudioContext | null = null;
    try {
      context = new AudioContext();
      const buffer = await context.decodeAudioData(await file.arrayBuffer());
      if (buffer.duration > MAX_SAMPLE_SECONDS || buffer.duration < 0.01) {
        throw new RangeError("اختر عينة نغمة واحدة طولها بين 0.01 و12 ثانية");
      }
      const pcm = new Float32Array(buffer.length);
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < data.length; i++) pcm[i]! += data[i]! / buffer.numberOfChannels;
      }
      const sample: InstrumentSample = {
        name: file.name.slice(0, 160),
        rootMidi,
        sampleRate: buffer.sampleRate,
        pcm,
      };
      validateInstrumentSample(sample);
      onChange({ ...bank, [instrument]: sample });
      toast.success("أُضيفت العينة إلى جلسة التوليد الحالية");
    } catch (error) {
      toast.error(error instanceof Error && error.message.includes("عينة") ? error.message : "تعذّر قراءة العينة؛ استخدم WAV صالحًا");
    } finally {
      if (context) await context.close().catch(() => {});
      setBusy(false);
    }
  };

  return (
    <details className="rounded-xl border border-border bg-secondary/20 p-4" dir="rtl">
      <summary className="cursor-pointer font-display text-base">
        <AudioLines className="me-2 inline size-4 text-primary" />
        عينات الآلات الخاصة بك (اختيارية)
      </summary>
      <div className="mt-4 space-y-4">
        <p className="text-xs leading-relaxed text-muted-foreground">
          ارفع تسجيلًا منفردًا لآلة تملك حق استخدام صوتها. يضبط المولد طبقته رياضيًا لتتبع
          اللحن المقامي. هذا استيراد نغمة واحدة وليس مكتبة عينات متعددة الطبقات أو فصل آلات من تسجيل مختلط.
          تظل العينة في ذاكرة الجلسة الحالية فقط، ولا تُرفع إلى خادم.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <label className="text-sm" htmlFor="sample-instrument">الآلة المستهدفة</label>
            <Select value={instrument} onValueChange={(value) => setInstrument(value as LocalInstrument)}>
              <SelectTrigger id="sample-instrument" dir="rtl"><SelectValue /></SelectTrigger>
              <SelectContent dir="rtl">
                {INSTRUMENTS.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <label className="text-sm" htmlFor="sample-root">النغمة الأصلية المسجلة</label>
            <Select value={String(rootMidi)} onValueChange={(value) => setRootMidi(Number(value))}>
              <SelectTrigger id="sample-root" dir="rtl"><SelectValue /></SelectTrigger>
              <SelectContent dir="rtl">
                {TONIC_OPTIONS.map((item) => <SelectItem key={item.midi} value={String(item.midi)}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <label htmlFor="instrument-audio-sample" className="block text-sm font-medium">ملف العينة الصوتية (حتى 12 ثانية)</label>
        <Input
          id="instrument-audio-sample"
          type="file"
          accept=".wav,.mp3,.ogg,.m4a,audio/*"
          disabled={busy}
          onChange={(event) => {
            void addSample(event.target.files?.[0]);
            event.currentTarget.value = "";
          }}
        />
        <p className="text-xs text-muted-foreground">
          يختلف دعم فك ترميز MP3 وOGG وM4A باختلاف المتصفح؛ WAV هو الأكثر توافقًا.
        </p>
        {active && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
            <span className="flex min-w-0 items-center gap-2 text-sm">
              <FileAudio className="size-4 text-primary" />
              <span className="min-w-0 truncate">{active.name}</span>
              <span className="text-xs text-muted-foreground">{(active.pcm.length / active.sampleRate).toFixed(1)}ث</span>
            </span>
            <Button type="button" size="sm" variant="outline" onClick={() => {
              const updated = { ...bank };
              delete updated[instrument];
              onChange(updated);
            }}>
              <Trash2 className="size-4" /> حذف
            </Button>
          </div>
        )}
      </div>
    </details>
  );
}
