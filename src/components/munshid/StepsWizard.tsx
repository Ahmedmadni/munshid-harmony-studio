import { useMunshid } from "@/lib/munshid-store";
import { cn } from "@/lib/utils";

const STEPS = ["تحليل", "توليد", "تسجيل"];

/** شريط الخطوات الثلاث / three-step wizard header */
export function StepsWizard() {
  const { step, setStep, analysis, generation } = useMunshid();
  const unlocked = [true, !!analysis, !!generation];

  return (
    <nav className="flex items-center gap-2">
      {STEPS.map((label, i) => (
        <div key={label} className="flex flex-1 items-center gap-2">
          <button
            type="button"
            disabled={!unlocked[i]}
            onClick={() => setStep(i)}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-right transition-colors",
              step === i
                ? "border-primary/60 bg-primary/10 text-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-secondary",
              !unlocked[i] && "cursor-not-allowed opacity-40",
            )}
          >
            <span
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-lg text-sm font-semibold",
                step === i ? "bg-primary text-primary-foreground" : "bg-secondary",
              )}
            >
              {i + 1}
            </span>
            <span className="font-display text-base">{label}</span>
          </button>
        </div>
      ))}
    </nav>
  );
}
