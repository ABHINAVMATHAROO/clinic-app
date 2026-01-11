import { writeSmokeTest, readSmokeTest } from "./db.js";

export async function runSmokeTest() {
  const id = await writeSmokeTest();
  const rows = await readSmokeTest();
  return { wroteId: id, rowsCount: rows.length, rows };
}
