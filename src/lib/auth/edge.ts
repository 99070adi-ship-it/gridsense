/** The part of the auth config that runs in middleware: no database. */
import type { NextAuthConfig } from "next-auth";

export const edgeConfig = {
  providers: [],
  session: { strategy: "jwt" },
  pages: { signIn: "/sign-in", error: "/sign-in" },
  trustHost: true,
} satisfies NextAuthConfig;
