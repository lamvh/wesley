// supabase-js-shaped client over the in-memory demo DB: from(), rpc(), auth,
// storage. Session = an httpOnly cookie holding the auth user id, read/written
// through the SessionCookie adapter the caller binds to the request.
import { getDb, newId } from "./mock-store";
import { MockQueryBuilder, type MockResult } from "./mock-query-builder";
import { callRpc } from "./mock-rpc-functions";

export const SESSION_COOKIE = "wesley_demo_session";

export interface SessionCookie {
  get(): string | undefined;
  /** null clears the cookie. May be a no-op where cookies are read-only. */
  set(value: string | null): void;
}

const authErr = (message: string) => ({ message, code: "auth_error" });

function publicUser(u: { id: string; email: string; user_metadata?: Record<string, unknown> }) {
  return { id: u.id, email: u.email, user_metadata: u.user_metadata ?? {} };
}

function storageBucket(bucket: string) {
  const files = getDb().files;
  const key = (path: string) => `${bucket}/${path}`;
  return {
    async upload(path: string, file: Blob, opts?: { contentType?: string; upsert?: boolean }) {
      if (files.has(key(path)) && !opts?.upsert) {
        return { data: null, error: { message: "The resource already exists" } };
      }
      const buf = await file.arrayBuffer();
      files.set(key(path), new Blob([buf], { type: opts?.contentType ?? file.type }));
      return { data: { path }, error: null };
    },
    async remove(paths: string[]) {
      for (const p of paths) files.delete(key(p));
      return { data: paths.map((name) => ({ name })), error: null };
    },
    // No file server in the demo: hand back a data: URL of the stored bytes.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- signature parity with supabase-js
    async createSignedUrl(path: string, _expiresIn: number) {
      const blob = files.get(key(path));
      if (!(blob instanceof Blob)) return { data: null, error: { message: "Object not found" } };
      const b64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
      return { data: { signedUrl: `data:${blob.type || "application/octet-stream"};base64,${b64}` }, error: null };
    },
  };
}

export function createMockClient(session: SessionCookie) {
  const db = getDb();
  const currentUser = () => {
    const id = session.get();
    return id ? db.authUsers.find((u) => u.id === id) ?? null : null;
  };

  return {
    from: (table: string) => new MockQueryBuilder(table),
    rpc: async (name: string, params?: Record<string, unknown>): Promise<MockResult> => callRpc(name, params),
    storage: { from: storageBucket },
    auth: {
      async getUser() {
        const u = currentUser();
        return { data: { user: u ? publicUser(u) : null }, error: u ? null : authErr("not signed in") };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const u = db.authUsers.find((x) => x.email.toLowerCase() === email.toLowerCase());
        if (!u || u.password !== password) {
          return { data: { user: null }, error: authErr("Invalid login credentials") };
        }
        session.set(u.id);
        return { data: { user: publicUser(u) }, error: null };
      },
      async signOut() {
        session.set(null);
        return { error: null };
      },
      admin: {
        async createUser(attrs: { email: string; password: string; email_confirm?: boolean; user_metadata?: Record<string, unknown> }) {
          if (db.authUsers.some((u) => u.email.toLowerCase() === attrs.email.toLowerCase())) {
            return { data: { user: null }, error: authErr("A user with this email already exists") };
          }
          const u = { id: newId(), email: attrs.email, password: attrs.password, user_metadata: attrs.user_metadata };
          db.authUsers.push(u);
          return { data: { user: publicUser(u) }, error: null };
        },
        async updateUserById(id: string, patch: { email?: string; password?: string }) {
          const u = db.authUsers.find((x) => x.id === id);
          if (!u) return { data: { user: null }, error: authErr("User not found") };
          if (patch.email && db.authUsers.some((x) => x !== u && x.email.toLowerCase() === patch.email!.toLowerCase())) {
            return { data: { user: null }, error: authErr("Email already registered") };
          }
          if (patch.email) u.email = patch.email;
          if (patch.password) u.password = patch.password;
          return { data: { user: publicUser(u) }, error: null };
        },
        async deleteUser(id: string) {
          db.authUsers = db.authUsers.filter((u) => u.id !== id);
          return { data: {}, error: null };
        },
      },
    },
  };
}

export type MockClient = ReturnType<typeof createMockClient>;
