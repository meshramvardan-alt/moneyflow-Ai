import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { getAccounts, getCategories } from "@/lib/data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert, Badge, Money, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { ActionForm, InlineAction } from "@/components/action-form";
import {
  addMemberAction, archiveAccountAction, createAccountAction, createBusinessAction, createCategoryAction, deleteCategoryAction,
  removeMemberAction, updateBusinessAction,
} from "@/lib/actions/business";

export const metadata: Metadata = { title: "Settings" };

interface MemberRow {
  id: string;
  role: "owner" | "employee";
  user_id: string;
  profiles: { full_name: string | null; email: string | null } | { full_name: string | null; email: string | null }[] | null;
}

export default async function SettingsPage() {
  const ctx = await requireContext();
  const [accounts, categories, memRes] = await Promise.all([
    getAccounts(ctx),
    getCategories(ctx),
    ctx.supabase.from("business_members").select("id, role, user_id, profiles(full_name, email)").eq("business_id", ctx.business.id),
  ]);
  const members = ((memRes.data ?? []) as unknown as MemberRow[]).map((m) => ({ ...m, profile: Array.isArray(m.profiles) ? m.profiles[0] : m.profiles }));
  const isBusiness = ctx.business.type === "business";

  return (
    <>
      <PageHeader title="Settings" description={isBusiness ? ctx.business.name : "Personal workspace"} />
      {!ctx.isOwner && <div className="mb-5"><Alert tone="amber">You are an employee in this business. Only the owner can change most settings.</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-2">
        {isBusiness && (
          <Card>
            <CardHeader title="Business details" />
            <CardBody>
              <ActionForm action={updateBusinessAction} submitLabel="Save details" resetOnSuccess={false} className="space-y-4">
                <Field label="Business name"><Input name="name" required maxLength={120} defaultValue={ctx.business.name} disabled={!ctx.isOwner} /></Field>
                <Field label="GSTIN (optional)"><Input name="gstin" maxLength={20} defaultValue={ctx.business.gstin ?? ""} disabled={!ctx.isOwner} /></Field>
                <Field label="Address (optional)"><Input name="address" maxLength={300} defaultValue={ctx.business.address ?? ""} disabled={!ctx.isOwner} /></Field>
              </ActionForm>
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader title="Add another business" description="Run several businesses under one login. Each has completely separate books." />
          <CardBody>
            <ActionForm action={createBusinessAction} submitLabel="Create business" className="space-y-4">
              <Field label="Business name"><Input name="name" required maxLength={120} placeholder="Sharma General Store" /></Field>
              <Field label="GSTIN (optional)"><Input name="gstin" maxLength={20} /></Field>
              <Field label="Address (optional)"><Input name="address" maxLength={300} /></Field>
            </ActionForm>
          </CardBody>
        </Card>

        {isBusiness && (
          <Card className="lg:col-span-2">
            <CardHeader title="Team" description="Owners have full access. Employees can record sales, expenses and stock but cannot delete records or change settings." />
            <CardBody className="pt-3">
              <Table>
                <thead><tr><Th>Name</Th><Th>Email</Th><Th>Role</Th><Th className="text-right"> </Th></tr></thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id}>
                      <Td className="font-medium">{m.profile?.full_name ?? "—"}{m.user_id === ctx.user.id && <span className="ml-2 text-xs text-slate-400">(you)</span>}</Td>
                      <Td className="text-slate-600">{m.profile?.email ?? "—"}</Td>
                      <Td><Badge tone={m.role === "owner" ? "green" : "blue"}>{m.role === "owner" ? "Owner" : "Employee"}</Badge></Td>
                      <Td className="text-right">{ctx.isOwner && m.role !== "owner" && <InlineAction label="Remove" confirmText="Remove this person from the business?" action={removeMemberAction.bind(null, m.id)} />}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              {ctx.isOwner && (
                <ActionForm action={addMemberAction} submitLabel="Add team member" className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
                  <Field label="Their email" hint="They must have registered on MoneyFlow AI first."><Input name="email" type="email" required placeholder="employee@example.com" /></Field>
                  <Field label="Role"><Select name="role" defaultValue="employee"><option value="employee">Employee</option><option value="owner">Owner</option></Select></Field>
                </ActionForm>
              )}
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader title="Accounts" description="Cash, bank accounts, wallets and cards." />
          <CardBody className="pt-3">
            <ul className="divide-y divide-slate-100 text-sm">
              {accounts.map((a) => (
                <li key={a.account_id} className="flex items-center justify-between gap-2 py-2.5">
                  <span className={a.is_archived ? "text-slate-400 line-through" : "font-medium"}>{a.name} <span className="text-xs font-normal text-slate-400">{a.type.replace("_", " ")}</span></span>
                  <span className="flex items-center gap-3">
                    <Money paise={a.balance_paise} />
                    {ctx.isOwner && <InlineAction variant="ghost" label={a.is_archived ? "Restore" : "Archive"} action={archiveAccountAction.bind(null, a.account_id, !a.is_archived)} />}
                  </span>
                </li>
              ))}
            </ul>
            <ActionForm action={createAccountAction} submitLabel="Add account" className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <Field label="Account name"><Input name="name" required maxLength={60} placeholder="HDFC savings" /></Field>
              <Field label="Type"><Select name="type" defaultValue="bank"><option value="cash">Cash</option><option value="bank">Bank</option><option value="wallet">Wallet</option><option value="credit_card">Credit card</option></Select></Field>
              <Field label="Opening balance (₹)" hint="Use a minus sign for money owed, e.g. -5000 on a credit card."><Input name="opening_balance" inputMode="decimal" placeholder="0" /></Field>
            </ActionForm>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Categories" description="Used to group income and spending." />
          <CardBody className="pt-3">
            <div className="grid gap-4 sm:grid-cols-2">
              {(["income", "expense"] as const).map((kind) => (
                <div key={kind}>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{kind}</p>
                  <ul className="space-y-1 text-sm">
                    {categories.filter((c) => c.kind === kind).map((c) => (
                      <li key={c.id} className="flex items-center justify-between rounded-lg px-2 py-1 hover:bg-slate-50">
                        <span>{c.name}{c.is_inventory && <Badge className="ml-2" tone="blue">Stock</Badge>}</span>
                        {ctx.isOwner && !c.is_inventory && <InlineAction variant="ghost" label="×" confirmText={`Delete category "${c.name}"? Past entries become uncategorised.`} action={deleteCategoryAction.bind(null, c.id)} />}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <ActionForm action={createCategoryAction} submitLabel="Add category" className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <Field label="Name"><Input name="name" required maxLength={60} /></Field>
              <Field label="Kind"><Select name="kind" defaultValue="expense"><option value="expense">Expense</option><option value="income">Income</option></Select></Field>
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
