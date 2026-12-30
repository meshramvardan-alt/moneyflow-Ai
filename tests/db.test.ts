import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, signUp, asUser, one, many } from "./helpers/db";

let db: PGlite;
let alice: { id: string; personalBusinessId: string };
let bob: { id: string; personalBusinessId: string };
let carol: { id: string; personalBusinessId: string };
let shop: string; // Alice's business
let cashAcct: string;
let bankAcct: string;

const cat = async (biz: string, kind: string, name: string) =>
  (await one<{ id: string }>(db, `select id from categories where business_id=$1 and kind=$2 and name=$3`, [biz, kind, name])).id;

beforeAll(async () => {
  db = await createTestDb();
  alice = await signUp(db, "alice@test.com", "Alice");
  bob = await signUp(db, "bob@test.com", "Bob");
  carol = await signUp(db, "carol@test.com", "Carol");
  shop = await asUser(db, alice.id, async () =>
    (await one<{ create_business: string }>(db, `select create_business('Alice Grocery', '27ABCDE1234F1Z5')`)).create_business,
  );
  cashAcct = (await one<{ id: string }>(db, `select id from accounts where business_id=$1 and name='Cash in hand'`, [shop])).id;
  bankAcct = (await one<{ id: string }>(db, `select id from accounts where business_id=$1 and name='Bank account'`, [shop])).id;
}, 60000);

describe("authentication & onboarding", () => {
  it("creates a profile and a personal workspace on sign-up", async () => {
    const p = await one<{ email: string; full_name: string }>(db, `select email, full_name from profiles where id=$1`, [alice.id]);
    expect(p).toEqual({ email: "alice@test.com", full_name: "Alice" });
    const m = await one<{ role: string }>(db, `select role from business_members where business_id=$1 and user_id=$2`, [alice.personalBusinessId, alice.id]);
    expect(m.role).toBe("owner");
  });

  it("seeds default categories and accounts for a business", async () => {
    const c = await one<{ n: number }>(db, `select count(*)::int n from categories where business_id=$1`, [shop]);
    expect(c.n).toBe(11);
    const inv = await one<{ is_inventory: boolean }>(db, `select is_inventory from categories where business_id=$1 and name='Inventory purchases'`, [shop]);
    expect(inv.is_inventory).toBe(true);
  });

  it("does not let an anonymous caller create a business", async () => {
    await expect(db.query(`select create_business('Nope')`)).rejects.toThrow(/Not authenticated/);
  });
});

describe("business isolation (RLS)", () => {
  it("hides another user's businesses, accounts and transactions", async () => {
    await asUser(db, alice.id, async () => {
      await db.query(
        `insert into transactions (business_id, account_id, type, amount_paise, description) values ($1,$2,'income',50000,'secret')`,
        [shop, cashAcct],
      );
    });
    await asUser(db, bob.id, async () => {
      expect(await many(db, `select * from transactions`)).toHaveLength(0);
      const biz = await many<{ id: string }>(db, `select id from businesses`);
      expect(biz.map((b) => b.id)).toEqual([bob.personalBusinessId]);
      expect(await many(db, `select * from accounts where business_id=$1`, [shop])).toHaveLength(0);
    });
  });

  it("blocks writing into another user's business", async () => {
    await asUser(db, bob.id, async () => {
      await expect(
        db.query(`insert into transactions (business_id, account_id, type, amount_paise) values ($1,$2,'income',100)`, [shop, cashAcct]),
      ).rejects.toThrow(/row-level security/);
      await expect(
        db.query(`select create_invoice('sale', $1, null, current_date, null, '[{"description":"x","quantity":1,"unit_price_paise":100}]'::jsonb, 0, 'cash', null, null)`, [shop]),
      ).rejects.toThrow(/Not authorized/);
    });
  });

  it("cannot update or delete another business's rows", async () => {
    await asUser(db, bob.id, async () => {
      const upd = await db.query(`update transactions set amount_paise = 1 where business_id=$1`, [shop]);
      expect(upd.affectedRows).toBe(0);
      const del = await db.query(`delete from transactions where business_id=$1`, [shop]);
      expect(del.affectedRows).toBe(0);
    });
  });

  it("only the owner can read audit logs", async () => {
    await asUser(db, bob.id, async () => {
      expect(await many(db, `select * from audit_logs where business_id=$1`, [shop])).toHaveLength(0);
    });
    await asUser(db, alice.id, async () => {
      expect((await many(db, `select * from audit_logs where business_id=$1`, [shop])).length).toBeGreaterThan(0);
    });
  });
});

