import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { getAccounts, getCategories } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { paiseToInput } from "@/lib/money";
import { Card, CardBody } from "@/components/ui/card";
import { Alert, PageHeader } from "@/components/ui/misc";
import { TransactionForm } from "@/components/transaction-form";
import { updateTransactionAction } from "@/lib/actions/transactions";
import type { Txn } from "@/lib/types";

export const metadata: Metadata = { title: "Edit transaction" };

export default async function EditTransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireContext();

  const { data } = await ctx.supabase
    .from("transactions")
    .select("id, account_id, to_account_id, category_id, type, amount_paise, payment_method, occurred_on, description, notes, payment_record_id")
    .eq("id", id)
    .eq("business_id", ctx.business.id)
    .maybeSingle();
  if (!data) notFound();
  const t = data as unknown as Txn;

  const [accounts, categories] = await Promise.all([getAccounts(ctx), getCategories(ctx)]);
  const active = accounts.filter((a) => !a.is_archived || a.account_id === t.account_id).map((a) => ({ id: a.account_id, name: a.name }));

  return (
    <>
      <PageHeader title="Edit transaction" />
      {t.payment_record_id ? (
        <Alert tone="amber">This entry was created by an invoice payment, so it cannot be edited here.</Alert>
      ) : (
        <Card className="max-w-2xl">
          <CardBody>
            <TransactionForm
              action={updateTransactionAction.bind(null, t.id)}
              accounts={active}
              categories={categories}
              today={todayISO()}
              submitLabel="Save changes"
              initial={{
                type: t.type,
                amount: paiseToInput(Number(t.amount_paise)),
                account_id: t.account_id,
                to_account_id: t.to_account_id,
                category_id: t.category_id,
                payment_method: t.payment_method,
                occurred_on: t.occurred_on,
                description: t.description,
                notes: t.notes,
              }}
            />
          </CardBody>
        </Card>
      )}
    </>
  );
}
