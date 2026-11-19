import {
  buildSectionCues,
  type NasheedProject,
  type SectionType,
} from "./nasheed-project.ts";

/**
 * Rendering directions, not voice recognition or automatic syllable alignment.
 * Each section occupies the exact bars set in the lyrics editor (4/4).
 * Dynamics intentionally leave room for the singer during verses and pauses.
 */
export type ArrangementBar = {
  index: number;
  sectionId: string;
  sectionLabel: string;
  type: SectionType;
  withinSection: number;
  sectionBars: number;
  startSeconds: number;
  endSeconds: number;
  melodyGain: number;
  percussionGain: number;
  breathBeats: number;
  cadence: boolean;
};

export type ArrangementPlan = {
  bars: ArrangementBar[];
  durationSeconds: number;
  bpm: number;
};

export const MAX_ARRANGEMENT_SECONDS = 180;

const CHARACTER: Record<SectionType, {
  melodyGain: number;
  percussionGain: number;
  breathBeats: number;
}> = {
  intro:   { melodyGain: 0.65, percussionGain: 0.32, breathBeats: 0 },
  verse:   { melodyGain: 0.45, percussionGain: 0.28, breathBeats: 0.75 },
  refrain: { melodyGain: 0.85, percussionGain: 0.67, breathBeats: 0.25 },
  bridge:  { melodyGain: 0.60, percussionGain: 0.42, breathBeats: 0.25 },
  pause:   { melodyGain: 0,    percussionGain: 0,    breathBeats: 4 },
  outro:   { melodyGain: 0.55, percussionGain: 0.25, breathBeats: 0 },
};

export function buildArrangementPlan(project: NasheedProject, bpm: number): ArrangementPlan {
  const cues = buildSectionCues(project, bpm);
  if (cues.length === 0) {
    throw new RangeError("أضف مقطعًا واحدًا على الأقل في محرر القصيدة");
  }
  const durationSeconds = cues[cues.length - 1]!.endSeconds;
  if (durationSeconds > MAX_ARRANGEMENT_SECONDS) {
    throw new RangeError("مدة توزيع القصيدة تتجاوز 180 ثانية. قلّل الموازير أو ارفع السرعة");
  }

  const beatSeconds = 60 / bpm;
  const bars: ArrangementBar[] = [];
  for (const section of cues) {
    const character = CHARACTER[section.type];
    for (let withinSection = 0; withinSection < section.bars; withinSection++) {
      const index = bars.length;
      const cadence = withinSection === section.bars - 1;
      bars.push({
        index,
        sectionId: section.id,
        sectionLabel: section.label,
        type: section.type,
        withinSection,
        sectionBars: section.bars,
        startSeconds: section.startSeconds + withinSection * beatSeconds * 4,
        endSeconds: section.startSeconds + (withinSection + 1) * beatSeconds * 4,
        melodyGain: character.melodyGain,
        percussionGain: character.percussionGain,
        // Always resolve a section cadence before entering the next section.
        breathBeats: cadence ? 0 : character.breathBeats,
        cadence,
      });
    }
  }
  return { bars, durationSeconds, bpm };
}

/**
 * Ignore notes that fall inside the planned breath at the end of each bar.
 * The cutoff comes from a musical grid, not the user's phoneme timings.
 */
export function canSoundAtBeat(bar: ArrangementBar, beatInBar: number): boolean {
  return bar.melodyGain > 0 &&
    beatInBar >= 0 &&
    beatInBar < 4 - bar.breathBeats;
}

export function arrangementBarAtTime(
  plan: ArrangementPlan,
  seconds: number,
): ArrangementBar | null {
  if (!Number.isFinite(seconds) || seconds < 0 || seconds >= plan.durationSeconds) return null;
  const i = Math.floor(seconds / (240 / plan.bpm));
  return plan.bars[i] ?? null;
}
