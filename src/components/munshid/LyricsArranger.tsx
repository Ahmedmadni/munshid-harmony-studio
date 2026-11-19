import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Copy, FileDown, LayoutList, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { downloadBlob } from "@/lib/mastering";
import {
  SECTION_TYPES,
  buildSectionCues,
  formatCueTime,
  lyricsAsLrc,
  lyricsAsPlainText,
  type NasheedProject,
  type NasheedSection,
  type SectionType,
} from "@/lib/nasheed-project";
import { useMunshid } from "@/lib/munshid-store";

const BAR_COUNTS = [1, 2, 4, 6, 8, 12, 16, 24, 32];

function makeId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `section-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function LyricsArranger() {
  const { nasheedProject: project, setNasheedProject, bpm, status } = useMunshid();
  const [expanded, setExpanded] = useState(false);
  const cues = useMemo(() => buildSectionCues(project, bpm), [project, bpm]);
  const total = cues.length ? cues[cues.length - 1]!.endSeconds : 0;
  const locked = status === "recording";
  const hasLyrics = project.sections.some((section) => section.lyrics.trim());

  const update = (updater: (previous: NasheedProject) => NasheedProject) => {
    if (locked) return;
    setNasheedProject(updater(project));
  };

  const updateSection = (id: string, patch: Partial<NasheedSection>) => {
    update((previous) => ({
      ...previous,
      sections: previous.sections.map((section) =>
        section.id === id ? { ...section, ...patch } : section,
      ),
    }));
  };

  const appendSection = (type: SectionType = "verse") => {
    if (project.sections.length >= 32) {
      toast.error("الحد الأقصى 32 مقطعًا");
      return;
    }
    const option = SECTION_TYPES.find((item) => item.id === type)!;
    update((previous) => ({
      ...previous,
      sections: [
        ...previous.sections,
        { id: makeId(), type, label: option.label, lyrics: "", bars: 4 },
      ],
    }));
  };

  const moveSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= project.sections.length) return;
    update((previous) => {
      const sections = previous.sections.slice();
      [sections[index], sections[target]] = [sections[target]!, sections[index]!];
      return { ...previous, sections };
    });
  };

  const duplicateSection = (section: NasheedSection) => {
    if (project.sections.length >= 32) return;
    update((previous) => {
      const index = previous.sections.findIndex((item) => item.id === section.id);
      const sections = previous.sections.slice();
      sections.splice(index + 1, 0, {
        ...section,
        id: makeId(),
        label: `${section.label} (تكرار)`,
      });
      return { ...previous, sections };
    });
  };

  const exportLyrics = (kind: "txt" | "lrc") => {
    if (!hasLyrics) {
      toast.error("أدخل كلمات الأنشودة أولًا");
      return;
    }
    const content =
      kind === "lrc" ? lyricsAsLrc(project, bpm) : lyricsAsPlainText(project);
    const blob = new Blob(["\uFEFF", content], { type: "text/plain;charset=utf-8" });
    downloadBlob(blob, `munshid-lyrics.${kind}`);
    toast.success(kind === "lrc" ? "تم تصدير توقيت الكلمات التقريبي" : "تم تصدير الكلمات");
  };

  return (
    <section className="mt-4 overflow-hidden rounded-xl border border-primary/25 bg-card" dir="rtl">
      <button
        type="button"
        onClick={() => setExpanded((current) => !current)}
        aria-expanded={expanded}
        className="flex min-h-20 w-full items-center justify-between gap-3 px-4 py-4 text-right transition-colors hover:bg-secondary/40 sm:px-5"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <LayoutList className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-display text-base sm:text-lg">كلمات القصيدة وتوزيع المقاطع</span>
            <span className="block text-xs text-muted-foreground">
              {project.title} — {project.sections.length} مقاطع — {formatCueTime(total)} عند {bpm} BPM
            </span>
          </span>
        </span>
        <ChevronDown className={`size-5 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && (
        <div className="space-y-5 border-t border-border px-3 py-5 sm:px-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <label htmlFor="nasheed-title" className="mb-2 block text-sm font-medium">عنوان الأنشودة</label>
              <Input
                id="nasheed-title"
                dir="rtl"
                value={project.title}
                maxLength={120}
                disabled={locked}
                onChange={(event) => update((previous) => ({ ...previous, title: event.target.value }))}
                placeholder="عنوان القصيدة أو الإنشاد"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" disabled={!hasLyrics} onClick={() => exportLyrics("txt")}>
                <FileDown className="size-4" /> كلمات TXT
              </Button>
              <Button type="button" variant="secondary" size="sm" disabled={!hasLyrics} onClick={() => exportLyrics("lrc")}>
                <FileDown className="size-4" /> توقيت LRC
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background/60 p-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-sm">الجدول الزمني الاسترشادي</p>
              <span className="text-xs text-muted-foreground">كل مازورة = 4 نبضات، والمدة تتغير مع BPM</span>
            </div>
            <div className="flex min-h-12 w-full overflow-x-auto rounded-lg border border-border" role="list" aria-label="ترتيب مقاطع الأنشودة">
              {cues.map((cue) => (
                <div
                  key={cue.id}
                  role="listitem"
                  style={{ flexGrow: cue.durationSeconds, flexBasis: 75 }}
                  className="min-w-20 border-l border-border bg-primary/10 px-2 py-2 text-center text-xs"
                >
                  <span className="block truncate font-medium text-primary">{cue.label}</span>
                  <span className="text-muted-foreground">{formatCueTime(cue.startSeconds)}</span>
                </div>
              ))}
              {cues.length === 0 && <span className="p-3 text-xs text-muted-foreground">أضف مقطعًا لعرض الجدول الزمني</span>}
            </div>
          </div>

          <div className="space-y-3">
            {project.sections.map((section, index) => {
              const cue = cues[index]!;
              return (
                <div key={section.id} className="rounded-xl border border-border bg-secondary/20 p-3 sm:p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="grid size-7 place-items-center rounded-md bg-primary/15 text-xs font-semibold text-primary">{index + 1}</span>
                      <span className="text-xs text-muted-foreground">{formatCueTime(cue.startSeconds)} – {formatCueTime(cue.endSeconds)}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button size="icon" variant="ghost" disabled={locked || index === 0} title="تحريك لأعلى" aria-label="تحريك المقطع لأعلى" onClick={() => moveSection(index, -1)}>
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" disabled={locked || index === project.sections.length - 1} title="تحريك لأسفل" aria-label="تحريك المقطع لأسفل" onClick={() => moveSection(index, 1)}>
                        <ArrowDown className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" disabled={locked || project.sections.length >= 32} title="تكرار المقطع" aria-label="تكرار المقطع" onClick={() => duplicateSection(section)}>
                        <Copy className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" disabled={locked} title="حذف المقطع" aria-label="حذف المقطع" onClick={() => update((previous) => ({ ...previous, sections: previous.sections.filter((part) => part.id !== section.id) }))}>
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="mb-3 grid gap-2 sm:grid-cols-[140px_1fr_130px]">
                    <Select value={section.type} disabled={locked} onValueChange={(value) => {
                      const type = value as SectionType;
                      const label = SECTION_TYPES.find((item) => item.id === type)!.label;
                      updateSection(section.id, { type, label });
                    }}>
                      <SelectTrigger aria-label="نوع المقطع" className="w-full" dir="rtl"><SelectValue /></SelectTrigger>
                      <SelectContent dir="rtl">
                        {SECTION_TYPES.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Input
                      value={section.label}
                      maxLength={80}
                      disabled={locked}
                      aria-label="اسم المقطع"
                      dir="rtl"
                      onChange={(event) => updateSection(section.id, { label: event.target.value })}
                      placeholder="اسم المقطع"
                    />
                    <Select value={String(section.bars)} disabled={locked} onValueChange={(value) => updateSection(section.id, { bars: Number(value) })}>
                      <SelectTrigger aria-label="عدد الموازير" className="w-full" dir="rtl"><SelectValue /></SelectTrigger>
                      <SelectContent dir="rtl">
                        {BAR_COUNTS.map((bars) => <SelectItem key={bars} value={String(bars)}>{bars} مازورة</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <Textarea
                    value={section.lyrics}
                    maxLength={8000}
                    disabled={locked}
                    dir="rtl"
                    rows={section.type === "intro" || section.type === "pause" ? 2 : 3}
                    className="min-h-20 resize-y leading-8"
                    aria-label={`كلمات ${section.label}`}
                    placeholder={section.type === "pause" ? "وقفة أو تنفس — يمكن تركها دون كلمات" : "اكتب الكلمات هنا، سطرًا لكل جملة..."}
                    onChange={(event) => updateSection(section.id, { lyrics: event.target.value })}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button type="button" variant="outline" disabled={locked || project.sections.length >= 32} onClick={() => appendSection()}>
              <Plus className="size-4" /> إضافة بيت جديد
            </Button>
            <p className="text-xs text-muted-foreground">
              حفظ تلقائي محلي في هذا المتصفح. توقيت الكلمات تقريبي وليس مزامنة صوتية تلقائية.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
