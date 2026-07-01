import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/persistence/schema.ts",
  out: "./drizzle/sqlite",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.DATABASE_PATH || "./data/invariants.db",
  },
});
