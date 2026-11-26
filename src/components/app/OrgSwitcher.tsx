"use client";

import { switchOrg } from "@/lib/auth/actions";

export function OrgSwitcher({ current, orgs }: { current: string; orgs: { id: string; name: string }[] }) {
  if (orgs.length < 2) return <p className="mb-3 text-xs opacity-60">{orgs[0]?.name}</p>;
  return (
    <select
      aria-label="Organisation"
      className="bg-night mb-3 w-full rounded-full border border-white/20 px-3 py-1.5 text-sm"
      value={current}
      onChange={(e) => switchOrg(e.target.value)}
    >
      {orgs.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}
