import type { GridNote } from "./manual-render";

/**
 * قوالب الألحان المحفوظة محلياً / locally saved melody templates.
 */

export type MelodyTemplate = {
  id: string;
  name: string;
  notes: GridNote[];
  bpm: number;
  rhythm: string;
  instrument: string;
  createdAt: string;
};

const KEY = "melodyTemplates";

export function listTemplates(): MelodyTemplate[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) || "[]");
    return Array.isArray(raw) ? (raw as MelodyTemplate[]) : [];
  } catch {
    return [];
  }
}

export function saveTemplate(t: Omit<MelodyTemplate, "id" | "createdAt">): MelodyTemplate {
  const template: MelodyTemplate = {
    ...t,
    id: Date.now().toString(),
    createdAt: new Date().toISOString(),
  };
  const all = [...listTemplates(), template];
  window.localStorage.setItem(KEY, JSON.stringify(all));
  window.dispatchEvent(new CustomEvent("munshid:templates"));
  return template;
}

export function deleteTemplate(id: string) {
  window.localStorage.setItem(KEY, JSON.stringify(listTemplates().filter((t) => t.id !== id)));
  window.dispatchEvent(new CustomEvent("munshid:templates"));
}
