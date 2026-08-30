import { useEffect, useState } from "react";
import { getDefEngine } from "@/lib/def-live";

type Dev = { pos: number; timingMs: number; velFactor: number };

/**
 * مخطط حي يعرض انحرافات التوقيت (ms) والقوة (٪) لآخر دورة دف.
 * Live chart of timing (ms) and velocity (%) deviations for the last def cycle.
 */
export function HumanizeChart({ active }: { active: boolean }) {
  const [devs, setDevs] = useState<Dev[]>([]);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      try {
        setDevs(getDefEngine().getLastCycle());
      } catch {
        /* المحرك غير جاهز بعد */
      }
    }, 450);
    return () => clearInterval(id);
  }, [active]);

  const W = 320;
  const H = 96;
  const mid = H / 2;
  const maxPos = Math.max(1, ...devs.map((d) => d.pos));
  const x = (pos: number) => 14 + (pos / maxPos) * (W - 28);
  const tScale = 3.2; // px لكل ms
  const vScale = 160; // px لكل 100% انحراف قوة

  return (
    <div className="rounded-lg border border-border bg-secondary/30 p-3">
      <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>انحرافات آخر دورة</span>
        <span className="flex gap-3">
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full bg-primary" /> توقيت (ms)
          </span>
          <span className="flex items-center gap-1">
            <i className="inline-block h-2 w-2 rounded-full bg-accent" /> قوة (٪)
          </span>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ direction: "ltr" }}>
        <line x1={0} y1={mid} x2={W} y2={mid} className="stroke-border" strokeWidth={1} />
        {devs.length === 0 && (
          <text x={W / 2} y={mid + 4} textAnchor="middle" className="fill-muted-foreground" fontSize={10}>
            شغّل «معاينة الإيقاع» لرؤية الانحرافات
          </text>
        )}
        {devs.map((d, i) => {
          const t = Math.max(-mid + 6, Math.min(mid - 6, d.timingMs * tScale));
          const v = Math.max(-mid + 6, Math.min(mid - 6, (d.velFactor - 1) * vScale));
          return (
            <g key={i}>
              <rect
                x={x(d.pos) - 3}
                y={t >= 0 ? mid : mid + t}
                width={6}
                height={Math.max(1.5, Math.abs(t))}
                rx={1.5}
                className="fill-primary/80"
              />
              <circle cx={x(d.pos)} cy={mid - v} r={2.4} className="fill-accent" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
