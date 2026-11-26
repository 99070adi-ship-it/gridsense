"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

// No route-level loading.tsx: with one, some production navigations never completed.
function Pending() {
  return useLinkStatus().pending ? (
    <span
      role="status"
      aria-label="Loading"
      className="bg-signal ml-2 inline-block size-2 animate-pulse rounded-full"
    />
  ) : null;
}

export function Sidebar({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto lg:flex-col">
      {items.map((i) => {
        const active = pathname === i.href || pathname.startsWith(`${i.href}/`);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap ${active ? "bg-signal text-ink" : "hover:bg-white/10"}`}
          >
            {i.label}
            <Pending />
          </Link>
        );
      })}
    </nav>
  );
}
