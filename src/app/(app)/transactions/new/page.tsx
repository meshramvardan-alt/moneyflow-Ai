import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { getAccounts, getCategories } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { TransactionForm } from "@/components/transaction-form";
import { createTransactionAction } from "@/lib/actions/transactions";

export const metadata: Metadata = { title: "Add transaction" };

export default async function NewTransactionPage() {
  const ctx = await requireContext();
  const [accounts, categories] = await Promise.all([getAccounts(ctx), getCategories(ctx)]);
  const active = accounts.filter((a) => !a.is_archived).map((a) => ({ id: a.account_id, name: a.name }));
  return (
    <>
      <PageHeader title="Add transaction" description={`Recording in ${ctx.business.type === "personal" ? "your personal workspace" : ctx.business.name}`} />
      <Card className="max-w-2xl">
        <CardBody>
          <TransactionForm action={createTransactionAction} accounts={active} categories={categories} today={todayISO()} allowStay />
        </CardBody>
      </Card>
    </>
  );
}
