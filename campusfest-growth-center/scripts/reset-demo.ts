/** Restore the WORKING copy (SQLite or Supabase, per DATABASE_URL) from data/seed/baseline.json. */
import { getStore, resetWorking } from "../src/lib/store";

(async () => {
  const s = await getStore();
  await resetWorking(s);
  console.log(`Working copy restored from baseline (${s.dialect}).`);
  process.exit(0);
})();
