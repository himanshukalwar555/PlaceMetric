/**
 * npm run build:ci
 *
 * Builds the app the way CI does, with no secrets, even on a machine that has
 * .env.local, then checks that the built server refuses to serve without them.
 *
 * 1. `next build` with only the OS variables a build needs. Next normally loads
 *    .env.local on its own; __NEXT_PROCESSED_ENV makes it skip the .env files,
 *    and step 0 checks that this still works before trusting the result. (Next still
 *    prints "Environments: .env.local" because it reads the file; it doesn't apply it.)
 * 2. `next start` with the same empty environment must name every missing
 *    production variable (src/instrumentation.ts) and serve no page.
 *
 * Writes to .next like `npm run build`, so don't run it while `npm run dev` is up.
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const NEXT = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
// Kept in step with REQUIRED_IN_PRODUCTION in src/lib/env-schema.ts (checked by tests/build-ci.test.ts).
const REQUIRED = ["DATABASE_URL", "AUTH_SECRET", "BETTER_AUTH_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "EMAIL_FROM"];

const OS_VARS = ["PATH", "Path", "PATHEXT", "SystemRoot", "SYSTEMROOT", "windir", "ComSpec", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "HOMEDRIVE", "HOMEPATH", "CI"];

function emptyEnv(extra = {}) {
  const env = {};
  for (const k of OS_VARS) if (process.env[k] !== undefined) env[k] = process.env[k];
  return { ...env, NEXT_TELEMETRY_DISABLED: "1", __NEXT_PROCESSED_ENV: "true", ...extra };
}

function fail(message) {
  console.error(`\x1b[31mbuild:ci: ${message}\x1b[0m`);
  process.exit(1);
}

// 0. The guard against .env files must actually hold, or a passing build proves nothing.
const probe = spawnSync(
  process.execPath,
  ["-e", `const { loadEnvConfig } = require(${JSON.stringify(require.resolve("@next/env"))}); const { combinedEnv } = loadEnvConfig(process.cwd(), false, { info() {}, error() {} }); console.log(JSON.stringify(${JSON.stringify(REQUIRED)}.filter((k) => combinedEnv[k] !== undefined)));`],
  { env: emptyEnv(), encoding: "utf8" },
);
if (probe.status !== 0) fail(`env probe failed:\n${probe.stderr}`);
const leaked = JSON.parse(probe.stdout.trim());
if (leaked.length) fail(`Next still loads .env files despite __NEXT_PROCESSED_ENV (${leaked.join(", ")}); this check needs a new way to hide them.`);

// 1. Build with no secrets.
console.log("build:ci: next build with an empty environment");
const build = spawnSync(process.execPath, [NEXT, "build"], { env: emptyEnv(), stdio: "inherit" });
if (build.status !== 0) fail("next build failed with an empty environment (see above).");

// 2. The built server must refuse to start and name every missing variable.
console.log("\nbuild:ci: next start with an empty environment must refuse to serve");
const port = String(3900 + Math.floor(Math.random() * 90));
const server = spawn(process.execPath, [NEXT, "start", "-p", port], { env: emptyEnv({ NODE_ENV: "production" }) });
let output = "";
server.stdout.on("data", (d) => (output += d));
server.stderr.on("data", (d) => (output += d));
const exited = new Promise((resolve) => server.on("exit", (code) => resolve(code)));

// Next 15 keeps the process up when register() throws, and then fails every
// request with that error. Either outcome (exit, or no page served) is a refusal.
const PROBES = ["/api/health", "/privacy"]; // a dynamic route and a prerendered page
const deadline = Date.now() + 60_000;
let statuses = null;
let exitCode;
while (Date.now() < deadline) {
  exitCode = await Promise.race([exited, new Promise((r) => setTimeout(() => r(undefined), 1000))]);
  if (exitCode !== undefined) break;
  if (/Ready in|started server|Local:/i.test(output)) {
    statuses = {};
    for (const p of PROBES) statuses[p] = await fetch(`http://127.0.0.1:${port}${p}`).then((r) => r.status, (e) => `error: ${e.message}`);
    break;
  }
}
server.kill();
await Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]);

// The error repeats for every request; show the first report only.
const first = output.indexOf("Invalid environment configuration");
console.log(first === -1 ? output : output.slice(Math.max(0, output.lastIndexOf("\n", first)), output.indexOf("    at ", first)).trimEnd());
if (statuses === null && exitCode === undefined) fail("the server neither started nor exited within 60 s.");
const missing = REQUIRED.filter((name) => !output.includes(`${name} is required in production`));
if (missing.length) fail(`the server's startup error did not name: ${missing.join(", ")}`);
const served = Object.entries(statuses ?? {}).filter(([, status]) => status === 200).map(([p]) => p);
if (served.length) fail(`the server served ${served.join(", ")} with 200 despite missing production variables.`);
const how = statuses ? Object.entries(statuses).map(([p, st]) => `${p} ${st}`).join(", ") : `exited with code ${exitCode}`;
console.log(`\nbuild:ci: OK. The build needs no secrets, and the server refused to serve (${how}), naming all ${REQUIRED.length} missing variables.`);
