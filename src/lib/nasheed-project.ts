/**
 * Nasheed lyric arrangement and rehearsal cue timing.
 * A "bar" here is four quarter-note beats; this is an editable rehearsal
 * guide, not automated text-to-melody alignment.
 */
export const SECTION_TYPES = [
  { id: "intro", label: "مقدمة" },
  { id: "verse", label: "بيت" },
  { id: "refrain", label: "مذهب" },
  { id: "bridge", label: "انتقال" },
  { id: "pause", label: "وقفة" },
  { id: "outro", label: "ختام" },
] as const;

export type SectionType = (typeof SECTION_TYPES)[number]["id"];

export type NasheedSection = {
  id: string;
  type: SectionType;
  label: string;
  lyrics: string;
  bars: number;
};

export type NasheedProject = {
  version: 1;
  title: string;
  sections: NasheedSection[];
};

export type SectionCue = NasheedSection & {
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
};

const STORAGE_KEY = "munshid:nasheed-project:v1";
const MAX_SECTIONS = 32;
const MAX_BARS = 32;
const DEFAULT_SECTIONS: NasheedSection[] = [
  { id: "intro-1", type: "intro", label: "المقدمة", lyrics: "", bars: 2 },
  { id: "verse-1", type: "verse", label: "البيت الأول", lyrics: "", bars: 4 },
  { id: "refrain-1", type: "refrain", label: "المذهب", lyrics: "", bars: 4 },
  { id: "outro-1", type: "outro", label: "الختام", lyrics: "", bars: 2 },
];

export function newNasheedProject(): NasheedProject {
  return {
    version: 1,
    title: "أنشودتي الجديدة",
    sections: DEFAULT_SECTIONS.map((section) => ({ ...section })),
  };
}

export function normalizeNasheedProject(value: unknown): NasheedProject {
  const fallback = newNasheedProject();
  if (!value || typeof value !== "object" || Array.isArray(value)) return fallback;
  const data = value as Record<string, unknown>;
  if (data["version"] !== 1 || !Array.isArray(data["sections"])) return fallback;
  const seen = new Set<string>();
  const sections: NasheedSection[] = [];
  for (const [index, entry] of data["sections"].slice(0, MAX_SECTIONS).entries()) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const section = entry as Record<string, unknown>;
    const type = SECTION_TYPES.find((t) => t.id === section["type"])?.id ?? "verse";
    const rawId = typeof section["id"] === "string" ? section["id"].slice(0, 70) : "";
    const id = rawId && !seen.has(rawId) ? rawId : `recovered-${index}`;
    seen.add(id);
    sections.push({
      id,
      type,
      label:
        typeof section["label"] === "string"
          ? section["label"].slice(0, 80)
          : SECTION_TYPES.find((t) => t.id === type)!.label,
      lyrics: typeof section["lyrics"] === "string" ? section["lyrics"].slice(0, 8000) : "",
      bars: Number.isInteger(section["bars"])
        ? Math.max(1, Math.min(MAX_BARS, section["bars"] as number))
        : 4,
    });
  }
  return {
    version: 1,
    title: typeof data["title"] === "string" ? data["title"].slice(0, 120) : fallback.title,
    sections,
  };
}

export function readNasheedProject(): NasheedProject | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeNasheedProject(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveNasheedProject(project: NasheedProject): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeNasheedProject(project)));
    return true;
  } catch {
    // Private browsing or disabled/quota-exceeded storage.
    return false;
  }
}

export function buildSectionCues(project: NasheedProject, bpm: number): SectionCue[] {
  if (!Number.isFinite(bpm) || bpm < 40 || bpm > 240) {
    throw new RangeError("BPM must be between 40 and 240");
  }
  const secondsPerBar = (60 / bpm) * 4;
  let cursor = 0;
  return project.sections.map((section) => {
    const bars = Math.max(1, Math.min(MAX_BARS, section.bars));
    const startSeconds = cursor;
    const durationSeconds = bars * secondsPerBar;
    cursor += durationSeconds;
    return { ...section, startSeconds, endSeconds: cursor, durationSeconds };
  });
}

export function getActiveCue(cues: SectionCue[], seconds: number): SectionCue | null {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return cues.find((cue) => seconds >= cue.startSeconds && seconds < cue.endSeconds) ?? null;
}

export function formatCueTime(seconds: number): string {
  const totalHundredths = Math.max(0, Math.round(seconds * 100));
  const minutes = Math.floor(totalHundredths / 6000);
  const remaining = totalHundredths - minutes * 6000;
  return `${String(minutes).padStart(2, "0")}:${String(Math.floor(remaining / 100)).padStart(2, "0")}.${String(remaining % 100).padStart(2, "0")}`;
}

export function lyricsAsPlainText(project: NasheedProject): string {
  return [
    project.title.trim() || "أنشودة بدون عنوان",
    ...project.sections.map((section) => {
      const label = section.label.trim() || SECTION_TYPES.find((t) => t.id === section.type)!.label;
      return `\n[${label}]\n${section.lyrics.trim()}`;
    }),
  ].join("\n");
}

/**
 * LRC stores approximate per-line cues distributed evenly inside a section.
 * Entries are not forced syllable alignment; manual timing may be required.
 */
export function lyricsAsLrc(project: NasheedProject, bpm: number): string {
  const cues = buildSectionCues(project, bpm);
  const lines: string[] = [`[ti:${project.title.replace(/[\r\n\[\]]/g, " ").slice(0, 120)}]`];
  for (const cue of cues) {
    const writtenLines = cue.lyrics.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (writtenLines.length === 0) continue;
    for (const [index, text] of writtenLines.entries()) {
      const time = cue.startSeconds + (index / writtenLines.length) * cue.durationSeconds;
      lines.push(`[${formatCueTime(time)}]${text}`);
    }
  }
  return lines.join("\n") + "\n";
}
