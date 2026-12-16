import { cache } from "react";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

type Database = ReturnType<typeof drizzle>;

const getDatabase = cache((): Database => {
  const localUrl = process.env.DATABASE_URL;
  let connectionString = localUrl;
  let maxUses = 10;

  if (!connectionString) {
    const { env } = getCloudflareContext();
    connectionString = (env as { HYPERDRIVE: { connectionString: string } }).HYPERDRIVE.connectionString;
    maxUses = 1;
  }

  if (!connectionString) throw new Error("A database connection is required");

  const pool = new Pool({ connectionString, maxUses });
  return drizzle(pool);
});

export const db = new Proxy({} as Database, {
  get(_target, property) {
    const instance = getDatabase();
    const value = Reflect.get(instance, property, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
