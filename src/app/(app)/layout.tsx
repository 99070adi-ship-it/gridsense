import { Suspense } from "react";
import { Sidebar } from "@/components/app/Sidebar";
import { ChatDock } from "@/components/chat/ChatDock";
import { MachineOpener } from "@/components/machine/MachineOpener";
import { OrgSwitcher } from "@/components/app/OrgSwitcher";
import { signOutAction } from "@/lib/auth/actions";
import { can } from "@/lib/auth/permissions";
import { requireContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireContext();
  const items = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/machines", label: "Machines" },
    { href: "/production", label: "Production" },
    { href: "/costs", label: "Costs" },
    { href: "/customers", label: "Customers" },
    { href: "/alerts", label: "Alerts" },
    ...(can(ctx.role, "uploads:manage") ? [{ href: "/uploads", label: "Uploads" }] : []),
    { href: "/chat", label: "Analyst" },
    { href: "/settings", label: "Settings" },
  ];
  return (
    <div className="bg-night text-card-cream min-h-screen lg:flex">
      <aside className="border-white/10 p-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:flex-col lg:border-r">
        <p className="font-heading mb-3 text-xl font-bold">GridSense</p>
        <OrgSwitcher current={ctx.orgId} orgs={ctx.memberships.map((m) => ({ id: m.orgId, name: m.name }))} />
        <Sidebar items={items} />
        <form action={signOutAction} className="mt-3 text-xs opacity-70 lg:mt-auto">
          <p className="mb-1">
            {ctx.userName} · {ctx.role}
          </p>
          <button className="underline underline-offset-4">Sign out</button>
        </form>
      </aside>
      <main className="min-w-0 flex-1 p-4 pb-24 lg:p-6 lg:pb-24">{children}</main>
      <MachineOpener />
      <Suspense>
        <ChatDock />
      </Suspense>
    </div>
  );
}
