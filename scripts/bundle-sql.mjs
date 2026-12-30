// Concatenates every migration, in order, into supabase/all_migrations.sql
// so the whole database can be created with a single paste in the Supabase SQL editor.
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(import.meta.dirname, "../supabase/migrations");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const out = files.map((f) => `-- ===== ${f} =====\n${fs.readFileSync(path.join(dir, f), "utf8")}`).join("\n\n");
fs.writeFileSync(path.resolve(dir, "../all_migrations.sql"), out);
console.log(`Bundled ${files.length} migrations into supabase/all_migrations.sql`);
