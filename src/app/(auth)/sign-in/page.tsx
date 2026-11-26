import { SignInPanel } from "@/components/marketing/SignInPanel";
import { authOptions } from "@/lib/auth/config";

export const dynamic = "force-dynamic";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const { sent, error } = await searchParams;
  const message = sent
    ? "If that address has access, a sign-in link is on its way."
    : error
      ? "That sign-in did not work. Ask your admin to add your email, then try again."
      : undefined;
  return (
    <main className="bg-night flex min-h-screen items-center justify-center p-4">
      <SignInPanel options={authOptions()} message={message} />
    </main>
  );
}
