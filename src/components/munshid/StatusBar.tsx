import { AudioLines } from "lucide-react";
import { STATUS_LABEL, useMunshid } from "@/lib/munshid-store";
import { cn } from "@/lib/utils";

/** الشريط العلوي مع حالة التطبيق / top bar with live app status */
export function StatusBar() {
  const status = useMunshid((s) => s.status);

  const tone =
    status === "idle"
      ? "bg-accent/15 text-accent border-accent/30"
      : "bg-primary/15 text-primary border-primary/40";

  return (
    <header className="sticky top-0 z-20 border-b border-primary/15 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-5xl min-w-0 items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-5 sm:py-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <span className="glow-gold grid size-9 shrink-0 place-items-center rounded-xl sm:size-11 sm:rounded-2xl bg-[image:var(--gradient-gold)] text-primary-foreground">
            <AudioLines className="size-5" />
          </span>
          <div>
            <h1 className="text-gold-gradient font-display text-xl leading-none tracking-wide sm:text-2xl">
              منشد
            </h1>
            <p className="mt-1 text-[10px] text-muted-foreground sm:text-xs">استوديو الإنشاد الذكي</p>
          </div>
        </div>

        <div
          className={cn(
            "flex max-w-[45%] shrink-0 items-center gap-1.5 rounded-full border px-2 py-1.5 text-[11px] font-medium shadow-sm sm:max-w-none sm:gap-2 sm:px-4 sm:text-sm",
            tone,
          )}
        >
          <span
            className={cn(
              "size-2 shrink-0 rounded-full bg-current",
              status !== "idle" && "animate-pulse",
            )}
          />
          <span role="status" aria-live="polite" className="min-w-0 truncate">{STATUS_LABEL[status]}</span>
        </div>
      </div>
    </header>
  );
}
