/** ARCHITECTURE.md §6. Roles are cumulative. */
import type { Role } from "@/lib/db/schema";

const viewer = ["dashboard:read", "chat:use"] as const;
const maintenance = [...viewer, "alerts:manage", "events:manage"] as const;
const manager = [...maintenance, "uploads:manage", "tariffs:read"] as const;
const admin = [
  ...manager,
  "users:manage",
  "sources:manage",
  "tariffs:edit",
  "ai:settings",
  "org:settings",
] as const;

export type Permission = (typeof admin)[number];

const BY_ROLE: Record<Role, readonly Permission[]> = { viewer, maintenance, manager, admin, owner: admin };

export const can = (role: Role, permission: Permission) => BY_ROLE[role].includes(permission);
