import { sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Card } from "@/components/app/ui";
import { DataTable } from "@/components/charts/DataTable";
import { ActionPills } from "@/components/motion/ActionPills";
import { ChapterCard } from "@/components/motion/ChapterCard";
import { PassCard } from "@/components/motion/PassCard";
import { TravelNav } from "@/components/motion/TravelNav";
import { rows } from "@/lib/analytics/context";
import { customerDirectory } from "@/lib/analytics/crm";
import { pageData } from "@/lib/analytics/server";
import { uuidParam } from "@/lib/filters";
import { format } from "@/lib/format";

export default async function Customer({ params }: { params: Promise<{ id: string }> }) {
  const id = uuidParam((await params).id);
  if (!id) notFound();
  const { data } = await pageData(async (tx) => ({
    customers: await customerDirectory(tx),
    orders: await rows<{
      ref: string;
      product: string;
      qty: number;
      value: number;
      status: string;
      ordered: string;
      delivered: string | null;
    }>(
      tx,
      sql`select external_id as ref, product_code as product, qty, value_inr::float8 as value, status,
            ordered_on::text as ordered, delivered_on::text as delivered
          from orders where customer_id = ${id}::uuid order by ordered_on desc`,
    ),
  }));
  const index = data.customers.findIndex((c) => c.id === id);
  if (index < 0) notFound();
  const customer = data.customers[index];
  const at = (i: number) => data.customers[(i + data.customers.length) % data.customers.length];
  const link = (i: number) => ({ href: `/customers/${at(i).id}`, label: at(i).name });

  return (
    <TravelNav
      prev={link(index - 1)}
      next={link(index + 1)}
      overview={{ href: "/customers", label: "All customers" }}
    >
      <ChapterCard
        index={index + 1}
        total={data.customers.length}
        eyebrow="Customer"
        title={customer.name}
        subtitle={customer.industry}
      />
      <div className="grid gap-3 xl:grid-cols-3">
        <div className="space-y-3">
          <PassCard
            variant="customer"
            id={customer.industry}
            title={customer.name}
            figure={format(customer.revenueInr, "inr")}
            figureLabel="total order value"
            facts={[
              { label: "City", value: customer.city },
              { label: "Owner", value: customer.owner },
              { label: "Orders", value: customer.orders },
              { label: "Open orders", value: data.orders.filter((o) => o.status === "open").length },
            ]}
          />
          <ActionPills
            actions={[
              {
                kind: "ask-ai",
                label: "Draft email",
                prompt: `Draft a short, friendly check-in email to ${customer.name} about their orders.`,
              },
              { kind: "ghost", label: "Orders timeline", href: "#orders" },
              { kind: "primary", label: "Next customer →", href: `${link(index + 1).href}?dir=next` },
            ]}
          />
        </div>
        <Card className="xl:col-span-2">
          <h2 id="orders" className="font-heading font-bold">
            Orders timeline
          </h2>
          <DataTable
            rows={data.orders}
            columns={[
              { key: "ordered", label: "Ordered" },
              { key: "ref", label: "Order" },
              { key: "product", label: "Product" },
              { key: "qty", label: "Qty", format: "number" },
              { key: "value", label: "Value", format: "inr" },
              { key: "status", label: "Status" },
              { key: "delivered", label: "Delivered" },
            ]}
          />
        </Card>
      </div>
    </TravelNav>
  );
}
