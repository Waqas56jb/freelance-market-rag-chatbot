/* npm run cleanup:test — removes the "test" market and every is_test row. Real data is never touched. */
import { pool } from "../src/db.js";
import { cleanupTestData } from "./test-data.js";

await cleanupTestData({ log: console.log });
await pool.end();
