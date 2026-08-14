import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

/**
 * POST /api/claude-generate
 * يولّد مقطوعة موسيقية حسب المقام والإيقاع والسرعة والآلات.
 * Generates an instrumental from maqam / iqaa / bpm / instruments / duration.
 *
 * ⚠️ نسخة تجريبية (Stub): تعيد رابط صوت تجريبي. اربط Claude هنا لاحقاً.
 * Response: { audioUrl, midiFile, metadata }
 */

const Body = z.object({
  maqam: z.string().min(1).max(60),
  iqaa: z.string().min(1).max(60),
  bpm: z.number().int().min(40).max(200),
  instruments: z.array(z.string().max(30)).min(1).max(4),
  duration: z.number().int().min(5).max(300),
});

export const Route = createFileRoute("/api/claude-generate")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json({ error: parsed.error.flatten() }, { status: 400 });
        }

        // محاكاة زمن التوليد / simulate generation latency (< 10s requirement)
        await new Promise((r) => setTimeout(r, 1400));

        return Response.json({
          audioUrl: "/demo/instrumental.wav",
          midiFile: "/demo/instrumental.mid",
          metadata: { ...parsed.data },
        });
      },
    },
  },
});
