import type { Effects } from "./munshid-store";

/**
 * محرك الصوت / Audio engine.
 *
 * سلسلة المعالجة الحية للصوت البشري:
 * mic -> highpass -> lowpass -> compressor -> [dry + delay + reverb] -> MediaStreamDestination
 *
 * ملاحظة مهمة: المقطوعة الموسيقية تُشغّل عبر عنصر <audio> منفصل موجّه لسماعة
 * المستخدم فقط، ولا تدخل أبداً في وجهة التسجيل، لذلك يُسجَّل صوت المنشد فقط.
 * IMPORTANT: the instrumental plays through a separate <audio> element and is
 * never routed into the recording destination — only the voice is captured.
 */

/** معالج AudioWorklet لقياس مستوى الصوت / metering worklet source */
const METER_WORKLET = `
class MeterProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0]) {
      const ch = input[0];
      let sum = 0;
      for (let i = 0; i < ch.length; i++) sum += ch[i] * ch[i];
      this.port.postMessage(Math.sqrt(sum / ch.length));
    }
    return true;
  }
}
registerProcessor('meter-processor', MeterProcessor);
`;

/** توليد استجابة نبضية اصطناعية للصدى / synthetic impulse response for reverb */
function makeImpulse(ctx: AudioContext, seconds = 2.4, decay = 2.6) {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const impulse = ctx.createBuffer(2, length, rate);
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return impulse;
}

