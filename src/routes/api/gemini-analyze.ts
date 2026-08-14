import { createFileRoute } from "@tanstack/react-router";

/**
 * POST /api/gemini-analyze
 * يستقبل FormData يحتوي على ملف صوتي ويعيد تحليل المقام والإيقاع.
 * Receives FormData with an audio file and returns maqam/iqaa analysis.
 *
 * ⚠️ نسخة تجريبية (Stub): تعيد بيانات وهمية. اربط مفتاح Gemini هنا لاحقاً.
 * Stub: returns mock data. Wire your Gemini API key here later.
 *
 * Response: { maqam, iqaa, confidence, description }
 */

const MAQAMAT = [
  { maqam: "بياتي", iqaa: "مقسوم", description: "مقام حزين دافئ، مناسب للأناشيد التأملية." },
  { maqam: "حجاز", iqaa: "مصمودي", description: "مقام روحاني مهيب، شائع في الابتهالات." },
  { maqam: "راست", iqaa: "سماعي ثقيل", description: "مقام متزن مشرق، مناسب للمدائح." },
  { maqam: "نهاوند", iqaa: "وحدة", description: "مقام شجيّ قريب من السلّم الصغير." },
  { maqam: "صبا", iqaa: "أيوب", description: "مقام شديد الحزن، للأناشيد الوجدانية." },
];

export const Route = createFileRoute("/api/gemini-analyze")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const form = await request.formData().catch(() => null);
        const file = form?.get("audio");
        if (!file || typeof file === "string") {
          return Response.json({ error: "ملف صوتي مطلوب / audio file required" }, { status: 400 });
        }

        // محاكاة زمن التحليل / simulate analysis latency (< 3s requirement)
        await new Promise((r) => setTimeout(r, 900));

        const pick = MAQAMAT[Math.floor(Math.random() * MAQAMAT.length)]!;
        return Response.json({
          maqam: pick.maqam,
          iqaa: pick.iqaa,
          confidence: Math.round((0.88 + Math.random() * 0.11) * 100) / 100,
          description: pick.description,
        });
      },
    },
  },
});
