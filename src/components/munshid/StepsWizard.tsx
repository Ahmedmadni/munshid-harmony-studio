import { Check } from "lucide-react";
import { useMunshid } from "@/lib/munshid-store";
import { cn } from "@/lib/utils";

const STEPS = ["البدء", "التلحين", "التسجيل"];

/** شريط الخطوات الثلاث / three-step wizard header */
export function StepsWizard() {
  const { step, setStep, analysis, generation, status } = useMunshid();
  const unlocked = [true, !!analysis, !!generation];

  return (
    <nav className="relative flex items-center gap-2" aria-label="خطوات العمل">
      {/* خيط ذهبي يربط الخطوات / gold thread connecting the steps */}
      <div
        aria-hidden
        className="absolute inset-x-8 top-1/2 -z-10 h-px -translate-y-1/2 bg-gradient-to-l from-transparent via-primary/30 to-transparent"
      />
      {STEPS.map((label, i) => {
        const done = i < step;
        const active = step === i;
        return (
          <div key={label} className="flex flex-1 items-center gap-2">
            <button
              type="button"
              disabled={!unlocked[i] || ((status === "recording" || status === "preparing") && step !== i)}
              onClick={() => setStep(i)}
              className={cn(
                "flex min-w-0 w-full items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-right transition-all sm:gap-3 sm:px-4",
                active
                  ? "ring-gold glow-gold text-foreground"
                  : "border-border/70 bg-card/80 text-muted-foreground hover:border-primary/30 hover:bg-secondary/60",
                !unlocked[i] && "cursor-not-allowed opacity-40",
              )}
            >
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-xl text-sm font-semibold transition-colors",
                  active
                    ? "bg-[image:var(--gradient-gold)] text-primary-foreground"
                    : done
                      ? "bg-accent/20 text-accent"
                      : "bg-secondary",
                )}
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className="font-display text-sm sm:text-base">{label}</span>
            </button>
          </div>
        );
      })}
    </nav>
  );
}
