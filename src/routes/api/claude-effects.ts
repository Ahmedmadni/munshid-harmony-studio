import { createFileRoute } from "@tanstack/react-router";

/**
 * Explicitly unavailable until a real provider is integrated.
 * Do not present a hard-coded preset as an AI result.
 */
export const Route = createFileRoute("/api/claude-effects")({
  server: {
    handlers: {
      POST: async () =>
        Response.json(
          {
            code: "AI_EFFECTS_NOT_CONFIGURED",
            error: "التأثيرات النصية بالذكاء الاصطناعي غير مربوطة بعد؛ استخدم مؤثرات التسجيل اليدوية.",
          },
          { status: 501 },
        ),
    },
  },
});
