/**
 * Criterion 6.10. The service-role key must not appear in files the browser
 * downloads. Run after `pnpm build`.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const root = join(".next", "static");
const needles = ["SUPABASE_SERVICE_ROLE_KEY", "service_role"];

async function walk(directory, hits) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(path, hits);
      continue;
    }
    if (!/\.(?:js|css|json|html|txt|map)$/.test(entry.name)) continue;
    const text = await readFile(path, "utf8");
    for (const needle of needles) {
      if (text.includes(needle)) hits.push(`${path} contains ${needle}`);
    }
  }
}

const hits = [];
try {
  await walk(root, hits);
} catch (error) {
  console.error(`Could not read ${root}. Run pnpm build first.`);
  console.error(error);
  process.exit(1);
}

if (hits.length > 0) {
  console.error(hits.join("\n"));
  process.exit(1);
}
