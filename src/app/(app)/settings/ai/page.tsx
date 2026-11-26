import { desc } from "drizzle-orm";
import { Notice } from "@/components/app/Notice";
import { Card } from "@/components/app/ui";
import { aiConfigured, chatModelId } from "@/lib/ai/model";
import { requireContext } from "@/lib/auth/session";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";
import type { SearchParams } from "@/lib/filters";
import { saveTone } from "../actions";

export default async function AiSettings({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const app = await requireContext("ai:settings");
  const logs = await withOrg(app.orgId, (tx) =>
    tx.select().from(s.aiToolLogs).orderBy(desc(s.aiToolLogs.createdAt)).limit(30),
  );
  return (
    <>
      <Notice params={await searchParams} />
      <div className="grid gap-3 xl:grid-cols-3">
        <Card>
          <h2 className="font-heading font-bold">Analyst</h2>
          <p className="text-sm">
            {aiConfigured() ? "Switched on." : "Off: add NVIDIA_API_KEY in the deployment's environment."}
            <br />
            Model: <code>{chatModelId()}</code> (set with AI_MODEL)
          </p>
          <form action={saveTone} className="mt-3 space-y-2 text-sm">
            <fieldset>
              <legend className="font-semibold">Tone</legend>
              {(["professional", "balanced", "playful"] as const).map((t) => (
                <label key={t} className="block">
                  <input type="radio" name="tone" value={t} defaultChecked={app.org.aiTone === t} /> {t}
                </label>
              ))}
            </fieldset>
            <button className="bg-signal rounded-full px-5 py-2 font-semibold">Save</button>
          </form>
        </Card>
        <Card className="xl:col-span-2">
          <h2 className="font-heading font-bold">Audit log</h2>
          <ul className="mt-2 max-h-96 space-y-1 overflow-auto text-xs">
            {logs.map((l) => (
              <li key={l.id}>
                {l.createdAt.toLocaleString("en-IN", { timeZone: app.org.timezone })} ·{" "}
                <strong>{l.tool}</strong>
                {l.durationMs != null && ` · ${l.durationMs} ms`}
                {l.error && <span className="text-fault"> · {l.error}</span>}
              </li>
            ))}
            {logs.length === 0 && <li className="text-ink/60">Nothing yet.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
