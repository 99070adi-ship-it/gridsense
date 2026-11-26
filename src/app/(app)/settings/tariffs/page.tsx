import { eq } from "drizzle-orm";
import { Notice } from "@/components/app/Notice";
import { Card } from "@/components/app/ui";
import { can } from "@/lib/auth/permissions";
import { requireContext } from "@/lib/auth/session";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";
import type { SearchParams } from "@/lib/filters";
import { saveTariff } from "../actions";

const field = "border-ink/20 w-full rounded-xl border bg-white px-3 py-1.5 disabled:bg-ink/5";

export default async function Tariffs({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const app = await requireContext("tariffs:read");
  const found = await withOrg(app.orgId, (tx) =>
    tx
      .select({ tariff: s.tariffs, plant: s.plants.name })
      .from(s.tariffs)
      .innerJoin(s.plants, eq(s.plants.id, s.tariffs.plantId)),
  );
  const editable = can(app.role, "tariffs:edit");
  return (
    <>
      <Notice params={await searchParams} />
      <p className="mb-3 text-sm opacity-70">
        {editable
          ? "Saving applies to all history for that plant."
          : "Read only: an admin can change tariffs."}{" "}
        These are sample values; check them against your utility bill.
      </p>
      <div className="grid gap-3 xl:grid-cols-2">
        {found.map(({ tariff, plant }) => (
          <Card key={tariff.id}>
            <h2 className="font-heading font-bold">
              {plant} · {tariff.name}
            </h2>
            <form action={saveTariff}>
              <fieldset disabled={!editable} className="mt-2 space-y-3 text-sm">
                <input type="hidden" name="id" value={tariff.id} />
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["energyRate", "Energy rate ₹/kWh"],
                      ["demandCharge", "Demand charge ₹/kVA"],
                      ["contractDemandKva", "Contract demand kVA"],
                      ["fixedMonthly", "Fixed ₹/month"],
                    ] as const
                  ).map(([name, label]) => (
                    <label key={name}>
                      {label}
                      <input
                        name={name}
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        defaultValue={tariff[name]}
                        className={field}
                      />
                    </label>
                  ))}
                </div>
                <div>
                  <p className="font-semibold">Time-of-day slabs</p>
                  <p className="text-ink/60 text-xs">
                    Whole hours. A slab may cross midnight. Leave a row empty to remove it.
                  </p>
                  {Array.from({ length: 6 }, (_, i) => {
                    const slab = tariff.todSlabs[i];
                    return (
                      <div key={i} className="mt-1 grid grid-cols-3 gap-2">
                        <input
                          name={`from${i}`}
                          type="time"
                          step={3600}
                          aria-label={`Slab ${i + 1} from`}
                          defaultValue={slab?.from}
                          className={field}
                        />
                        <input
                          name={`to${i}`}
                          type="time"
                          step={3600}
                          aria-label={`Slab ${i + 1} to`}
                          defaultValue={slab?.to}
                          className={field}
                        />
                        <input
                          name={`mult${i}`}
                          type="number"
                          step="0.01"
                          min="0"
                          max="5"
                          placeholder="×"
                          aria-label={`Slab ${i + 1} multiplier`}
                          defaultValue={slab?.multiplier}
                          className={field}
                        />
                      </div>
                    );
                  })}
                </div>
                {editable && (
                  <button className="bg-signal rounded-full px-5 py-2 font-semibold">Save tariff</button>
                )}
              </fieldset>
            </form>
          </Card>
        ))}
      </div>
    </>
  );
}
