import type { Metadata } from "next";
import { requireContext } from "@/lib/auth/context";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { Badge, PageHeader } from "@/components/ui/misc";
import { ActionForm } from "@/components/action-form";
import { changePasswordAction, updateProfileAction } from "@/lib/actions/auth";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const ctx = await requireContext();
  return (
    <>
      <PageHeader title="Your profile" description={ctx.profile.email ?? undefined} />
      <div className="grid max-w-3xl gap-6">
        <Card>
          <CardHeader title="Personal details" />
          <CardBody>
            <ActionForm action={updateProfileAction} submitLabel="Save profile" resetOnSuccess={false} className="space-y-4">
              <Field label="Full name"><Input name="full_name" required maxLength={100} defaultValue={ctx.profile.full_name ?? ""} /></Field>
              <Field label="Phone (optional)"><Input name="phone" type="tel" maxLength={20} defaultValue={ctx.profile.phone ?? ""} /></Field>
              <Field label="Email" hint="Your sign-in email cannot be changed here."><Input value={ctx.profile.email ?? ""} readOnly disabled /></Field>
            </ActionForm>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Change password" />
          <CardBody>
            <ActionForm action={changePasswordAction} submitLabel="Update password" className="space-y-4">
              <Field label="New password" hint="At least 8 characters."><Input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} /></Field>
              <Field label="Confirm new password"><Input name="confirm" type="password" autoComplete="new-password" required /></Field>
            </ActionForm>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Your workspaces" />
          <CardBody className="pt-3">
            <ul className="divide-y divide-slate-100 text-sm">
              {ctx.memberships.map((m) => (
                <li key={m.business.id} className="flex items-center justify-between py-2.5">
                  <span className="font-medium">{m.business.type === "personal" ? "Personal" : m.business.name}</span>
                  <Badge tone={m.role === "owner" ? "green" : "blue"}>{m.role === "owner" ? "Owner" : "Employee"}</Badge>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
