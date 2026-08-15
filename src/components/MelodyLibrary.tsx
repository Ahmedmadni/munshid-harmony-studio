import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  listTemplates,
  deleteTemplate,
  type MelodyTemplate,
} from "@/lib/melody-templates";

/**
 * مكتبة الألحان المحفوظة / saved melody library.
 */
export function MelodyLibrary({ onLoad }: { onLoad: (t: MelodyTemplate) => void }) {
  const [templates, setTemplates] = useState<MelodyTemplate[]>([]);

  useEffect(() => {
    const sync = () => setTemplates(listTemplates());
    sync();
    window.addEventListener("munshid:templates", sync);
    return () => window.removeEventListener("munshid:templates", sync);
  }, []);

  if (templates.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
        لا توجد قوالب محفوظة بعد — ابنِ لحناً واضغط «حفظ كقالب».
      </p>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {templates.map((t) => (
        <div key={t.id} className="rounded-xl border border-border bg-secondary/25 p-4">
          <p className="font-display text-base text-primary">{t.name}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            <Badge variant="outline">BPM {t.bpm}</Badge>
            <Badge variant="secondary">{t.notes.length} نغمة</Badge>
            <Badge variant="outline">{t.instrument}</Badge>
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                onLoad(t);
                toast.success("تم تحميل القالب");
              }}
            >
              تحميل
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                deleteTemplate(t.id);
                toast.success("تم حذف القالب");
              }}
            >
              حذف
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
