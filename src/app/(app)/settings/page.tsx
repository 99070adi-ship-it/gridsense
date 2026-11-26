import { redirect } from "next/navigation";
import { can } from "@/lib/auth/permissions";
import { requireContext } from "@/lib/auth/session";

export default async function Settings() {
  const { role } = await requireContext();
  if (can(role, "org:settings")) redirect("/settings/org");
  if (can(role, "tariffs:read")) redirect("/settings/tariffs");
  return null;
}
