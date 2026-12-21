import { spawn } from "node:child_process";

const isWindows = process.platform === "win32";
const npmCmd = isWindows ? "npm.cmd" : "npm";

const services = [
  { name: "backend", script: "dev:backend" },
  { name: "frontend", script: "dev:frontend" },
];

const children = [];
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (!child.killed && child.exitCode === null) {
      if (isWindows && child.pid) {
        spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
          stdio: "ignore",
        });
      } else {
        child.kill("SIGTERM");
      }
    }
  }

  setTimeout(() => process.exit(exitCode), 300).unref();
}

function backendPort() {
  const port = Number.parseInt(process.env.PORT || "3000", 10);
  return Number.isInteger(port) && port > 0 ? port : 3000;
}

async function waitForBackend(child) {
  const url = `http://localhost:${backendPort()}/health`;
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error("Backend exited before its health endpoint became ready.");
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The backend may still be loading environment files or migrations.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Backend did not become ready at ${url} within 60 seconds.`);
}

async function startServices() {
  const backend = services[0];
  const child = spawn(npmCmd, ["run", backend.script], {
    stdio: "inherit",
    shell: isWindows,
  });

  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    const reason = signal ? `signal ${signal}` : `code ${code ?? 1}`;
    console.error(`[${backend.name}] exited (${reason}); stopping dev runner.`);
    shutdown(code && code !== 0 ? code : 1);
  });
  children.push(child);

  await waitForBackend(child);

  const frontend = services[1];
  const frontendChild = spawn(npmCmd, ["run", frontend.script], {
    stdio: "inherit",
    shell: isWindows,
  });

  frontendChild.on("exit", (code, signal) => {
    if (shuttingDown) return;
    const reason = signal ? `signal ${signal}` : `code ${code ?? 1}`;
    console.error(`[${frontend.name}] exited (${reason}); stopping dev runner.`);
    shutdown(code && code !== 0 ? code : 1);
  });
  children.push(frontendChild);
}

startServices().catch((error) => {
  console.error(`[dev] ${error.message}`);
  shutdown(1);
});

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
