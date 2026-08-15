import { createFileRoute } from "@tanstack/react-router";
import { useShallow } from "zustand/shallow";

import { StatusBar } from "@/components/munshid/StatusBar";
import { StepsWizard } from "@/components/munshid/StepsWizard";
import { SmartListener } from "@/components/munshid/SmartListener";
import { SacredGenerator } from "@/components/munshid/SacredGenerator";
import { RecordingStudio } from "@/components/munshid/RecordingStudio";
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
  const step = useMunshid(useShallow((state) => ({ step: state.step }))).step;

  const stepPanels = [
    <SmartListener key="listen" />,
    <SacredGenerator key="generate" />,
    <RecordingStudio key="record" />,
  ];

  return (
    <div className="min-h-screen bg-background">
      <StatusBar />
      <main className="mx-auto max-w-5xl px-5 py-6">
        <StepsWizard />
        <div className="mt-8">{stepPanels[step] ?? stepPanels[0]}</div>
      </main>
    </div>
  );
}
