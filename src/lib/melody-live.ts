import { MelodyEngine } from "./melody-engine";

/** محرك نغم حي مشترك / shared live melodic engine */
let ctx: AudioContext | null = null;
let engine: MelodyEngine | null = null;

export function getMelodyEngine(): MelodyEngine {
  if (!ctx) ctx = new AudioContext();
  void ctx.resume();
  if (!engine) engine = new MelodyEngine(ctx);
  return engine;
}
