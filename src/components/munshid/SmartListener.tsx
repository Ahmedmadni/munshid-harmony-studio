import { useRef, useState } from "react";
import { Ear, Upload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { recordClip } from "@/lib/audio-engine";
import { useMunshid } from "@/lib/munshid-store";

const LISTEN_SECONDS = 15;

/** درجات المقامات لعرضها بيانياً / maqam degrees for the visual chart */
const MAQAM_NOTES: Record<string, string[]> = {
  بياتي: ["ره", "مي♭", "فا", "صول", "لا", "سي♭", "دو"],
  حجاز: ["ره", "مي♭", "فا♯", "صول", "لا", "سي♭", "دو"],
  راست: ["دو", "ره", "مي½♭", "فا", "صول", "لا", "سي½♭"],
  نهاوند: ["دو", "ره", "مي♭", "فا", "صول", "لا♭", "سي♭"],
  صبا: ["ره", "مي♭", "فا", "صول♭", "لا", "سي♭", "دو"],
};

const DEFAULT_NOTES = ["دو", "ره", "مي", "فا", "صول", "لا", "سي"];

/** شدّة كل درجة بشكل ثابت حسب المقام / stable intensity per degree */
function noteIntensity(maqam: string, index: number) {
  let h = 0;
  for (let i = 0; i < maqam.length; i++) h = (h * 31 + maqam.charCodeAt(i) + index * 7) % 997;
  return 0.35 + (h % 65) / 100;
}

/**
 * المستمع الذكي: تسجيل 15 ثانية أو رفع ملف، ثم إرسال الصوت للتحليل.
 * Smart listener: 15s capture or file upload, then POST to /api/gemini-analyze.
 */
export function SmartListener() {
  const { status, setStatus, setAnalysis, setStep, setSourceName, sourceName, analysis } =
    useMunshid();
  const [countdown, setCountdown] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const analyze = async (blob: Blob, name: string) => {
    setSourceName(name);
    setStatus("analyzing");
    try {
      const form = new FormData();
      form.append("audio", blob, name);
      const res = await fetch("/api/gemini-analyze", { method: "POST", body: form });
      if (!res.ok) throw new Error("analysis failed");
      const data = await res.json();
      setAnalysis(data);
      setStep(1);
      toast.success(`تم التحليل: مقام ${data.maqam}`);
    } catch {
      toast.error("تعذّر تحليل الصوت، حاول مرة أخرى");
    } finally {
      setStatus("idle");
    }
  };

  const listen = async () => {
    try {
      setStatus("recording");
      const blob = await recordClip(LISTEN_SECONDS, (left) => setCountdown(left));
      setCountdown(null);
      await analyze(blob, "listen.webm");
    } catch {
      setCountdown(null);
      setStatus("idle");
      toast.error("لم يُسمح بالوصول إلى الميكروفون");
    }
  };

  const busy = status === "analyzing" || countdown !== null;
  const progress = countdown === null ? 0 : ((LISTEN_SECONDS - countdown) / LISTEN_SECONDS) * 100;

  return (
    <Card className="border-border/80 bg-card">
      <CardHeader>
        <CardTitle className="font-display text-2xl">المستمع الذكي</CardTitle>
        <p className="text-sm text-muted-foreground">
          سجّل ١٥ ثانية من اللحن أو ارفع ملفاً لتحليل المقام والإيقاع.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-col items-center gap-5 rounded-xl border border-border bg-secondary/30 py-10">
          <button
            type="button"
            onClick={listen}
            disabled={busy}
            className="relative grid size-32 place-items-center rounded-full border border-primary/40 bg-primary/10 transition-transform hover:scale-105 disabled:opacity-70"
            style={{
              background: `conic-gradient(var(--primary) ${progress}%, color-mix(in oklab, var(--primary) 12%, transparent) 0)`,
            }}
          >
            <span className="grid size-24 place-items-center rounded-full bg-card">
              {countdown !== null ? (
                <span className="font-display text-3xl text-primary">{countdown}</span>
              ) : status === "analyzing" ? (
                <Loader2 className="size-8 animate-spin text-primary" />
              ) : (
                <Ear className="size-9 text-primary" />
              )}
            </span>
          </button>
          <p className="text-sm text-muted-foreground">
            {countdown !== null
              ? "جارٍ الاستماع…"
              : status === "analyzing"
                ? "جارٍ التحليل…"
                : "استماع الآن (١٥ ثانية)"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">أو</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/mp4,audio/x-m4a"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void analyze(f, f.name);
            e.target.value = "";
          }}
        />
        <Button
          variant="secondary"
          className="w-full"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          <Upload className="size-4" />
          رفع ملف (MP3، WAV، M4A)
        </Button>

        {sourceName && (
          <p className="text-xs text-muted-foreground">المصدر الحالي: {sourceName}</p>
        )}

        {analysis && (
          <div className="rounded-xl border border-accent/30 bg-accent/10 p-4 text-sm">
            <p className="font-display text-lg text-accent">
              مقام {analysis.maqam} — إيقاع {analysis.iqaa}
            </p>
            <p className="mt-1 text-muted-foreground">{analysis.description}</p>

            <div className="mt-4">
              <h4 className="font-display text-primary">النغمات المستخدمة</h4>
              <div className="mt-3 flex items-end gap-1.5">
                {(MAQAM_NOTES[analysis.maqam] ?? DEFAULT_NOTES).map((note, i) => {
                  const intensity = noteIntensity(analysis.maqam, i);
                  return (
                    <div key={note + i} className="flex flex-1 flex-col items-center gap-1">
                      <div
                        className="w-full rounded-t-lg bg-primary/40"
                        style={{ height: `${Math.round(intensity * 80)}px` }}
                      />
                      <span className="text-[11px] text-muted-foreground">{note}</span>
                    </div>
                  );
                })}
              </div>
            </div>

          </div>
        )}
      </CardContent>
    </Card>
  );
}
