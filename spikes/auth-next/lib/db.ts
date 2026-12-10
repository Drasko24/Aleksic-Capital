import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

// Lazy: postgres.js se ne spaja dok nema prvog upita, pa `next build` ne traži bazu.
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL nije postavljen");
export const client = postgres(url, { max: 5, connect_timeout: 5 });
export const db = drizzle(client, { schema });
