"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { z } from "zod";
import { signIn, signOut } from "./config";
import { getContext, ORG_COOKIE } from "./session";

export async function signInDemo() {
  await signIn("demo", { redirectTo: "/dashboard" });
}

export async function signInGoogle() {
  await signIn("google", { redirectTo: "/dashboard" });
}

export async function signInEmail(formData: FormData) {
  const email = z.email().safeParse(
    String(formData.get("email") ?? "")
      .trim()
      .toLowerCase(),
  );
  if (!email.success) redirect("/sign-in?error=email");
  try {
    await signIn("resend", { email: email.data, redirect: false, redirectTo: "/dashboard" });
  } catch (error) {
    // The same answer for unknown addresses, so the form cannot be used to find members.
    if (!(error instanceof AuthError)) throw error;
  }
  redirect("/sign-in?sent=1");
}

export async function signOutAction() {
  await signOut({ redirectTo: "/" });
}

export async function switchOrg(orgId: string) {
  const ctx = await getContext();
  if (!ctx?.memberships.some((m) => m.orgId === orgId)) return;
  (await cookies()).set(ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", secure: true, path: "/" });
  redirect("/dashboard");
}