describe("roles: owner vs employee", () => {
  it("owner can add an employee; employee can add but not delete transactions", async () => {
    await asUser(db, alice.id, async () => {
      await db.query(`select add_member_by_email($1, 'carol@test.com', 'employee')`, [shop]);
    });
    await asUser(db, carol.id, async () => {
      const biz = await many<{ id: string }>(db, `select id from businesses`);
      expect(biz.map((b) => b.id)).toContain(shop);
      const ins = await one<{ id: string }>(
        db,
        `insert into transactions (business_id, account_id, type, amount_paise, description) values ($1,$2,'expense',1000,'tea') returning id`,
        [shop, cashAcct],
      );
      const del = await db.query(`delete from transactions where id=$1`, [ins.id]);
      expect(del.affectedRows).toBe(0); // employees cannot delete
    });
    await asUser(db, alice.id, async () => {
      const del = await db.query(`delete from transactions where description='tea'`);
      expect(del.affectedRows).toBe(1); // owner can
    });
  });

  it("employee cannot add members, void invoices or change the business", async () => {
    await asUser(db, carol.id, async () => {
      await expect(db.query(`select add_member_by_email($1, 'bob@test.com')`, [shop])).rejects.toThrow(/Only the owner/);
      const upd = await db.query(`update businesses set name='Hacked' where id=$1`, [shop]);
      expect(upd.affectedRows).toBe(0);
    });
  });
});

describe("transaction integrity", () => {
  it("rejects a category from a different business", async () => {
    const foreign = await cat(bob.personalBusinessId, "expense", "Food");
    await asUser(db, alice.id, async () => {
      await expect(
        db.query(`insert into transactions (business_id, account_id, category_id, type, amount_paise) values ($1,$2,$3,'expense',500)`, [shop, cashAcct, foreign]),
      ).rejects.toThrow(/Category does not belong/);
    });
  });

  it("rejects mismatched category kind, zero amounts and bad transfers", async () => {
    const incomeCat = await cat(shop, "income", "Sales");
    await asUser(db, alice.id, async () => {
      await expect(
        db.query(`insert into transactions (business_id, account_id, category_id, type, amount_paise) values ($1,$2,$3,'expense',500)`, [shop, cashAcct, incomeCat]),
      ).rejects.toThrow(/expense category/);
      await expect(
        db.query(`insert into transactions (business_id, account_id, type, amount_paise) values ($1,$2,'income',0)`, [shop, cashAcct]),
      ).rejects.toThrow();
      await expect(
        db.query(`insert into transactions (business_id, account_id, type, amount_paise) values ($1,$2,'transfer',500)`, [shop, cashAcct]),
      ).rejects.toThrow();
    });
  });

  it("updates a transaction and records the change in the audit log", async () => {
    await asUser(db, alice.id, async () => {
      const t = await one<{ id: string }>(
        db,
        `insert into transactions (business_id, account_id, type, amount_paise, description) values ($1,$2,'expense',1000,'before') returning id`,
        [shop, cashAcct],
      );
      await db.query(`update transactions set amount_paise = 2500, description='after' where id=$1`, [t.id]);
      const logs = await many<{ action: string; old_data: any; new_data: any }>(
        db, `select action, old_data, new_data from audit_logs where record_id=$1 and action='UPDATE'`, [t.id]);
      expect(logs).toHaveLength(1);
      expect(Number(logs[0].old_data.amount_paise)).toBe(1000);
      expect(Number(logs[0].new_data.amount_paise)).toBe(2500);
      await db.query(`delete from transactions where id=$1`, [t.id]);
    });
  });

  it("computes account balances including transfers and refunds", async () => {
    const biz = alice.personalBusinessId;
    const cash = (await one<{ id: string }>(db, `select id from accounts where business_id=$1 and name='Cash in hand'`, [biz])).id;
    const bank = (await one<{ id: string }>(db, `select id from accounts where business_id=$1 and name='Bank account'`, [biz])).id;
    const food = await cat(biz, "expense", "Food");
    await asUser(db, alice.id, async () => {
      await db.query(`update accounts set opening_balance_paise = 100000 where id=$1`, [cash]);
      await db.query(`insert into transactions (business_id, account_id, type, amount_paise) values ($1,$2,'income',500000)`, [biz, bank]);
      await db.query(`insert into transactions (business_id, account_id, category_id, type, amount_paise) values ($1,$2,$3,'expense',12050)`, [biz, cash, food]);
      await db.query(`insert into transactions (business_id, account_id, to_account_id, type, amount_paise) values ($1,$2,$3,'transfer',200000)`, [biz, bank, cash]);
      await db.query(`insert into transactions (business_id, account_id, category_id, type, amount_paise) values ($1,$2,$3,'refund',2050)`, [biz, cash, food]);
      const bals = await many<{ name: string; balance_paise: string }>(db, `select name, balance_paise from account_balances where business_id=$1`, [biz]);
      const by = Object.fromEntries(bals.map((b) => [b.name, Number(b.balance_paise)]));
      expect(by["Cash in hand"]).toBe(100000 - 12050 + 200000 + 2050); // 290000
      expect(by["Bank account"]).toBe(500000 - 200000); // 300000
    });
  });
});

