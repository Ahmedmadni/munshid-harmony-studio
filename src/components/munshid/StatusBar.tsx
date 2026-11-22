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
      <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="glow-gold grid size-11 place-items-center rounded-2xl bg-[image:var(--gradient-gold)] text-primary-foreground">
            <AudioLines className="size-5" />
          </span>
          <div>
            <h1 className="text-gold-gradient font-display text-2xl leading-none tracking-wide">
              منشد
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">استوديو الإنشاد الذكي</p>
          </div>
        </div>

        <div
          className={cn(
            "flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium shadow-sm",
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
