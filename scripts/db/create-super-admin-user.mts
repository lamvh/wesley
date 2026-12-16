/**
 * Creates the first super_admin login: a Supabase Auth account plus its linked
 * app_users row, from ADMIN_USERNAME / ADMIN_PASSWORD (optional ADMIN_EMAIL,
 * ADMIN_NAME) in .env.local. Run it once, after the init migration. Re-running
 * resets that account's password to ADMIN_PASSWORD and restores its access.
 *
 * Run: node scripts/db/create-super-admin-user.mts
 */
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".env.local"));

function required(key: string): string {
  const value = process.env[key]?.trim();
  if (!value) throw new Error(`${key} missing in .env.local`);
  return value;
}

async function main() {
  const admin = createClient(required("SUPABASE_URL"), required("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false },
  });
  const username = required("ADMIN_USERNAME").toLowerCase();
  const password = required("ADMIN_PASSWORD");
  if (password.length < 8 || password === "demo1234") {
    throw new Error("ADMIN_PASSWORD must be 8+ characters and not the demo default");
  }
  const realEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || null;
  const name = process.env.ADMIN_NAME?.trim() || username;
  // Same rule as syntheticAuthEmail() in src/lib/validation/username.ts.
  const email = realEmail ?? `${username}@no-email.wesley.internal`;

  const existing = await admin.from("app_users").select("auth_id").eq("username", username).maybeSingle();
  if (existing.error) throw existing.error;

  let authId = existing.data?.auth_id as string | null | undefined;
  if (authId) {
    const { error } = await admin.auth.admin.updateUserById(authId, { email, password, email_confirm: true });
    if (error) throw error;
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { name },
    });
    if (error) throw error;
    authId = data.user.id;
  }

  const { error } = await admin.from("app_users").upsert({
    auth_id: authId, username, email: realEmail, name, role_id: "super_admin",
    building_id: "wesley", status: "Active", deleted_at: null,
  }, { onConflict: "username" });
  if (error) {
    // Don't leave a login without an account behind.
    if (!existing.data?.auth_id) await admin.auth.admin.deleteUser(authId);
    throw error;
  }
  console.log(`super_admin "${username}" is ready on ${new URL(required("SUPABASE_URL")).host}`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
