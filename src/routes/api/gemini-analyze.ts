import { createFileRoute } from "@tanstack/react-router";

/**
 * No fake maqam inference: an upload must never be presented as a measured result.
 * A genuine transcription/maqam recognizer can replace this handler when ready.
 */
export const Route = createFileRoute("/api/gemini-analyze")({
  server: {
    handlers: {
      POST: async () =>
        Response.json(
          {
            code: "AUDIO_ANALYSIS_NOT_CONFIGURED",
            error: "التحليل الصوتي غير متاح حاليًا؛ اختر المقام يدويًا من الاستوديو.",
          },
          { status: 501 },
        ),
    },
  },
});
