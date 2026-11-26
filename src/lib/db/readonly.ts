import "server-only";
import { createDb, getDb, type DbHandle } from "./client";

const globalForReadonly = globalThis as unknown as { gridsenseReadonly?: DbHandle };

export function getReadonlyDb() {
  const url = process.env.DATABASE_URL_READONLY;
  if (!url) return { db: getDb(), ownLogin: false };
  globalForReadonly.gridsenseReadonly ??= createDb(url);
  return { db: globalForReadonly.gridsenseReadonly.db, ownLogin: true };
}