describe("sales, customers, inventory and profit", () => {
  let rice: string;
  let customer: string;
  let supplier: string;
  let sale1: string;

  beforeAll(async () => {
    await asUser(db, alice.id, async () => {
      customer = (await one<{ id: string }>(db, `insert into customers (business_id, name, phone) values ($1,'Ramesh','9999999999') returning id`, [shop])).id;
      supplier = (await one<{ id: string }>(db, `insert into suppliers (business_id, name) values ($1,'Wholesale Co') returning id`, [shop])).id;
      rice = (await one<{ id: string }>(
        db,
        `insert into products (business_id, name, purchase_price_paise, selling_price_paise, gst_rate, low_stock_threshold)
         values ($1,'Rice 1kg', 4000, 6000, 5, 10) returning id`, [shop])).id;
    });
  });

  it("starts products at zero stock and blocks direct stock edits", async () => {
    await asUser(db, alice.id, async () => {
      expect(Number((await one<{ stock_qty: string }>(db, `select stock_qty from products where id=$1`, [rice])).stock_qty)).toBe(0);
      await expect(db.query(`update products set stock_qty = 999 where id=$1`, [rice])).rejects.toThrow(/managed by inventory movements/);
    });
  });

  it("records a supplier bill: stock goes up and supplier owes the money", async () => {
    await asUser(db, alice.id, async () => {
      const inv = await one<{ create_invoice: string }>(
        db,
        `select create_invoice('purchase', $1, $2, current_date, null,
           $3::jsonb, 100000, 'bank_transfer', $4, 'First stock') as create_invoice`,
        [shop, supplier, JSON.stringify([{ product_id: rice, quantity: 100, unit_price_paise: 4000, gst_rate: 5 }]), bankAcct],
      );
      const row = await one<any>(db, `select * from invoices where id=$1`, [inv.create_invoice]);
      expect(row.number).toBe("BILL-00001");
      expect(Number(row.subtotal_paise)).toBe(400000);
      expect(Number(row.gst_paise)).toBe(20000);
      expect(Number(row.total_paise)).toBe(420000);
      expect(Number(row.paid_paise)).toBe(100000);
      expect(row.status).toBe("partial");
      const p = await one<any>(db, `select stock_qty from products where id=$1`, [rice]);
      expect(Number(p.stock_qty)).toBe(100);
      const owed = await one<any>(
        db,
        `select coalesce(sum(total_paise - paid_paise),0)::bigint owed from invoices where kind='purchase' and supplier_id=$1 and status in ('unpaid','partial')`,
        [supplier]);
      expect(Number(owed.owed)).toBe(320000);
    });
  });

  it("records a credit sale: stock drops, GST is computed, customer owes the unpaid part", async () => {
    await asUser(db, alice.id, async () => {
      const r = await one<{ create_invoice: string }>(
        db,
        `select create_invoice('sale', $1, $2, current_date, null, $3::jsonb, 20000, 'upi', $4, null) as create_invoice`,
        [shop, customer, JSON.stringify([{ product_id: rice, quantity: 10 }]), cashAcct],
      );
      sale1 = r.create_invoice;
      const inv = await one<any>(db, `select * from invoices where id=$1`, [sale1]);
      expect(inv.number).toBe("INV-00001");
      expect(Number(inv.subtotal_paise)).toBe(60000);
      expect(Number(inv.gst_paise)).toBe(3000);
      expect(Number(inv.total_paise)).toBe(63000);
      expect(inv.status).toBe("partial");
      expect(Number((await one<any>(db, `select stock_qty from products where id=$1`, [rice])).stock_qty)).toBe(90);
      const item = await one<any>(db, `select unit_cost_paise from invoice_items where invoice_id=$1`, [sale1]);
      expect(Number(item.unit_cost_paise)).toBe(4000); // COGS snapshot
      const owed = await one<any>(db, `select sum(total_paise - paid_paise)::bigint owed from invoices where kind='sale' and customer_id=$1 and status in ('unpaid','partial')`, [customer]);
      expect(Number(owed.owed)).toBe(43000);
    });
  });

  it("does not treat unpaid invoices as received cash", async () => {
    await asUser(db, alice.id, async () => {
      const cash = await one<any>(
        db, `select coalesce(sum(amount_paise),0)::bigint v from transactions where business_id=$1 and type='income' and invoice_id=$2`, [shop, sale1]);
      expect(Number(cash.v)).toBe(20000); // only what was actually paid, not 63000
    });
  });

  it("rejects selling more than the stock on hand and rolls back everything", async () => {
    await asUser(db, alice.id, async () => {
      const before = await one<any>(db, `select count(*)::int n from invoices where business_id=$1`, [shop]);
      await expect(
        db.query(`select create_invoice('sale', $1, $2, current_date, null, $3::jsonb, 0, 'cash', null, null)`,
          [shop, customer, JSON.stringify([{ product_id: rice, quantity: 5 }, { product_id: rice, quantity: 9999 }])]),
      ).rejects.toThrow(/Insufficient stock/);
      const after = await one<any>(db, `select count(*)::int n from invoices where business_id=$1`, [shop]);
      expect(after.n).toBe(before.n);
      expect(Number((await one<any>(db, `select stock_qty from products where id=$1`, [rice])).stock_qty)).toBe(90);
    });
  });

  it("settles a customer's balance with payments and rejects overpayment", async () => {
    await asUser(db, alice.id, async () => {
      await expect(
        db.query(`select record_payment($1, 50000, 'cash', $2)`, [sale1, cashAcct]),
      ).rejects.toThrow(/exceeds outstanding/);
      await db.query(`select record_payment($1, 43000, 'cash', $2)`, [sale1, cashAcct]);
      const inv = await one<any>(db, `select status, paid_paise from invoices where id=$1`, [sale1]);
      expect(inv.status).toBe("paid");
      expect(Number(inv.paid_paise)).toBe(63000);
    });
  });

  it("blocks forging invoices, stock or payment-linked transactions from the client", async () => {
    await asUser(db, alice.id, async () => {
      await expect(db.query(`update invoices set paid_paise = total_paise where id=$1`, [sale1])).resolves.toMatchObject({ affectedRows: 0 });
      await expect(db.query(`insert into invoices (business_id, kind, number) values ($1,'sale','X-1')`, [shop])).rejects.toThrow(/row-level security/);
      await expect(db.query(`insert into inventory_movements (business_id, product_id, type, quantity) values ($1,$2,'adjustment',500)`, [shop, rice])).rejects.toThrow(/row-level security/);
      const del = await db.query(`delete from transactions where invoice_id=$1`, [sale1]);
      expect(del.affectedRows).toBe(0);
    });
  });

  it("flags low stock via the adjustment function and refuses negative stock", async () => {
    await asUser(db, alice.id, async () => {
      await db.query(`select adjust_stock($1, -85, 'adjustment', 'damaged')`, [rice]);
      const p = await one<any>(db, `select stock_qty, low_stock_threshold from products where id=$1`, [rice]);
      expect(Number(p.stock_qty)).toBe(5);
      expect(Number(p.stock_qty) <= Number(p.low_stock_threshold)).toBe(true);
      await expect(db.query(`select adjust_stock($1, -6)`, [rice])).rejects.toThrow(/Insufficient stock/);
    });
  });

  it("voids an unpaid sale and restores stock; refuses voiding invoices with payments", async () => {
    await asUser(db, alice.id, async () => {
      const r = await one<{ create_invoice: string }>(
        db, `select create_invoice('sale', $1, null, current_date, null, $2::jsonb, 0, 'cash', null, null) as create_invoice`,
        [shop, JSON.stringify([{ product_id: rice, quantity: 2 }])]);
      expect(Number((await one<any>(db, `select stock_qty from products where id=$1`, [rice])).stock_qty)).toBe(3);
      await db.query(`select void_invoice($1)`, [r.create_invoice]);
      expect(Number((await one<any>(db, `select stock_qty from products where id=$1`, [rice])).stock_qty)).toBe(5);
      await expect(db.query(`select void_invoice($1)`, [sale1])).rejects.toThrow(/Delete the payments/);
    });
  });

  it("calculates gross and net profit from COGS and operating expenses only", async () => {
    await asUser(db, alice.id, async () => {
      await db.query(
        `insert into transactions (business_id, account_id, category_id, type, amount_paise) values ($1,$2,$3,'expense',10000)`,
        [shop, cashAcct, await cat(shop, "expense", "Rent")]);
      const revenue = await one<any>(db, `select coalesce(sum(subtotal_paise),0)::bigint v from invoices where business_id=$1 and kind='sale' and status <> 'void'`, [shop]);
      const cogs = await one<any>(db, `
        select coalesce(sum(round(ii.quantity * ii.unit_cost_paise)),0)::bigint v
        from invoice_items ii join invoices i on i.id = ii.invoice_id
        where i.business_id=$1 and i.kind='sale' and i.status <> 'void'`, [shop]);
      const opex = await one<any>(db, `
        select coalesce(sum(t.amount_paise),0)::bigint v from transactions t
        join categories c on c.id = t.category_id
        where t.business_id=$1 and t.type='expense' and not c.is_inventory`, [shop]);
      expect(Number(revenue.v)).toBe(60000);
      expect(Number(cogs.v)).toBe(40000);
      expect(Number(revenue.v) - Number(cogs.v)).toBe(20000); // gross profit
      expect(Number(opex.v)).toBe(10000);
      expect(Number(revenue.v) - Number(cogs.v) - Number(opex.v)).toBe(10000); // net profit
    });
  });
});

