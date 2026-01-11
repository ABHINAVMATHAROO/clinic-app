import { writeSmokeTest, readSmokeTest } from "./db.js";
import { bootstrapModule2Schema } from "./bootstrap.js";

export async function runSmokeTest() {
  // NEW: create Module 2 schema docs (idempotent via merge:true)
  const bootstrap = await bootstrapModule2Schema();

  // Existing smoke test
  const id = await writeSmokeTest();
  const rows = await readSmokeTest();

  return { bootstrap, wroteId: id, rowsCount: rows.length, rows };
}
