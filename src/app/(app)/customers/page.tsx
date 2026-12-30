import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { PartyListPage } from "@/components/party-pages";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage() {
  const ctx = await requireContext();
  return <PartyListPage ctx={ctx} kind="customer" />;
}
