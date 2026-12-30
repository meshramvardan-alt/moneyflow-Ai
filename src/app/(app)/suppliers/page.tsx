import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { PartyListPage } from "@/components/party-pages";

export const metadata: Metadata = { title: "Suppliers" };

export default async function SuppliersPage() {
  const ctx = await requireContext();
  return <PartyListPage ctx={ctx} kind="supplier" />;
}
