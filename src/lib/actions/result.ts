import type { ZodType } from "zod";

export type ActionResult =
  | { ok: true; message?: string; id?: string }
  | { ok: false; error: string };

export const ok = (message?: string, id?: string): ActionResult => ({ ok: true, message, id });
export const fail = (error: string): ActionResult => ({ ok: false, error });

/** Turn database / auth errors into messages a shop owner can understand. */
export function friendlyError(err: unknown): string {
  const msg =
    typeof err === "object" && err && "message" in err ? String((err as { message: unknown }).message) : String(err);
  if (/row-level security/i.test(msg)) return "You do not have permission to do that.";
  if (/not authorized|42501/i.test(msg)) return "You do not have permission to do that.";
  if (/duplicate key|unique constraint/i.test(msg)) return "That already exists.";
  if (/violates foreign key/i.test(msg)) return "This record is still in use by other records, so it cannot be removed.";
  if (/stock_nonnegative/i.test(msg)) return "Not enough stock available.";
  // messages raised on purpose by our SQL functions are already readable
  return msg.replace(/^error:\s*/i, "");
}

/** Validate FormData with a Zod schema; returns data or a readable error. */
export function parseForm<T>(schema: ZodType<T>, formData: FormData): { data: T } | { error: string } {
  const raw: Record<string, unknown> = {};
  for (const [k, v] of formData.entries()) {
    if (k.startsWith("$ACTION")) continue;
    raw[k] = typeof v === "string" ? v : "";
  }
  const res = schema.safeParse(raw);
  if (res.success) return { data: res.data };
  const first = res.error.issues[0];
  const field = first.path.length ? String(first.path[0]).replace(/_/g, " ") : "";
  return { error: field ? `${capitalize(field)}: ${first.message}` : first.message };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
