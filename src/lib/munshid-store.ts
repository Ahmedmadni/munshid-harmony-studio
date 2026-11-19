import { create } from "zustand";
import { newNasheedProject, type NasheedProject } from "./nasheed-project";
import { defaultTuning, normalizeTuning, type TuningSettings } from "./maqam-tuning";
import type { VocalTake } from "./vocal-takes";

/**
 * حالة التطبيق العامة / Global app state (Zustand)
 */

export type AppStatus = "idle" | "preparing" | "analyzing" | "generating" | "recording";

export type Analysis = {
  maqam: string;
  iqaa: string;
  confidence: number;
  description: string;
  /** Manual selection must never be shown as measured AI confidence. */
  origin?: "manual" | "automatic";
};

export type Generation = {
  audioUrl: string;
  midiFile: string;
  metadata: { bpm: number; instruments: string[]; duration: number; maqam: string; iqaa: string };
};

export type Effects = {
  reverb: number; // 0-100 %
  delay: number; // 0-100 %
  compression: number; // 0-100 %
  chorus: number; // 0-100 % تضخيم الصوت
  distortion: number; // 0-100 % تأثير قوي
  highPass: number; // Hz
  lowPass: number; // Hz
};

export const defaultEffects: Effects = {
  reverb: 25,
  delay: 15,
  compression: 40,
  chorus: 0,
  distortion: 0,
  highPass: 90,
  lowPass: 14000,
};

/** وضعية التهجد: إضاءة خافتة وصدى عميق / night mode preset */
export const tahajjudEffects: Effects = {
  reverb: 70,
  delay: 35,
  compression: 55,
  chorus: 20,
  distortion: 0,
  highPass: 110,
  lowPass: 11000,
};


type State = {
  status: AppStatus;
  step: number; // 0 تحليل / 1 توليد / 2 تسجيل
  sourceName: string | null;
  analysis: Analysis | null;
  generation: Generation | null;
  bpm: number;
  instruments: string[];
  duration: number;
  seed: number;
  rhythm: string;
  pitch: number; // بنصف الدرجة
  tuning: TuningSettings;
  transitionMaqam: string | null;
  setTuning: (next: TuningSettings) => void;
  resetTuning: (maqam: string) => void;
  setTransitionMaqam: (maqam: string | null) => void;
  percussion: boolean; // طبقة الدف في المقطوعة
  defDuringRecording: boolean; // إيقاع الدف أثناء التسجيل
  humanize: number; // شدة العشوائية المحسوبة 0-100 %
  effects: Effects;
  tahajjud: boolean;
  vocalUrl: string | null;
  vocalBlob: Blob | null;
  vocalTakes: VocalTake[];
  setVocalTakes: (takes: VocalTake[]) => void;
  setVocalBlob: (blob: Blob | null) => void;
  nasheedProject: NasheedProject;
  setNasheedProject: (project: NasheedProject) => void;
  setStatus: (s: AppStatus) => void;
  setStep: (n: number) => void;
  setSourceName: (n: string | null) => void;
  setAnalysis: (a: Analysis | null) => void;
  setGeneration: (g: Generation | null) => void;
  setBpm: (n: number) => void;
  toggleInstrument: (i: string) => void;
  setDuration: (n: number) => void;
  setSeed: (n: number) => void;
  setRhythm: (r: string) => void;
  setPitch: (n: number) => void;
  setPercussion: (b: boolean) => void;
  setDefDuringRecording: (b: boolean) => void;
  setHumanize: (n: number) => void;
  setEffect: <K extends keyof Effects>(k: K, v: Effects[K]) => void;
  setTahajjud: (b: boolean) => void;
  setVocalUrl: (u: string | null) => void;
};

export const useMunshid = create<State>((set) => ({
  status: "idle",
  step: 0,
  sourceName: null,
  analysis: null,
  generation: null,
  bpm: 88,
  instruments: ["oud"],
  duration: 30,
  seed: 1,
  rhythm: "inshad",
  pitch: 0,
  tuning: defaultTuning("بياتي"),
  transitionMaqam: null,
  setTuning: (next) => set((state) => ({ tuning: normalizeTuning(next, state.analysis?.maqam ?? "بياتي") })),
  resetTuning: (maqam) => set({ tuning: defaultTuning(maqam), transitionMaqam: null }),
  setTransitionMaqam: (transitionMaqam) => set({ transitionMaqam }),
  percussion: true,
  defDuringRecording: true,
  humanize: 60,
  effects: defaultEffects,
  tahajjud: false,
  vocalUrl: null,
  vocalBlob: null,
  vocalTakes: [],
  setVocalTakes: (vocalTakes) => set({ vocalTakes }),
  setVocalBlob: (vocalBlob) => set({ vocalBlob }),
  nasheedProject: newNasheedProject(),
  setNasheedProject: (nasheedProject) => set({ nasheedProject }),
  setStatus: (status) => set({ status }),
  setStep: (step) => set({ step }),
  setSourceName: (sourceName) => set({ sourceName }),
  setAnalysis: (analysis) => set({ analysis }),
  setGeneration: (generation) => set({ generation }),
  setBpm: (bpm) => set({ bpm }),
  toggleInstrument: (i) =>
    set((s) => ({
      instruments: s.instruments.includes(i)
        ? s.instruments.filter((x) => x !== i) || []
        : [...s.instruments, i],
    })),
  setDuration: (duration) => set({ duration }),
  setSeed: (seed) => set({ seed }),
  setRhythm: (rhythm) => set({ rhythm }),
  setPitch: (pitch) => set({ pitch }),
  setPercussion: (percussion) => set({ percussion }),
  setDefDuringRecording: (defDuringRecording) => set({ defDuringRecording }),
  setHumanize: (humanize) => set({ humanize }),
  setEffect: (k, v) => set((s) => ({ effects: { ...s.effects, [k]: v } })),
  setTahajjud: (tahajjud) =>
    set({ tahajjud, effects: tahajjud ? tahajjudEffects : defaultEffects }),
  setVocalUrl: (vocalUrl) => set({ vocalUrl }),
}));

export const STATUS_LABEL: Record<AppStatus, string> = {
  idle: "جاهز",
  preparing: "يُجهّز الميكروفون",
  analyzing: "يحلّل",
  generating: "يولّد",
  recording: "يسجّل",
};

export const INSTRUMENTS: { id: string; label: string }[] = [
  { id: "oud", label: "عود" },
  { id: "qanun", label: "قانون" },
  { id: "nay", label: "ناي" },
  { id: "piano", label: "بيانو" },
  { id: "electronic", label: "إلكتروني" },
];
