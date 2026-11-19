# Munshid Studio Pro

# مشروع: منشد (Munshid Studio) - النسخة المتكاملة

## السياق التقني

أنا أمتلك اشتراكات في Gemini Pro و Claude Code، وسأقوم بربطها عبر APIs. أنت (Lovable) مسؤول عن:

1. **بناء الواجهة الأمامية الكاملة** باستخدام Next.js 14 مع TypeScript.

2. **إدارة حالة التطبيق** عبر Zustand أو Redux Toolkit.

3. **التعامل مع الصوت** محلياً في المتصفح باستخدام:

   - `Web Audio API` لتسجيل الصوت الخام.

   - `AudioWorklet` لعزل صوت المنشد عن الموسيقى الخلفية (تقنية احترافية).

   - `wavesurfer.js` لعرض الموجات الصوتية.

## الهيكل المطلوب

### 1. صفحة رئيسية (Dashboard):

- شريط علوي يعرض حالة التطبيق (جاهز / يحلل / يولد / يسجل).

- 3 أقسام رئيسية (تحليل - توليد - تسجيل) كـ Steps Wizard.

### 2. مكون "المستمع الذكي" (Smart Listener):

- زر "استماع الآن" مع مؤقت 15 ثانية.

- زر "رفع ملف" يدعم MP3, WAV, M4A.

- بعد التسجيل/الرفع، يتم إرسال الصوت إلى `/api/gemini-analyze`.

### 3. مكون "المولد الشرعي" (Sacred Generator):

- بعد استلام تحليل Gemini، يعرض المقام والإيقاع المقترح.

- أزرار للتحكم: 

  - "توليد مقطوعة" ← ترسل طلباً إلى `/api/claude-generate-music`.

  - معاينة المقطوعة (Preview).

  - تعديل الـ BPM (40-200) ونوع الآلات (عود، قانون، بيانو، أو إلكتروني).

### 4. استوديو التسجيل (Recording Studio):

- **الميزة الأهم**: زر "تسجيل متزامن" يقوم بـ:

  - تشغيل المقطوعة في سماعة المستخدم (غير مسجلة).

  - تسجيل صوت المستخدم فقط عبر `getUserMedia`.

  - تطبيق مؤثرات حية (Realtime Effects) عبر `AudioContext.createBiquadFilter`.

- شريط المؤثرات:

  - Reverb (مقدار الصدى 0-100%)

  - Delay (تأخير زمني)

  - Compression (ضغط ديناميكي)

  - High/Low Pass Filter

### 5. محرر ما بعد التسجيل (Post-Editor):

- تحرير بسيط (قص، نسخ، لصق) للمقطع الصوتي.

- مزج المسارين (Vocal + Instrumental) بنسبة 50/50 أو حسب رغبة المستخدم.

- زر "تصدير" ينتج ملف MP3 بجودة 320kbps.

## نقاط الربط (Integration Points)

قم بإنشاء ملفات API فارغة في مجلد `app/api/`:

1. `app/api/gemini-analyze/route.ts` 

   - ستستقبل FormData (الملف الصوتي).

   - سترد بـ: { maqam, iqaa, confidence, description }

2. `app/api/claude-generate/route.ts`

   - ستستقبل: { maqam, iqaa, bpm, instruments, duration }

   - سترد بـ: { audioUrl, midiFile, metadata }

3. `app/api/claude-effects/route.ts`

   - لتوليد كود مؤثرات صوتية مخصصة بناءً على طلب المستخدم.

## متطلبات الأداء

- يجب أن يكون زمن تحليل الصوت < 3 ثوانٍ.

- دقة تحليل المقامات ≥ 90%.

- زمن توليد المقطوعة < 10 ثوانٍ.

- زمن تصدير الملف النهائي < 5 ثوانٍ.

## تعليمات إضافية

- استخدم مكتبة `ffmpeg.wasm` لمعالجة الصوت في المتصفح.

- ضع تعليمات برمجية واضحة (Comments) بالعربية والإنجليزية.

- أنشئ واجهة API موثقة بـ Swagger/OpenAPI.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://munshid-harmony-studio.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/232cade5-feb3-4284-9853-1cbdef912b8e).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
