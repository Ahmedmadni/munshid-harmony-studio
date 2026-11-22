import { Check } from "lucide-react";
import { useMunshid } from "@/lib/munshid-store";
import { cn } from "@/lib/utils";

const STEPS = ["البدء", "التلحين", "التسجيل"];

/** شريط الخطوات الثلاث / three-step wizard header */
export function StepsWizard() {
  const { step, setStep, analysis, generation, status } = useMunshid();
  const unlocked = [true, !!analysis, !!generation];

  return (
    <nav className="relative flex w-full min-w-0 items-center gap-1.5 sm:gap-2" aria-label="خطوات العمل">
      {/* خيط ذهبي يربط الخطوات / gold thread connecting the steps */}
      <div
        aria-hidden
        className="absolute inset-x-8 top-1/2 -z-10 h-px -translate-y-1/2 bg-gradient-to-l from-transparent via-primary/30 to-transparent"
      />
      {STEPS.map((label, i) => {
        const done = i < step;
        const active = step === i;
        return (
          <div key={label} className="flex min-w-0 flex-1 items-center">
            <button
              type="button"
              disabled={!unlocked[i] || ((status === "recording" || status === "preparing") && step !== i)}
              onClick={() => setStep(i)}
              aria-current={active ? "step" : undefined}
              aria-label={`الخطوة ${i + 1} من ${STEPS.length}: ${label}${done ? "، مكتملة" : active ? "، الحالية" : ""}`}
              className={cn(
                "flex min-h-12 min-w-0 w-full flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-14 sm:flex-row sm:gap-3 sm:rounded-2xl sm:px-4 sm:py-3",
                active
                  ? "ring-gold glow-gold text-foreground"
                  : "border-border/70 bg-card/80 text-muted-foreground hover:border-primary/30 hover:bg-secondary/60",
                !unlocked[i] && "cursor-not-allowed opacity-40",
              )}
            >
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-lg text-xs font-semibold transition-colors sm:size-7 sm:rounded-xl sm:text-sm",
                  active
                    ? "bg-[image:var(--gradient-gold)] text-primary-foreground"
                    : done
                      ? "bg-accent/20 text-accent"
                      : "bg-secondary",
                )}
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className="min-w-0 font-display text-xs leading-tight sm:text-base">{label}</span>
            </button>
          </div>
        );
      })}
    </nav>
  );
}
