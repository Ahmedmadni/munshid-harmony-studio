import { Mic2 } from "lucide-react";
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
    <header className="sticky top-0 z-20 border-b border-border/70 bg-background/85 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
            <Mic2 className="size-5" />
          </span>
          <div>
            <h1 className="font-display text-xl leading-none tracking-wide">منشد</h1>
            <p className="mt-1 text-xs text-muted-foreground">استوديو الإنشاد الذكي</p>
          </div>
        </div>

        <div
          className={cn(
            "flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium",
            tone,
          )}
        >
          <span
            className={cn(
              "size-2 rounded-full bg-current",
              status !== "idle" && "animate-pulse",
            )}
          />
          {STATUS_LABEL[status]}
        </div>
      </div>
    </header>
  );
}
