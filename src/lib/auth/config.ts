import "server-only";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import Resend from "next-auth/providers/resend";
import { getDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { edgeConfig } from "./edge";

export const DEMO_EMAIL = "demo@shakti.example";

export const authOptions = () => ({
  demo: process.env.DEMO_LOGIN !== "off",
  google: Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET),
  email: Boolean(process.env.AUTH_RESEND_KEY),
});

/** Only people an admin has already added to an organisation may sign in. */
async function isMember(email: string) {
  const rows = await getDb()
    .select({ id: schema.users.id })
    .from(schema.users)
    .innerJoin(schema.memberships, eq(schema.memberships.userId, schema.users.id))
    .where(eq(schema.users.email, email.toLowerCase()))
    .limit(1);
  return rows.length > 0;
}

// Lazy, so building the app never opens a database connection.
export const { handlers, auth, signIn, signOut } = NextAuth(() => {
  const options = authOptions();
  const providers: Provider[] = [];
  // Google verifies addresses, so linking to a pre-invited user by email is safe.
  if (options.google) providers.push(Google({ allowDangerousEmailAccountLinking: true }));
  if (options.email) {
    providers.push(
      Resend({
        apiKey: process.env.AUTH_RESEND_KEY,
        from: process.env.AUTH_EMAIL_FROM ?? "onboarding@resend.dev",
      }),
    );
  }
  if (options.demo) {
    providers.push(
      Credentials({
        id: "demo",
        credentials: {},
        // Takes no input: it can only ever become the seeded demo manager.
        async authorize() {
          const [user] = await getDb().select().from(schema.users).where(eq(schema.users.email, DEMO_EMAIL));
          return user ? { id: user.id, email: user.email, name: user.name } : null;
        },
      }),
    );
  }

  return {
    ...edgeConfig,
    providers,
    adapter: DrizzleAdapter(getDb() as unknown as PgDatabase<PgQueryResultHKT, Record<string, never>>, {
      usersTable: schema.users as never,
      accountsTable: schema.accounts as never,
      sessionsTable: schema.sessions as never,
      verificationTokensTable: schema.verificationTokens as never,
    }),
    callbacks: {
      async signIn({ user }) {
        return Boolean(user.email) && (await isMember(user.email!));
      },
      jwt({ token, user }) {
        if (user?.id) token.userId = user.id;
        return token;
      },
      session({ session, token }) {
        session.user.id = token.userId as string;
        return session;
      },
    },
  };
});
