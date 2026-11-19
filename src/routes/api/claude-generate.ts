import { createFileRoute } from "@tanstack/react-router";

/**
 * Text generation services do not synthesize audio files by themselves.
 * The nasheed editor uses its real local audio renderer instead of mock URLs.
 */
export const Route = createFileRoute("/api/claude-generate")({
  server: {
    handlers: {
      POST: async () =>
        Response.json(
          {
            code: "REMOTE_AUDIO_GENERATION_NOT_CONFIGURED",
            error: "التوليد الصوتي الخارجي غير مربوط؛ استخدم مولد الألحان المحلي.",
          },
          { status: 501 },
        ),
    },
  },
});
