import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth/context";
import { getProducts } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge, PageHeader, StatCard, Table, Td, Th } from "@/components/ui/misc";
import { ActionForm } from "@/components/action-form";
import { ProductFields } from "@/components/product-fields";
import { updateProductAction } from "@/lib/actions/ops";
import { formatINR } from "@/lib/money";
import { titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Product" };

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireContext();
  const product = (await getProducts(ctx)).find((p) => p.id === id);
  if (!product) notFound();

  const { data } = await ctx.supabase
    .from("inventory_movements")
    .select("id, type, quantity, note, created_at")
    .eq("product_id", id)
    .eq("business_id", ctx.business.id)
    .order("created_at", { ascending: false })
    .limit(30);
  const movements = ((data ?? []) as unknown as { id: string; type: string; quantity: number; note: string | null; created_at: string }[]).map((m) => ({ ...m, quantity: Number(m.quantity) }));

  return (
    <>
      <PageHeader title={product.name} description={product.is_service ? "Service" : `${product.stock_qty} ${product.unit} in stock`} actions={<Button asChild variant="secondary"><Link href="/inventory">Back</Link></Button>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="In stock" value={product.is_service ? "—" : `${product.stock_qty} ${product.unit}`} />
        <StatCard label="Margin per unit" value={formatINR(product.selling_price_paise - product.purchase_price_paise)} tone={product.selling_price_paise >= product.purchase_price_paise ? "positive" : "negative"} />
        <StatCard label="Stock value" value={product.is_service ? "—" : formatINR(Math.round((product.stock_qty * product.purchase_price_paise)))} />
      </div>
      <Card className="mb-6">
        <CardHeader title="Edit details" description="Stock itself changes only through sales, supplier bills and adjustments." />
        <CardBody>
          <ActionForm action={updateProductAction.bind(null, id)} submitLabel="Save changes" resetOnSuccess={false}>
            <ProductFields p={product} />
          </ActionForm>
        </CardBody>
      </Card>
      <h2 className="mb-3 text-lg font-semibold">Stock history</h2>
      <Card>
        {movements.length === 0 ? <p className="p-5 text-sm text-slate-500">No movements yet.</p> : (
          <Table>
            <thead><tr><Th>When</Th><Th>Type</Th><Th className="text-right">Change</Th><Th>Note</Th></tr></thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id}>
                  <Td className="text-slate-600">{formatDate(m.created_at.slice(0, 10))}</Td>
                  <Td><Badge>{titleCase(m.type)}</Badge></Td>
                  <Td className={"num text-right font-semibold " + (m.quantity > 0 ? "text-brand-dark" : "text-danger")}>{m.quantity > 0 ? "+" : ""}{m.quantity}</Td>
                  <Td className="text-slate-500">{m.note ?? ""}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
