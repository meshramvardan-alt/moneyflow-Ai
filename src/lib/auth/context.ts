import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Business, Role } from "@/lib/types";
import { fail, friendlyError, type ActionResult } from "@/lib/actions/result";

export const BUSINESS_COOKIE = "mf_business";

export interface Membership {
  business: Business;
  role: Role;
}

export interface AppContext {
  supabase: SupabaseClient;
  user: User;
  profile: { full_name: string | null; email: string | null; phone: string | null };
  memberships: Membership[];
  business: Business;
  role: Role;
  isOwner: boolean;
}

/** Signed-in user (verified with Supabase) or null. */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/**
 * Everything a page needs: verified user, profile, the businesses they belong to (RLS-filtered)
 * and the currently selected business. Redirects to /login when signed out.
 */
export const requireContext = cache(async (): Promise<AppContext> => {
  const user = await getUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const [{ data: profile }, { data: rows, error }] = await Promise.all([
    supabase.from("profiles").select("full_name, email, phone").eq("id", user.id).maybeSingle(),
    supabase
      .from("business_members")
      .select("role, businesses(id, name, type, owner_id, currency, gstin, address)")
      .eq("user_id", user.id),
  ]);
  if (error) throw new Error(error.message);

  const memberships: Membership[] = (rows ?? [])
    .map((r) => {
      const b = Array.isArray(r.businesses) ? r.businesses[0] : r.businesses;
      return b ? { business: b as Business, role: r.role as Role } : null;
    })
    .filter((m): m is Membership => m !== null)
    .sort((a, b) => (a.business.type === b.business.type ? a.business.name.localeCompare(b.business.name) : a.business.type === "business" ? -1 : 1));

  if (memberships.length === 0) {
    throw new Error("Your workspace is not ready yet. Please sign out and sign in again.");
  }

  const wanted = (await cookies()).get(BUSINESS_COOKIE)?.value;
  const current = memberships.find((m) => m.business.id === wanted) ?? memberships[0];

  return {
    supabase,
    user,
    profile: profile ?? { full_name: null, email: user.email ?? null, phone: null },
    memberships,
    business: current.business,
    role: current.role,
    isOwner: current.role === "owner",
  };
});

/** Wrap a server action: authenticates, runs it, and converts errors into friendly messages. */
export async function run(fn: (ctx: AppContext) => Promise<ActionResult>): Promise<ActionResult> {
  try {
    const ctx = await requireContext();
    return await fn(ctx);
  } catch (e) {
    unstable_rethrow(e);
    return fail(friendlyError(e));
  }
}
