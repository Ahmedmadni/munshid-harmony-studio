import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useShallow } from "zustand/shallow";

import { StatusBar } from "@/components/munshid/StatusBar";
import { StepsWizard } from "@/components/munshid/StepsWizard";
import { SmartListener } from "@/components/munshid/SmartListener";
import { SacredGenerator } from "@/components/munshid/SacredGenerator";
import { RecordingStudio } from "@/components/munshid/RecordingStudio";
import { LyricsArranger } from "@/components/munshid/LyricsArranger";
import { readNasheedProject, saveNasheedProject } from "@/lib/nasheed-project";
import { useMunshid } from "@/lib/munshid-store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "منشد — استوديو الإنشاد الذكي" },
      {
        name: "description",
        content:
          "حلّل لحناً، ولّد مقطوعة شرعية، وسجّل صوتك مع مؤثرات حية في استوديو منشد.",
      },
      { property: "og:title", content: "منشد — استوديو الإنشاد الذكي" },
      {
        property: "og:description",
        content:
          "حلّل لحناً، ولّد مقطوعة شرعية، وسجّل صوتك مع مؤثرات حية في استوديو منشد.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Home,
});

function Home() {
  useEffect(() => {
    const restored = readNasheedProject();
    if (restored) useMunshid.getState().setNasheedProject(restored);
    const unsubscribe = useMunshid.subscribe((next, previous) => {
      if (next.nasheedProject !== previous.nasheedProject) {
        saveNasheedProject(next.nasheedProject);
      }
    });
    return unsubscribe;
  }, []);
  const { step, tahajjud } = useMunshid(
    useShallow((state) => ({ step: state.step, tahajjud: state.tahajjud })),
  );

  const stepPanels = [
    <SmartListener key="listen" />,
    <SacredGenerator key="generate" />,
    <RecordingStudio key="record" />,
  ];

  return (
    <div
      className={
        tahajjud
          ? "bg-arabesque min-h-screen bg-background transition-all duration-500 brightness-75 contrast-[1.05]"
          : "bg-arabesque min-h-screen bg-background transition-all duration-500"
      }
    >
      <StatusBar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-5">
        <section className="mb-8 mt-2 text-center">
          <p className="text-xs font-medium tracking-[0.3em] text-primary/80">
            ✦ مقام · إيقاع · صوت ✦
          </p>
          <h2 className="text-gold-gradient mx-auto mt-3 max-w-2xl font-display text-3xl leading-snug sm:text-4xl">
            سجّل إنشادك وحسّن صوتك
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
            ابدأ بتسجيل صوتك أو استيراد مقطع موجود، ثم حسّن الصوت وأضف المؤثرات والكورال والموسيقى الاختيارية، واستمع للمزيج قبل تصديره.
          </p>
        </section>
        <StepsWizard />
        <LyricsArranger />
        <div className="mt-8">{stepPanels[step] ?? stepPanels[0]}</div>
      </main>
    </div>
  );
}
