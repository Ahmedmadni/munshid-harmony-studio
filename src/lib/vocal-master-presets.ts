/** Non-destructive post-production vocal mastering profiles.
 * Values describe actual EQ and compression applied to exported audio.
 */
export type VocalMasterPreset = "natural" | "clear" | "warm" | "strong";

export type VocalMasterSettings = {
  label: string;
  description: string;
  highPassHz: number;
  presenceDb: number;
  warmthDb: number;
  airDb: number;
  compressorThresholdDb: number;
  compressorRatio: number;
  outputGain: number;
};

export const VOCAL_MASTER_PRESETS: Record<VocalMasterPreset, VocalMasterSettings> = {
  natural: {
    label: "طبيعي", description: "أقل معالجة ممكنة للحفاظ على خامة صوتك",
    highPassHz: 65, presenceDb: 0, warmthDb: 0, airDb: 0,
    compressorThresholdDb: -10, compressorRatio: 1.5, outputGain: 1,
  },
  clear: {
    label: "صوت واضح", description: "إبراز مخارج الحروف والتفاصيل مع ضغط متوازن",
    highPassHz: 80, presenceDb: 3, warmthDb: 0.5, airDb: 2,
    compressorThresholdDb: -18, compressorRatio: 3, outputGain: 1.1,
  },
  warm: {
    label: "دافئ", description: "تعزيز دفء الصوت مع تلطيف الترددات الحادة",
    highPassHz: 65, presenceDb: 1, warmthDb: 3, airDb: -1,
    compressorThresholdDb: -16, compressorRatio: 2.5, outputGain: 1.05,
  },
  strong: {
    label: "حضور قوي", description: "ضغط أوضح لثبات مستوى الصوت في المقاطع الديناميكية",
    highPassHz: 85, presenceDb: 3.5, warmthDb: 1, airDb: 2.5,
    compressorThresholdDb: -24, compressorRatio: 4, outputGain: 1.1,
  },
};

export function getVocalMasterSettings(preset: VocalMasterPreset): VocalMasterSettings {
  if (!Object.prototype.hasOwnProperty.call(VOCAL_MASTER_PRESETS, preset)) {
    throw new RangeError("Unknown vocal mastering preset");
  }
  return VOCAL_MASTER_PRESETS[preset];
}
