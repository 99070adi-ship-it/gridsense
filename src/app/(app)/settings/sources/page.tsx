import Link from "next/link";
import { Card } from "@/components/app/ui";
import { requireContext } from "@/lib/auth/session";

export default async function Sources() {
  await requireContext("sources:manage");
  return (
    <Card className="max-w-xl text-sm">
      <h2 className="font-heading font-bold">Data sources</h2>
      <ul className="mt-2 list-disc space-y-2 pl-5">
        <li>
          <strong>File uploads</strong> (CSV, Excel, JSON, PDF):{" "}
          <Link href="/uploads" className="underline">
            available now
          </Link>
          . CRM data can be imported this way.
        </li>
        <li>
          <strong>Live meters through an edge gateway</strong>: not built yet (phase 2).
        </li>
        <li>
          <strong>Zoho / HubSpot sync</strong>: not built yet (phase 2).
        </li>
      </ul>
    </Card>
  );
}
