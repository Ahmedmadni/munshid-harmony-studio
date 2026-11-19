/**
 * Starter maqam choices for nasheed composition.
 * The names/descriptions are editorial presets, NOT an automatic audio analysis,
 * and NOT a copy of the DiArMaqAr archive's tuning datasets.
 * Accurate maqam rendering requires a specific tuning system and melodic seyir.
 */
export type MaqamPreset = {
  id: string;
  label: string;
  description: string;
  guideNotes: string[];
};

export const MAQAM_PRESETS: MaqamPreset[] = [
  { id: "بياتي", label: "بياتي", description: "طابع دافئ مناسب للمدائح والأناشيد الوجدانية.", guideNotes: ["ري", "مي نصف بيمول", "فا", "صول", "لا", "سي بيمول", "دو"] },
  { id: "حجاز", label: "حجاز", description: "طابع تأملي واضح المسافات، مناسب للابتهالات.", guideNotes: ["ري", "مي بيمول", "فا دييز", "صول", "لا", "سي بيمول", "دو"] },
  { id: "راست", label: "راست", description: "طابع متزن ومشرق للمدائح والإنشاد الجماعي.", guideNotes: ["دو", "ري", "مي نصف بيمول", "فا", "صول", "لا", "سي نصف بيمول"] },
  { id: "نهاوند", label: "نهاوند", description: "طابع شجي للألحان الهادئة والقصائد.", guideNotes: ["دو", "ري", "مي بيمول", "فا", "صول", "لا بيمول", "سي بيمول"] },
  { id: "صبا", label: "صبا", description: "طابع وجداني عميق للابتهالات الحزينة.", guideNotes: ["ري", "مي نصف بيمول", "فا", "صول بيمول", "لا", "سي بيمول", "دو"] },
  { id: "كرد", label: "كرد", description: "طابع بسيط وتأملي سهل البناء اللحني.", guideNotes: ["ري", "مي بيمول", "فا", "صول", "لا", "سي بيمول", "دو"] },
  { id: "عجم", label: "عجم", description: "طابع احتفالي واضح للإنشاد الجماعي.", guideNotes: ["دو", "ري", "مي", "فا", "صول", "لا", "سي"] },
];

export function getMaqamPreset(id: string): MaqamPreset {
  return MAQAM_PRESETS.find((preset) => preset.id === id) ?? MAQAM_PRESETS[0]!;
}
