/**
 * Applies a single SQL migration file against the Supabase Postgres DB.
 * Run: node scripts/db/apply-migration.mts supabase/migrations/20261216000000_init.sql
 * Connects with SUPABASE_DB_URL from .env.local (never the older DIRECT_URL /
 * DATABASE_URL, which may still point at a previous project).
 * The init migration is one transaction for an EMPTY database; running it
 * again fails with "already exists" and changes nothing.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, isAbsolute } from "node:path";
import pg from "pg";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function readEnv(key: string): string | undefined {
  const raw = readFileSync(join(root, ".env.local"), "utf8");
  const line = raw.split("\n").find((l) => l.trim().startsWith(`${key}=`));
  return line?.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
}

function pgConfig() {
  const url = readEnv("SUPABASE_DB_URL");
  if (!url) throw new Error("SUPABASE_DB_URL missing in .env.local");
  const m = url.match(/^postgres(?:ql)?:\/\/([^:]+):(.*)@([^:/?]+)(?::(\d+))?\/([^?]+)/);
  if (!m) throw new Error("Could not parse SUPABASE_DB_URL");
  const [, user, urlPw, host, port, database] = m;
  return {
    user, password: urlPw, host,
    port: port ? Number(port) : 5432, database, ssl: { rejectUnauthorized: false as const },
  };
}

async function main() {
  const rel = process.argv[2];
  if (!rel) throw new Error("Usage: apply-migration.mts <path-to-migration.sql>");
  const path = isAbsolute(rel) ? rel : join(root, rel);
  const ddl = readFileSync(path, "utf8");

  const config = pgConfig();
  console.log(`Target: ${config.user} @ ${config.host}:${config.port}`);
  const client = new pg.Client(config);
  await client.connect();
  try {
    await client.query(ddl);
    console.log(`Applied ${rel}`);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
