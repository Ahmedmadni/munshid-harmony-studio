import { DefEngine } from "./def-engine";

/** محرك دف حي مشترك للمعاينة / shared live def engine for previews */
let ctx: AudioContext | null = null;
let engine: DefEngine | null = null;

export function getDefEngine(): DefEngine {
  if (!ctx) ctx = new AudioContext();
  void ctx.resume();
  if (!engine) engine = new DefEngine(ctx);
  return engine;
}
