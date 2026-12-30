import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { PartyDetailPage } from "@/components/party-pages";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireContext();
  return <PartyDetailPage ctx={ctx} kind="customer" id={id} />;
}