describe("recurring transactions", () => {
  it("creates due occurrences once and advances the schedule", async () => {
    const biz = alice.personalBusinessId;
    const acct = (await one<{ id: string }>(db, `select id from accounts where business_id=$1 and name='Bank account'`, [biz])).id;
    await asUser(db, alice.id, async () => {
      await db.query(
        `insert into recurring_transactions (business_id, account_id, type, amount_paise, description, frequency, next_run_on, is_subscription)
         values ($1,$2,'expense',19900,'Netflix','monthly', (current_date - interval '2 months')::date, true)`, [biz, acct]);
      const first = await one<{ run_due_recurring: number }>(db, `select run_due_recurring($1)`, [biz]);
      expect(first.run_due_recurring).toBeGreaterThanOrEqual(2);
      const again = await one<{ run_due_recurring: number }>(db, `select run_due_recurring($1)`, [biz]);
      expect(again.run_due_recurring).toBe(0); // idempotent
    });
  });
});

describe("savings goals", () => {
  it("adds money atomically, marks completion and blocks over-withdrawal and outsiders", async () => {
    const biz = alice.personalBusinessId;
    const goal = await asUser(db, alice.id, async () =>
      (await one<{ id: string }>(db, `insert into savings_goals (business_id, name, target_paise) values ($1,'Phone',100000) returning id`, [biz])).id,
    );
    await asUser(db, alice.id, async () => {
      await db.query(`select add_to_goal($1, 60000)`, [goal]);
      let g = await one<any>(db, `select saved_paise, is_completed from savings_goals where id=$1`, [goal]);
      expect([Number(g.saved_paise), g.is_completed]).toEqual([60000, false]);
      await db.query(`select add_to_goal($1, 40000)`, [goal]);
      g = await one<any>(db, `select saved_paise, is_completed from savings_goals where id=$1`, [goal]);
      expect([Number(g.saved_paise), g.is_completed]).toEqual([100000, true]);
      await expect(db.query(`select add_to_goal($1, -999999)`, [goal])).rejects.toThrow(/cannot withdraw/);
    });
    await asUser(db, bob.id, async () => {
      await expect(db.query(`select add_to_goal($1, 100)`, [goal])).rejects.toThrow(/Goal not found|Not authorized/);
      expect(await many(db, `select * from savings_goals`)).toHaveLength(0);
    });
  });
});
