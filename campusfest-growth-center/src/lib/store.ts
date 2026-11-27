/**
 * Persistence. One tiny interface, two adapters:
 *   - Postgres (Supabase) when DATABASE_URL is set  -> used on Vercel
 *   - SQLite file (node:sqlite, no native deps)      -> local default, zero setup
 * Metrics never read aggregates from here: they load rows and compute on read.
 */
import fs from "node:fs";
import path from "node:path";
import { SCHEMA, ALL_TABLES, SOURCE_TABLES, ddl, type TableName, type TableDef } from "./schema";
import { assumptionDefaults } from "./contracts";

type Row = Record<string, unknown>;

export interface Store {
  dialect: "sqlite" | "postgres";
  all<T = Row>(t: TableName): Promise<T[]>;
  get<T = Row>(t: TableName, id: string): Promise<T | null>;
  insertMany(t: TableName, rows: Row[]): Promise<void>;
  update(t: TableName, id: string, patch: Row): Promise<void>;
  remove(t: TableName, id: string): Promise<void>;
  clear(t: TableName): Promise<void>;
}

function clean(t: TableName, row: Row): Row {
  const def: TableDef = SCHEMA[t];
  const out: Row = {};
  for (const [c, ty] of Object.entries(def.cols)) {
    if (!(c in row)) continue;
    const v = row[c];
    if (v === undefined || v === null || v === "") { out[c] = null; continue; }
    out[c] = ty === "text" ? String(v) : Number(v);
  }
  return out;
}

function coerceOut(t: TableName, row: Row): Row {
  const def: TableDef = SCHEMA[t];
  for (const [c, ty] of Object.entries(def.cols)) {
    if (row[c] === undefined) row[c] = null;
    else if (row[c] !== null && ty !== "text") row[c] = Number(row[c]);
  }
  return row;
}

// ---------------------------------------------------------------- SQLite
function sqliteStore(file: string): Store {
  // process.getBuiltinModule keeps bundlers from trying to resolve node:sqlite
  const { DatabaseSync } = (process as unknown as { getBuiltinModule: (m: string) => typeof import("node:sqlite") })
    .getBuiltinModule("node:sqlite");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(ddl("sqlite"));
  const q = (s: string) => `"${s}"`;
  return {
    dialect: "sqlite",
    async all<T>(t: TableName) {
      return db.prepare(`SELECT * FROM ${q(t)}`).all().map((r) => coerceOut(t, { ...(r as Row) })) as T[];
    },
    async get<T>(t: TableName, id: string) {
      const r = db.prepare(`SELECT * FROM ${q(t)} WHERE ${q(SCHEMA[t].pk)} = ?`).get(id);
      return r ? (coerceOut(t, { ...(r as Row) }) as T) : null;
    },
    async insertMany(t, rows) {
      if (!rows.length) return;
      db.exec("BEGIN");
      try {
        for (const raw of rows) {
          const r = clean(t, raw);
          const cols = Object.keys(r);
          db.prepare(`INSERT INTO ${q(t)} (${cols.map(q).join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
            .run(...(cols.map((c) => r[c]) as (string | number | null)[]));
        }
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
    async update(t, id, patch) {
      const r = clean(t, patch);
      delete r[SCHEMA[t].pk];
      const cols = Object.keys(r);
      if (!cols.length) return;
      db.prepare(`UPDATE ${q(t)} SET ${cols.map((c) => `${q(c)} = ?`).join(",")} WHERE ${q(SCHEMA[t].pk)} = ?`)
        .run(...(cols.map((c) => r[c]) as (string | number | null)[]), id);
    },
    async remove(t, id) { db.prepare(`DELETE FROM ${q(t)} WHERE ${q(SCHEMA[t].pk)} = ?`).run(id); },
    async clear(t) { db.exec(`DELETE FROM ${q(t)}`); },
  };
}

// ---------------------------------------------------------------- Postgres
async function postgresStore(url: string): Promise<Store> {
  const postgres = (await import("postgres")).default;
  const sql = postgres(url, { prepare: false, max: 3, idle_timeout: 20 });
  await sql.unsafe(ddl("postgres"));
  const q = (s: string) => `"${s}"`;
  return {
    dialect: "postgres",
    async all<T>(t: TableName) {
      const rows = await sql.unsafe(`SELECT * FROM ${q(t)}`);
      return rows.map((r) => coerceOut(t, { ...(r as Row) })) as T[];
    },
    async get<T>(t: TableName, id: string) {
      const rows = await sql.unsafe(`SELECT * FROM ${q(t)} WHERE ${q(SCHEMA[t].pk)} = $1`, [id]);
      return rows[0] ? (coerceOut(t, { ...(rows[0] as Row) }) as T) : null;
    },
    async insertMany(t, rows) {
      if (!rows.length) return;
      await sql.begin(async (tx) => {
        for (const raw of rows) {
          const r = clean(t, raw);
          const cols = Object.keys(r);
          await tx.unsafe(
            `INSERT INTO ${q(t)} (${cols.map(q).join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")})`,
            cols.map((c) => r[c]) as (string | number | null)[],
          );
        }
      });
    },
    async update(t, id, patch) {
      const r = clean(t, patch);
      delete r[SCHEMA[t].pk];
      const cols = Object.keys(r);
      if (!cols.length) return;
      await sql.unsafe(
        `UPDATE ${q(t)} SET ${cols.map((c, i) => `${q(c)} = $${i + 1}`).join(",")} WHERE ${q(SCHEMA[t].pk)} = $${cols.length + 1}`,
        [...(cols.map((c) => r[c]) as (string | number | null)[]), id],
      );
    },
    async remove(t, id) { await sql.unsafe(`DELETE FROM ${q(t)} WHERE ${q(SCHEMA[t].pk)} = $1`, [id]); },
    async clear(t) { await sql.unsafe(`DELETE FROM ${q(t)}`); },
  };
}

// ---------------------------------------------------------------- baseline + init
export interface Baseline { [table: string]: Row[] }
let baselineCache: Baseline | null = null;
export function loadBaseline(): Baseline {
  if (!baselineCache) {
    const p = path.join(process.cwd(), "data/seed/baseline.json");
    baselineCache = JSON.parse(fs.readFileSync(p, "utf8")) as Baseline;
  }
  return baselineCache;
}

const tableKey: Record<string, string> = {}; // baseline.json keys equal table names

export async function resetWorking(store: Store, opts: { keepExecution?: boolean } = {}) {
  const base = loadBaseline();
  for (const t of SOURCE_TABLES) {
    await store.clear(t);
    await store.insertMany(t, base[tableKey[t] ?? t] ?? []);
  }
  await store.clear("assumptions");
  await store.insertMany("assumptions", assumptionDefaults() as unknown as Row[]);
  if (!opts.keepExecution) {
    for (const t of ["tasks", "payments", "proposals"] as TableName[]) await store.clear(t);
  }
}

const g = globalThis as unknown as { __cfStore?: Promise<Store> };

export function getStore(): Promise<Store> {
  if (!g.__cfStore) {
    g.__cfStore = (async () => {
      const url = process.env.DATABASE_URL;
      const store = url
        ? await postgresStore(url)
        : sqliteStore(process.env.SQLITE_PATH || path.join(process.cwd(), ".data/campusfest.db"));
      const brands = await store.all("brands");
      if (brands.length === 0) await resetWorking(store);
      return store;
    })();
    g.__cfStore.catch(() => { g.__cfStore = undefined; });
  }
  return g.__cfStore;
}

export { ALL_TABLES };
