# منشد (Munshid Studio) — Core Build

Arabic-first (RTL) audio studio for nasheed creation: analyze a reference, generate an instrumental suggestion, record vocals over it with live effects.

## Stack note

This platform builds on TanStack Start (React 19 + Vite), not Next.js. The API endpoints keep the same names and contracts but live at `src/routes/api/*` instead of `app/api/*`. Everything else (Web Audio, AudioWorklet, wavesurfer.js, Zustand) works as requested.

## Scope for this build (core first)

1. **Dashboard** — RTL layout, top status bar (جاهز / يحلل / يولّد / يسجّل), 3-step wizard: تحليل ← توليد ← تسجيل.
2. **المستمع الذكي** — "استماع الآن" with a 15-second countdown ring via `getUserMedia`, plus file upload (MP3/WAV/M4A). Sends the audio as FormData to `/api/gemini-analyze`.
3. **المولّد الشرعي** — shows returned مقام / إيقاع / confidence, with BPM slider (40–200), instrument picker (عود، قانون، بيانو، إلكتروني), duration, "توليد مقطوعة" → `/api/claude-generate`, and a preview player with waveform.
4. **استوديو التسجيل** — "تسجيل متزامن": plays the instrumental to the user's headphones while recording only the mic stream. Live effect rack over the mic chain: Reverb (ConvolverNode, 0–100% wet), Delay, Compression, High/Low-pass BiquadFilter. Live level meter + waveform.

Deferred to a follow-up (as agreed): post-editor (قص/نسخ/لصق), 2-track mixing, ffmpeg.wasm MP3 320kbps export, Swagger/OpenAPI docs page.

## API endpoints (stubs)

Created as working routes that return mock data in the documented shape, ready for your Gemini/Claude keys later:

- `POST /api/gemini-analyze` — FormData audio → `{ maqam, iqaa, confidence, description }`
- `POST /api/claude-generate` — `{ maqam, iqaa, bpm, instruments, duration }` → `{ audioUrl, midiFile, metadata }`
- `POST /api/claude-effects` — effect request → effect parameter preset JSON

Each validated with Zod and commented in Arabic + English.

## Design

Arabic-modern dark studio: deep charcoal surfaces, gold and emerald accents, geometric Arabic display typography for headings, RTL-first layout. All colors as semantic tokens in `src/styles.css` (oklch) — no hardcoded color classes.

## Technical notes

- State in a Zustand store: `status`, `analysis`, `generation`, `recording`, effect params.
- Audio graph: `AudioContext` → mic source → biquad filters → compressor → delay/convolver wet-dry → destination-less `MediaStreamDestination` for recording, so instrumental playback is never captured.
- AudioWorklet processor for the mic-isolation/metering path.
- `wavesurfer.js` for all waveform displays.
- Route-level `head()` metadata with Arabic title/description per page.
