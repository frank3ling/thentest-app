import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/persistence/schema.pg.ts",
  out: "./drizzle-pg",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ||
      "postgres://postgres:postgres@localhost:55432/thentest",
  },
});
