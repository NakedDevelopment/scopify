import pino from "pino";
import { createArchitectApp } from "@workspace/scopify-runtime";

const logger = pino({ name: "scopify-architect" });

const rawPort = process.env.PORT;
if (!rawPort) {
  logger.error("PORT environment variable is required");
  process.exit(1);
}
const port = Number(rawPort);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  logger.error({ rawPort }, "Invalid PORT value");
  process.exit(1);
}

try {
  const app = await createArchitectApp();
  const server = app.listen(port, "0.0.0.0", () => {
    logger.info({ port }, "Scopify architect site listening");
  });
  server.on("error", (err) => {
    logger.error({ err }, "Server error");
    process.exit(1);
  });
} catch (err) {
  logger.error({ err }, "Failed to start Scopify architect site");
  process.exit(1);
}