/** منحنى التشويش / distortion transfer curve (0..1 drive) */
function makeDistortionCurve(drive: number) {
  const k = drive * 100;
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

export type VocalChain = {
  ctx: AudioContext;
  stream: MediaStream;
  recorder: MediaRecorder;
  update: (fx: Effects) => void;
  onLevel: (cb: (level: number) => void) => void;
  stop: () => Promise<Blob>;
  dispose: () => void;
};

export async function createVocalChain(fx: Effects): Promise<VocalChain> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
  });

  let ctx: AudioContext;
  try {
    ctx = new AudioContext();
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw error;
  }
  try {
    await ctx.resume();

  const source = ctx.createMediaStreamSource(stream);
  const highPass = ctx.createBiquadFilter();
  highPass.type = "highpass";
  const lowPass = ctx.createBiquadFilter();
  lowPass.type = "lowpass";
  const comp = ctx.createDynamicsCompressor();

  // تشويش/تأثير قوي / distortion stage
  const shaper = ctx.createWaveShaper();
  shaper.oversample = "4x";
  const distWet = ctx.createGain();
  const distDry = ctx.createGain();
  const distBus = ctx.createGain();

  const dry = ctx.createGain();
  const delayNode = ctx.createDelay(1.5);
  const delayFeedback = ctx.createGain();
  const delayWet = ctx.createGain();

  // كورَس: تأخير قصير مُعدَّل بمذبذب / chorus via modulated short delay
  const chorusDelay = ctx.createDelay(0.05);
  chorusDelay.delayTime.value = 0.022;
  const chorusLfo = ctx.createOscillator();
  chorusLfo.frequency.value = 0.45;
  const chorusDepth = ctx.createGain();
  chorusDepth.gain.value = 0.004;
  chorusLfo.connect(chorusDepth).connect(chorusDelay.delayTime);
  chorusLfo.start();
  const chorusWet = ctx.createGain();

  const convolver = ctx.createConvolver();
  convolver.buffer = makeImpulse(ctx);
  const reverbWet = ctx.createGain();

  const mixBus = ctx.createGain();
  const dest = ctx.createMediaStreamDestination();

  source.connect(highPass);
  highPass.connect(lowPass);
  lowPass.connect(comp);

  comp.connect(distDry).connect(distBus);
  comp.connect(shaper).connect(distWet).connect(distBus);

  distBus.connect(dry).connect(mixBus);
  distBus.connect(delayNode);
  delayNode.connect(delayFeedback).connect(delayNode);
  delayNode.connect(delayWet).connect(mixBus);
  distBus.connect(chorusDelay).connect(chorusWet).connect(mixBus);
  distBus.connect(convolver).connect(reverbWet).connect(mixBus);
  mixBus.connect(dest);

  // مقياس المستوى عبر AudioWorklet / level meter through an AudioWorklet
  let levelCb: ((n: number) => void) | null = null;
  try {
    const url = URL.createObjectURL(new Blob([METER_WORKLET], { type: "application/javascript" }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const meter = new AudioWorkletNode(ctx, "meter-processor");
    meter.port.onmessage = (e) => levelCb?.(e.data as number);
    mixBus.connect(meter);
    // Keep the meter processing without monitoring mic audio through speakers.
    const silent = ctx.createGain();
    silent.gain.value = 0;
    meter.connect(silent).connect(ctx.destination);
  } catch {
    // المتصفحات القديمة: نتجاهل المقياس / older browsers: skip metering
  }

  let lastDrive = -1;
  const update = (next: Effects) => {
    const t = ctx.currentTime;
    highPass.frequency.setTargetAtTime(next.highPass, t, 0.02);
    lowPass.frequency.setTargetAtTime(next.lowPass, t, 0.02);
    comp.threshold.setTargetAtTime(-6 - (next.compression / 100) * 42, t, 0.02);
    comp.ratio.setTargetAtTime(1 + (next.compression / 100) * 15, t, 0.02);
    const rv = next.reverb / 100;
    const dl = next.delay / 100;
    const ch = (next.chorus ?? 0) / 100;
    const ds = (next.distortion ?? 0) / 100;
    reverbWet.gain.setTargetAtTime(rv * 0.8, t, 0.02);
    delayWet.gain.setTargetAtTime(dl * 0.7, t, 0.02);
    delayFeedback.gain.setTargetAtTime(dl * 0.45, t, 0.02);
    delayNode.delayTime.setTargetAtTime(0.08 + dl * 0.4, t, 0.02);
    chorusWet.gain.setTargetAtTime(ch * 0.7, t, 0.02);
    chorusDepth.gain.setTargetAtTime(0.001 + ch * 0.006, t, 0.05);
    distWet.gain.setTargetAtTime(ds * 0.8, t, 0.02);
    distDry.gain.setTargetAtTime(1 - ds * 0.6, t, 0.02);
    if (Math.abs(ds - lastDrive) > 0.01) {
      lastDrive = ds;
      shaper.curve = makeDistortionCurve(ds);
    }
    dry.gain.setTargetAtTime(1 - Math.min(0.5, (rv + dl + ch) * 0.22), t, 0.02);
  };
  update(fx);


  const chunks: Blob[] = [];
  // Safari and Chromium may provide different audio container formats.
  const supported = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find(
    (type) => MediaRecorder.isTypeSupported(type),
  );
  const recorder = new MediaRecorder(dest.stream, supported ? { mimeType: supported } : undefined);
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const stop = () =>
    new Promise<Blob>((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => fail(new Error("Recording stop timed out")), 8000);
      const cleanup = () => {
        clearTimeout(timeout);
        recorder.removeEventListener("stop", finish);
        recorder.removeEventListener("error", onError);
      };
      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };
      const finish = () => {
        if (settled) return;
        settled = true;
        cleanup();
        if (chunks.length === 0) {
          reject(new Error("Recording produced no audio"));
          return;
        }
        resolve(new Blob(chunks, { type: recorder.mimeType || supported || "application/octet-stream" }));
      };
      const onError = () => fail(new Error("MediaRecorder failed"));
      recorder.addEventListener("stop", finish);
      recorder.addEventListener("error", onError);
      try {
        if (recorder.state !== "inactive") recorder.stop();
        else finish();
      } catch (error) {
        fail(error instanceof Error ? error : new Error("Unable to stop recording"));
      }
    });

  const dispose = () => {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };

  return {
    ctx,
    stream,
    recorder,
    update,
    onLevel: (cb) => {
      levelCb = cb;
    },
    stop,
    dispose,
  };
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    void ctx.close().catch(() => {});
    throw error;
  }
}

/** تسجيل بسيط للمستمع الذكي / simple recorder for the smart listener */
export async function recordClip(seconds: number, onTick?: (left: number) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const chunks: Blob[] = [];
  const rec = new MediaRecorder(stream);
  rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
  rec.start();

  let left = seconds;
  onTick?.(left);
  const timer = setInterval(() => {
    left -= 1;
    onTick?.(Math.max(0, left));
  }, 1000);

  return new Promise<Blob>((resolve) => {
    setTimeout(() => {
      clearInterval(timer);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        resolve(new Blob(chunks, { type: "audio/webm" }));
      };
      rec.stop();
    }, seconds * 1000);
  });
}
