/** First gate only. Every page and route also checks membership server-side. */
import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { edgeConfig } from "@/lib/auth/edge";

const { auth } = NextAuth(edgeConfig);

export default auth((req) => {
  if (req.auth) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/sign-in", req.url));
});

export const config = {
  matcher: [
    "/(dashboard|machines|production|costs|customers|chat|uploads|alerts|settings|dev)/:path*",
    "/api/((?!auth|ingest|cron).*)",
  ],
};
