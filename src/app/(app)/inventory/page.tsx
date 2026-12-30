import Link from "next/link";
import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { requireContext } from "@/lib/auth/context";
import { getProducts } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { lowStock, stockValue } from "@/lib/finance";
import { formatINR } from "@/lib/money";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert, Badge, EmptyState, Money, PageHeader, Panel, StatCard, Table, Td, Th } from "@/components/ui/misc";
import { ActionForm, InlineAction } from "@/components/action-form";
import { ProductFields } from "@/components/product-fields";
import { adjustStockAction, createProductAction, setProductActiveAction } from "@/lib/actions/ops";
import { titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Inventory" };

interface Movement { id: string; product_id: string; type: string; quantity: number; note: string | null; created_at: string }

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireContext();
  if (ctx.business.type !== "business") {
    return (<><PageHeader title="Inventory" /><Alert tone="amber">Inventory belongs to a business workspace. Pick one in the sidebar, or create a business in Settings.</Alert></>);
  }
  const showArchived = sp.show === "all";
  const [all, mvRes] = await Promise.all([
    getProducts(ctx),
    ctx.supabase.from("inventory_movements").select("id, product_id, type, quantity, note, created_at").eq("business_id", ctx.business.id).order("created_at", { ascending: false }).limit(15),
  ]);
  const products = showArchived ? all : all.filter((p) => p.is_active);
  const low = lowStock(all);
  const names = new Map(all.map((p) => [p.id, p.name]));
  const movements = ((mvRes.data ?? []) as unknown as Movement[]).map((m) => ({ ...m, quantity: Number(m.quantity) }));
  const stockable = all.filter((p) => p.is_active && !p.is_service);

  return (
    <>
      <PageHeader title="Inventory" description="Products, services and stock levels. Stock updates automatically with sales and supplier bills." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Active products" value={String(all.filter((p) => p.is_active).length)} />
        <StatCard label="Stock value (at purchase price)" value={formatINR(stockValue(all.filter((p) => p.is_active)))} />
        <StatCard label="Low-stock items" value={String(low.length)} tone={low.length ? "negative" : "neutral"} icon={<AlertTriangle className="h-4 w-4" />} />
      </div>

      {low.length > 0 && (
        <div className="mb-6">
          <Alert tone="amber">
            <p className="font-medium">Running low on {low.length} item{low.length > 1 ? "s" : ""}</p>
            <p className="mt-1">{low.map((p) => `${p.name} (${p.stock_qty} ${p.unit})`).join(", ")}</p>
          </Alert>
        </div>
      )}

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Panel title="Add a product or service" defaultOpen={all.length === 0}>
          <ActionForm action={createProductAction} submitLabel="Add product"><ProductFields /></ActionForm>
        </Panel>
        <Panel title="Adjust stock (damage, recount, returns)">
          <ActionForm action={adjustStockAction} submitLabel="Update stock" className="grid gap-4 sm:grid-cols-2">
            <Field label="Product" className="sm:col-span-2">
              <Select name="product_id" required>{stockable.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.stock_qty} {p.unit})</option>)}</Select>
            </Field>
            <Field label="Change"><Select name="direction" defaultValue="in"><option value="in">Add stock (+)</option><option value="out">Remove stock (−)</option></Select></Field>
            <Field label="Quantity"><Input name="quantity" inputMode="decimal" required placeholder="10" /></Field>
            <Field label="Reason (optional)" className="sm:col-span-2"><Input name="note" maxLength={200} placeholder="Damaged / recount" /></Field>
          </ActionForm>
        </Panel>
      </div>

      {products.length === 0 ? (
        <EmptyState title="No products yet" description="Add the things you sell. Set purchase and selling prices to see your margin." />
      ) : (
        <Card>
          <Table>
            <thead>
              <tr><Th>Product</Th><Th className="text-right">In stock</Th><Th className="text-right">Buy</Th><Th className="text-right">Sell</Th><Th className="text-right">Margin</Th><Th className="text-right">GST</Th><Th>Status</Th><Th className="text-right"> </Th></tr>
            </thead>
            <tbody>
              {products.map((p) => {
                const isLow = lowStock([p]).length > 0;
                const margin = p.selling_price_paise - p.purchase_price_paise;
                return (
                  <tr key={p.id} className={p.is_active ? "hover:bg-slate-50/70" : "opacity-50"}>
                    <Td><Link href={`/inventory/${p.id}`} className="font-medium text-navy-700 hover:underline">{p.name}</Link><div className="text-xs text-slate-500">{p.sku ?? ""}</div></Td>
                    <Td className="num text-right">{p.is_service ? "—" : `${p.stock_qty} ${p.unit}`}</Td>
                    <Td className="text-right"><Money paise={p.purchase_price_paise} tone="neutral" /></Td>
                    <Td className="text-right"><Money paise={p.selling_price_paise} tone="neutral" /></Td>
                    <Td className="text-right"><Money paise={margin} tone={margin >= 0 ? "income" : "expense"} /></Td>
                    <Td className="num text-right text-slate-600">{p.gst_rate}%</Td>
                    <Td>{p.is_service ? <Badge tone="blue">Service</Badge> : isLow ? <Badge tone="red">Low stock</Badge> : <Badge tone="green">OK</Badge>}</Td>
                    <Td className="text-right">
                      <InlineAction variant="ghost" label={p.is_active ? "Archive" : "Restore"} action={setProductActiveAction.bind(null, p.id, !p.is_active)} />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <div className="border-t border-slate-100 px-5 py-3 text-sm">
            <Link className="text-brand-dark hover:underline" href={showArchived ? "/inventory" : "/inventory?show=all"}>{showArchived ? "Hide archived products" : "Show archived products"}</Link>
          </div>
        </Card>
      )}

      <h2 className="mb-3 mt-8 text-lg font-semibold">Recent stock movements</h2>
      <Card>
        {movements.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No stock movements yet.</p>
        ) : (
          <Table>
            <thead><tr><Th>When</Th><Th>Product</Th><Th>Type</Th><Th className="text-right">Change</Th><Th>Note</Th></tr></thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id}>
                  <Td className="whitespace-nowrap text-slate-600">{formatDate(m.created_at.slice(0, 10))}</Td>
                  <Td className="font-medium">{names.get(m.product_id) ?? "—"}</Td>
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
