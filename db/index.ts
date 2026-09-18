import "server-only";

import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { DB_PATH, ensureDataDir } from "@/lib/env";
import * as schema from "./schema";

/**
 * The database connection.
 *
 * Migrations run on first access rather than as a separate deploy step: a
 * self-hoster pulling a new image should never have to exec into the container
 * to run a migrate command. SQLite is a single file, so this is safe and fast.
 */

type Db = ReturnType<typeof drizzle<typeof schema>>;

const globalForDb = globalThis as unknown as {
  __vrackDb?: Db;
  __vrackSqlite?: Database.Database;
};

function createConnection(): Db {
  ensureDataDir();

  const sqlite = new Database(DB_PATH);

  // WAL keeps reads from blocking the config tool's writes, which matters when
  // a kiosk display is polling the public page while the hoster edits a rack.
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("synchronous = NORMAL");

  const db = drizzle(sqlite, { schema });

  migrate(db, {
    migrationsFolder: path.join(process.cwd(), "db", "migrations"),
  });

  globalForDb.__vrackSqlite = sqlite;
  return db;
}

export const db: Db = globalForDb.__vrackDb ?? createConnection();

if (process.env.NODE_ENV !== "production") {
  // Next's dev server re-evaluates modules on change; without this the process
  // would accumulate one open handle to the database per edit.
  globalForDb.__vrackDb = db;
}

export { schema };
export * from "./schema";
