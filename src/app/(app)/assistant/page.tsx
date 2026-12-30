import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { PageHeader } from "@/components/ui/misc";
import { AssistantChat } from "@/components/assistant-chat";

export const metadata: Metadata = { title: "AI assistant" };

export default async function AssistantPage() {
  const ctx = await requireContext();
  const personal = [
    "How much did I spend this month?",
    "What was my most expensive category?",
    "Which expenses increased this month?",
    "How much can I save next month?",
  ];
  const business = [
    "What is my monthly profit?",
    "How much money do customers owe me?",
    "What is my total outstanding supplier payment?",
    "Which products are running low?",
    ...personal.slice(0, 2),
  ];
  return (
    <>
      <PageHeader title="AI financial assistant" description={`Answers use only the data in ${ctx.business.type === "personal" ? "your personal workspace" : ctx.business.name}.`} />
      <AssistantChat suggestions={ctx.business.type === "business" ? business : personal} />
    </>
  );
}
