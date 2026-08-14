import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

/**
 * POST /api/claude-effects
 * يولّد إعدادات مؤثرات صوتية مخصصة بناءً على وصف المستخدم.
 * Generates a custom effect preset from a natural-language request.
 *
 * ⚠️ نسخة تجريبية (Stub). Response: { preset, explanation }
 */

const Body = z.object({
  prompt: z.string().min(2).max(500),
});

export const Route = createFileRoute("/api/claude-effects")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json({ error: parsed.error.flatten() }, { status: 400 });
        }

        return Response.json({
          preset: { reverb: 45, delay: 20, compression: 55, highPass: 110, lowPass: 12000 },
          explanation: "إعداد مسجدي واسع مع ضغط متوسط / spacious hall tone with medium compression",
        });
      },
    },
  },
});
