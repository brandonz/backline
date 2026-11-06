// Runs the Maestro flows against a real Backline server on one booted
// simulator or emulator: `node run.mjs <android|ios> [extra maestro test args]`.
// The app must already be installed (see scripts/build-*.sh).
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const [platform, ...maestroArgs] = process.argv.slice(2);
// `pnpm e2e:ios -- --udid X` passes the "--" through; Maestro would read it as
// end-of-options and take the next argument as a flow path.
if (maestroArgs[0] === "--") maestroArgs.shift();
if (platform !== "android" && platform !== "ios") {
  console.error("usage: node run.mjs <android|ios> [extra maestro test args]");
  process.exit(2);
}

const port = process.env.E2E_SERVER_PORT ?? "3001";
const serverUrl = `http://127.0.0.1:${port}`;
const appId = process.env.APP_ID ?? "com.backline.app.dev";
const maestro = process.env.MAESTRO_BIN ?? "maestro";
const artifacts = join(here, "artifacts", platform);
const children = new Set();

// Children run in their own process group so cleanup also stops whatever
// pnpm and tsx spawn underneath them.
function start(command, args, options = {}) {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "inherit"], detached: true, ...options });
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}

function cleanup() {
  for (const child of children) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      // Already gone.
    }
  }
}
process.once("exit", cleanup);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => process.exit(130));
}

async function waitForHealth(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${serverUrl}/health`)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Server did not become healthy at ${serverUrl}`);
}

function runFlow(name, env = {}) {
  const output = join(artifacts, name);
  mkdirSync(output, { recursive: true });
  const args = ["test", "--platform", platform, "--format", "junit", "--output", join(output, "report.xml"),
    "--test-output-dir", output, "-e", `APP_ID=${appId}`];
  for (const [key, value] of Object.entries(env)) args.push("-e", `${key}=${value}`);
  args.push(...maestroArgs, join(here, "maestro", `${name}.yaml`));
  console.log(`\n▶ ${name}`);
  return new Promise((resolve, reject) => {
    const child = spawn(maestro, args, { stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${name} failed (exit ${code})`))));
  });
}

function hostParty(startWhenJoined) {
  const helper = start(process.execPath, [join(here, "scripts", "host-party.mjs"), "--url", serverUrl,
    "--start-when-joined", startWhenJoined]);
  return new Promise((resolve, reject) => {
    helper.once("exit", (code) => reject(new Error(`host-party exited early (exit ${code})`)));
    createInterface({ input: helper.stdout }).once("line", (line) => {
      try {
        resolve(JSON.parse(line));
      } catch {
        reject(new Error(`host-party printed unexpected output: ${line}`));
      }
    });
  });
}

const server = start("pnpm", ["--dir", root, "dev:server"], {
  env: {
    ...process.env,
    NODE_ENV: "test",
    HOST: "0.0.0.0",
    PORT: port,
    PARTY_IDLE_TTL_MS: "120000",
    CLEANUP_INTERVAL_MS: "5000",
    LOG_LEVEL: "warn"
  }
});
server.stdout.pipe(process.stdout);

try {
  await Promise.race([
    waitForHealth(120_000),
    new Promise((_, reject) => server.once("exit", (code) => reject(new Error(`Server exited during startup (exit ${code})`))))
  ]);
  await runFlow("create-party");
  await runFlow("resume-party");
  const guestName = "Guest";
  const { code, hostName } = await hostParty(guestName);
  await runFlow("join-party", { PARTY_CODE: code, HOST_NAME: hostName, GUEST_NAME: guestName });
  console.log(`\n✔ All ${platform} flows passed. Reports: ${artifacts}`);
  process.exit(0);
} catch (error) {
  console.error(`\n✖ ${error.message}. Screenshots and logs: ${artifacts}`);
  process.exit(1);
}
