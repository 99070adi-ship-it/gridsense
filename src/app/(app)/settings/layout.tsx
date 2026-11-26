import { Sidebar } from "@/components/app/Sidebar";
import { can } from "@/lib/auth/permissions";
import { requireContext } from "@/lib/auth/session";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { role } = await requireContext();
  const items = [
    ...(can(role, "org:settings") ? [{ href: "/settings/org", label: "Organisation" }] : []),
    ...(can(role, "users:manage") ? [{ href: "/settings/users", label: "Users" }] : []),
    ...(can(role, "tariffs:read") ? [{ href: "/settings/tariffs", label: "Tariffs" }] : []),
    ...(can(role, "sources:manage") ? [{ href: "/settings/sources", label: "Data sources" }] : []),
    ...(can(role, "ai:settings") ? [{ href: "/settings/ai", label: "AI" }] : []),
  ];
  return (
    <>
      <h1 className="font-heading mb-3 text-2xl font-bold">Settings</h1>
      {items.length === 0 ? (
        <p className="text-sm opacity-70">Your role has no settings to change. Ask an admin.</p>
      ) : (
        <div className="mb-4 [&_nav]:!flex-row">
          <Sidebar items={items} />
        </div>
      )}
      {children}
    </>
  );
}
