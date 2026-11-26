import { Notice } from "@/components/app/Notice";
import { Card } from "@/components/app/ui";
import { requireContext } from "@/lib/auth/session";
import type { SearchParams } from "@/lib/filters";
import { saveOrg } from "../actions";

const field = "border-ink/20 w-full rounded-xl border bg-white px-3 py-2";

export default async function OrgSettings({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { org } = await requireContext("org:settings");
  return (
    <>
      <Notice params={await searchParams} />
      <Card className="max-w-lg">
        <form action={saveOrg} className="space-y-3 text-sm">
          <label className="block">
            Name
            <input name="name" required defaultValue={org.name} className={field} />
          </label>
          <label className="block">
            Time zone
            <input name="timezone" required defaultValue={org.timezone} className={field} />
          </label>
          <label className="block">
            Currency
            <select name="currency" defaultValue="INR" className={field}>
              <option value="INR">INR (₹)</option>
            </select>
          </label>
          <label className="block">
            Grid emission factor (kg CO₂ per kWh)
            <input
              name="emissionFactor"
              type="number"
              step="0.01"
              min="0"
              max="2"
              defaultValue={org.emissionFactor}
              className={field}
            />
          </label>
          <button className="bg-signal rounded-full px-5 py-2 font-semibold">Save</button>
        </form>
      </Card>
    </>
  );
}
