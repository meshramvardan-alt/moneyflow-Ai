import Link from "next/link";
import { Badge, Money, Table, Td, Th } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/dates";
import { outstandingOf } from "@/lib/finance";
import type { Invoice } from "@/lib/types";

export function StatusBadge({ status }: { status: Invoice["status"] }) {
  const map = {
    paid: ["green", "Paid"],
    partial: ["amber", "Partly paid"],
    unpaid: ["red", "Unpaid"],
    void: ["neutral", "Void"],
  } as const;
  const [tone, label] = map[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function InvoiceTable({
  invoices,
  partyNames,
  today,
  showParty = true,
}: {
  invoices: Invoice[];
  partyNames: Map<string, string>;
  today: string;
  showParty?: boolean;
}) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>No.</Th><Th>Date</Th>{showParty && <Th>Party</Th>}<Th className="text-right">Total</Th><Th className="text-right">Paid</Th><Th className="text-right">Balance</Th><Th>Status</Th><Th className="text-right"> </Th>
        </tr>
      </thead>
      <tbody>
        {invoices.map((i) => {
          const party = (i.kind === "sale" ? i.customer_id : i.supplier_id) ?? null;
          const isOverdue = i.due_date && i.due_date < today && (i.status === "unpaid" || i.status === "partial");
          return (
            <tr key={i.id} className={i.status === "void" ? "opacity-50" : "hover:bg-slate-50/70"}>
              <Td className="font-medium"><Link className="text-navy-700 hover:underline" href={`/invoices/${i.id}`}>{i.number}</Link></Td>
              <Td className="whitespace-nowrap text-slate-600">{formatDate(i.issue_date)}</Td>
              {showParty && <Td className="text-slate-700">{party ? partyNames.get(party) ?? "—" : i.kind === "sale" ? "Walk-in" : "—"}</Td>}
              <Td className="text-right"><Money paise={i.total_paise} tone="neutral" /></Td>
              <Td className="text-right"><Money paise={i.paid_paise} tone="income" /></Td>
              <Td className="text-right"><Money paise={outstandingOf(i)} tone={outstandingOf(i) > 0 ? "expense" : "neutral"} /></Td>
              <Td>
                <StatusBadge status={i.status} />
                {isOverdue && <Badge tone="red" className="ml-1">Overdue</Badge>}
              </Td>
              <Td className="text-right"><Button asChild variant="secondary" size="sm"><Link href={`/invoices/${i.id}`}>Open</Link></Button></Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
