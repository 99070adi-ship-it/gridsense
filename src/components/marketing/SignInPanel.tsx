import { signInDemo, signInEmail, signInGoogle } from "@/lib/auth/actions";

export type SignInOptions = { demo: boolean; google: boolean; email: boolean };

const button =
  "w-full rounded-full px-5 py-3 text-sm font-semibold transition-transform hover:-translate-y-0.5";

/** Used both in the slide-up sheet on the landing page and on /sign-in. */
export function SignInPanel({ options, message }: { options: SignInOptions; message?: string }) {
  return (
    <div className="bg-card-cream text-ink w-full max-w-sm rounded-3xl p-6 shadow-2xl">
      <h2 className="font-heading text-2xl font-bold">Sign in to GridSense</h2>
      {message && (
        <p role="status" className="bg-ink/5 mt-3 rounded-xl p-3 text-sm">
          {message}
        </p>
      )}
      <div className="mt-5 space-y-3">
        {options.demo && (
          <form action={signInDemo}>
            <button className={`${button} bg-signal text-ink`}>Explore demo factory</button>
          </form>
        )}
        {options.email && (
          <form action={signInEmail} className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="email">
              Work email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              className="border-ink/20 w-full rounded-xl border bg-white px-3 py-2"
            />
            <button className={`${button} bg-ink text-card-cream`}>Email me a sign-in link</button>
          </form>
        )}
        {options.google && (
          <form action={signInGoogle}>
            <button className={`${button} border-ink/20 border bg-white`}>Continue with Google</button>
          </form>
        )}
        {!options.demo && !options.email && !options.google && (
          <p className="text-sm">No sign-in method is configured yet.</p>
        )}
      </div>
    </div>
  );
}
