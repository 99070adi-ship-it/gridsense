import { Card, PageHeader } from "@/components/app/ui";
import { ChartRenderer } from "@/components/charts/ChartRenderer";
import { DiveLink } from "@/components/motion/DiveLink";
import { PeekCard } from "@/components/motion/PeekCard";
import { customerDirectory, queryCrm } from "@/lib/analytics/crm";
import { pageData } from "@/lib/analytics/server";
import { format } from "@/lib/format";

export default async function Customers() {
  const { data } = await pageData(async (tx, ctx) => ({
    customers: await customerDirectory(tx),
    months: await queryCrm(tx, ctx, { groupBy: "month" }),
    products: await queryCrm(tx, ctx, { groupBy: "product" }),
  }));
  const { customers, months, products } = data;
  const max = Math.max(...customers.map((c) => c.revenueInr), 1);
  const industries = [...new Set(customers.map((c) => c.industry))].sort();

  return (
    <>
      <PageHeader title="Customers" note={`${customers.length} customers · tile size shows order value`} />
      {customers.length === 0 && (
        <p className="text-sm opacity-70">No customers yet. Import a CRM file from Uploads.</p>
      )}
      {industries.map((industry) => (
        <section key={industry} className="mb-4">
          <h2 className="font-heading mb-2 font-bold">{industry}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {customers
              .filter((c) => c.industry === industry)
              .map((c) => {
                const size = 72 + Math.sqrt(c.revenueInr / max) * 72;
                return (
                  <PeekCard
                    key={c.id}
                    peek={
                      <>
                        <p className="font-heading font-bold">{c.name}</p>
                        <p className="text-xs">
                          {c.city} · {c.orders} orders
                        </p>
                        <p className="text-xs">{format(c.revenueInr, "inr")}</p>
                      </>
                    }
                  >
                    <DiveLink
                      href={`/customers/${c.id}`}
                      className="bg-card-cream text-ink flex items-center justify-center rounded-3xl p-2 text-center text-xs font-semibold"
                    >
                      <span
                        className="flex items-center justify-center"
                        style={{ width: size - 16, height: size - 16 }}
                      >
                        {c.name}
                      </span>
                    </DiveLink>
                  </PeekCard>
                );
              })}
          </div>
        </section>
      ))}
      <div className="grid gap-3 xl:grid-cols-2">
        <Card>
          <ChartRenderer
            spec={{
              type: "bar",
              title: "Order value by month",
              x: { key: "key" },
              y: { unit: "₹" },
              series: [{ name: "Order value", key: "revenueInr" }],
              data: months.rows.map((r) => ({ key: r.key, revenueInr: Math.round(r.revenueInr) })),
            }}
          />
        </Card>
        <Card>
          <ChartRenderer
            spec={{
              type: "horizontal_bar",
              title: "Order value by product",
              x: { key: "key" },
              y: { unit: "₹" },
              series: [{ name: "Order value", key: "revenueInr" }],
              data: products.rows.map((r) => ({ key: r.key, revenueInr: Math.round(r.revenueInr) })),
            }}
          />
        </Card>
      </div>
    </>
  );
}
