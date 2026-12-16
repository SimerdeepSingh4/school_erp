import app from "./src/app.js";
import config from "./src/config/config.js";
import { closeMongo, runMongoMigrations } from "./src/config/db.js";

await runMongoMigrations();

const server = app.listen(config.PORT, () => {
  console.log(`Server is running on port ${config.PORT}`);
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, closing HTTP server and database pool...`);

  const forceExitTimer = setTimeout(() => {
    console.error("Forced exit after shutdown timeout.");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close(async (serverErr) => {
    if (serverErr) {
      console.error("Error closing HTTP server:", serverErr.message);
    }
    try {
      await closeMongo();
    } catch (poolErr) {
      console.error("Error closing database connections:", poolErr.message);
    }
    clearTimeout(forceExitTimer);
    process.exit(serverErr ? 1 : 0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
