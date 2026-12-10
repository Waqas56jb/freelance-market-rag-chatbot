/* npm run seed:test — creates the "test" market with saved pages, made-up freelancers and sample conversations. */
import { pool } from "../src/db.js";
import { seedTestData } from "./test-data.js";

await seedTestData({ log: console.log });
await pool.end();
