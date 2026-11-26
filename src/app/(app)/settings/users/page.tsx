import { asc, eq } from "drizzle-orm";
import { Notice } from "@/components/app/Notice";
import { Card } from "@/components/app/ui";
import { requireContext } from "@/lib/auth/session";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";
import type { SearchParams } from "@/lib/filters";
import { addMember, changeMember } from "../actions";

const field = "border-ink/20 rounded-xl border bg-white px-3 py-2";

export default async function Users({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const app = await requireContext("users:manage");
  const members = await withOrg(app.orgId, (tx) =>
    tx
      .select({ userId: s.users.id, email: s.users.email, name: s.users.name, role: s.memberships.role })
      .from(s.memberships)
      .innerJoin(s.users, eq(s.users.id, s.memberships.userId))
      .orderBy(asc(s.users.email)),
  );
  return (
    <>
      <Notice params={await searchParams} />
      <Card>
        <h2 className="font-heading font-bold">Members</h2>
        <ul className="divide-ink/10 mt-2 divide-y text-sm">
          {members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {m.name ?? m.email} <span className="text-ink/60">{m.email}</span>
              </span>
              <form action={changeMember} className="flex gap-2">
                <input type="hidden" name="userId" value={m.userId} />
                <select
                  name="role"
                  aria-label={`Role for ${m.email}`}
                  defaultValue={m.role}
                  className={field}
                >
                  {s.ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                  <option value="remove">remove</option>
                </select>
                <button className="border-ink/25 rounded-full border px-4">Apply</button>
              </form>
            </li>
          ))}
        </ul>
        <form action={addMember} className="mt-4 flex flex-wrap gap-2 text-sm">
          <input
            name="email"
            type="email"
            required
            placeholder="name@company.com"
            aria-label="Email"
            className={field}
          />
          <select name="role" aria-label="Role" defaultValue="viewer" className={field}>
            {s.ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button className="bg-signal rounded-full px-5 py-2 font-semibold">Add member</button>
        </form>
        <p className="text-ink/60 mt-2 text-xs">
          Adding someone does not email them. Tell them to sign in with this address.
        </p>
      </Card>
    </>
  );
}
