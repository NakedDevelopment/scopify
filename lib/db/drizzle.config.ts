import { defineConfig } from "drizzle-kit";
import path from "path";

const generating = process.argv.includes("generate");
const databaseUrl = process.env.DATABASE_URL || "";

if (!databaseUrl && !generating) {
  throw new Error("DATABASE_URL, ensure the database is provisioned");
}

export default defineConfig({
  schema: path.join(__dirname, "./src/schema/index.ts"),
  out: path.join(__dirname, "./migrations"),
  dialect: "postgresql",
  dbCredentials: {
    url: databaseUrl || "postgres://127.0.0.1:5432/scopify_generate_unused",
  },
});
