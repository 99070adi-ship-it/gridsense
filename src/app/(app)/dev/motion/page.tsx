import { ActionPills } from "@/components/motion/ActionPills";
import { ChapterCard } from "@/components/motion/ChapterCard";
import { CountUp } from "@/components/motion/CountUp";
import { DiveLink } from "@/components/motion/DiveLink";
import { PassCard } from "@/components/motion/PassCard";
import { PeekCard } from "@/components/motion/PeekCard";
import { Stagger } from "@/components/motion/Stagger";

export default function MotionPlayground() {
  return (
    <Stagger className="max-w-md space-y-6">
      <h1 className="font-heading text-2xl font-bold">Motion playground</h1>
      <ChapterCard index={2} total={5} eyebrow="Line" title="Injection Moulding" />
      <PeekCard peek="I follow the thing you hover or focus.">
        <button className="rounded-2xl border border-white/20 px-4 py-2">Hover or focus me</button>
      </PeekCard>
      <DiveLink
        href="/dashboard"
        className="bg-card-cream text-ink inline-block rounded-2xl p-6 font-semibold"
      >
        Dive to the dashboard
      </DiveLink>
      <p className="font-heading text-4xl">
        <CountUp value={1245300} kind="inr" />
      </p>
      <PassCard
        variant="machine"
        id="demo"
        title="Example machine"
        figure="82 kW"
        facts={[{ label: "Fact", value: "Value" }]}
        status={{ tone: "good", label: "Running" }}
        spark={[3, 5, 4, 8, 6, 9]}
      />
      <ActionPills
        actions={[
          { kind: "primary", label: "Primary", href: "/dev/motion" },
          { kind: "ghost", label: "Ghost", href: "/dev/motion" },
          { kind: "ask-ai", label: "Ask AI", prompt: "Tell me a joke about compressors" },
        ]}
      />
    </Stagger>
  );
}
