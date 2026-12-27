/**
 * npm run doctor: makes one real call to each external service and prints pass or
 * fail with the likely fix. Read-only: it changes nothing in any service.
 *
 *   npm run doctor                         check everything
 *   npm run doctor -- --send-email         also send a test email to the first ADMIN_EMAILS address
 *   npm run doctor -- --send-email a@b.c   ...or to the address given
 *   npm run doctor -- --jsearch            also check JSearch (uses 1 request of the monthly quota)
 *
 * The AI checks send no user data: Groq and NIM list models, and NIM answers one
 * fixed one-token prompt to prove the key. Cloudflare embeds one fixed phrase.
 */
import { loadEnvConfig } from "@next/env";
import pg from "pg";
import { NIM_CANDIDATES } from "../src/lib/ai/nim-candidates";
import { DEFAULT_EMBEDDING_MODEL, DEFAULT_GROQ_FALLBACK_MODEL, DEFAULT_GROQ_MODEL, DEFAULT_NIM_MODEL, formatEnvIssues, isNeonPooledUrl, parseEnv, senderAddress } from "../src/lib/env-schema";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

type Status = "PASS" | "WARN" | "FAIL" | "SKIP";
const results: Status[] = [];
const COLOR: Record<Status, string> = { PASS: "\x1b[32m", WARN: "\x1b[33m", FAIL: "\x1b[31m", SKIP: "\x1b[90m" };

function report(status: Status, check: string, detail: string, fix?: string) {
  results.push(status);
  console.log(`${COLOR[status]}${status}\x1b[0m  ${check.padEnd(22)} ${detail}`);
  if (fix) console.log(`      ${" ".repeat(22)} fix: ${fix}`);
}

const e = process.env;
const TIMEOUT = 15_000;
const mask = (email: string) => email.replace(/^(.)[^@]*(@.*)$/, "$1***$2");
const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));

// ── Environment ──────────────────────────────────────────────────────────────
function checkEnv() {
  const r = parseEnv(e);
  if (r.ok) report("PASS", "environment", "all variables valid");
  else report("FAIL", "environment", formatEnvIssues(r.issues).replace(/\n/g, `\n${" ".repeat(30)}`));
}

// ── Neon Postgres ────────────────────────────────────────────────────────────
function pgFix(err: unknown) {
  const code = (err as { code?: string }).code;
  if (code === "ENOTFOUND") return "the host name is wrong; copy the connection string again from the Neon console";
  if (code === "28P01") return "wrong password or role; reset the role password in Neon and copy the new string";
  if (code === "3D000") return "that database does not exist; check the database name at the end of the string";
  if (code === "ETIMEDOUT" || /timeout/i.test(errMsg(err))) return "the connection timed out; check your network, and that the Neon project is not suspended";
  return "copy the connection string again from the Neon console (Connect > Connection string)";
}

async function checkDatabase(name: "DATABASE_URL" | "DATABASE_URL_DIRECT") {
  const url = e[name]?.trim();
  if (!url) {
    report(name === "DATABASE_URL" ? "SKIP" : "WARN", name, name === "DATABASE_URL" ? "not set, so local dev uses embedded PGlite" : "not set, so migrations cannot run against Neon");
    return;
  }
  let host = "?";
  try {
    host = new URL(url).hostname;
  } catch {
    /* parseEnv already reports malformed strings */
  }
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: TIMEOUT, query_timeout: TIMEOUT });
  try {
    const started = Date.now();
    await client.connect();
    const { rows } = await client.query<{ version: string; db: string }>(
      "select current_setting('server_version') as version, current_database() as db",
    );
    const ext = await client.query<{ installed_version: string | null }>(
      "select installed_version from pg_available_extensions where name = 'vector'",
    );
    const ms = Date.now() - started;
    const info = `Postgres ${rows[0]?.version} on ${host}, database ${rows[0]?.db} (${ms} ms)`;
    if (!ext.rows.length) report("FAIL", name, `${info}; pgvector is not available`, "use a Neon Postgres project; pgvector ships with Neon");
    else {
      const vector = ext.rows[0]?.installed_version ? `pgvector ${ext.rows[0].installed_version} enabled` : "pgvector available, not yet enabled (a migration enables it)";
      if (name === "DATABASE_URL" && host.endsWith(".neon.tech") && !isNeonPooledUrl(url)) {
        report("WARN", name, `${info}; ${vector}`, "use Neon's pooled string (host with -pooler) for the app");
      } else report("PASS", name, `${info}; ${vector}`);
    }
  } catch (err) {
    report("FAIL", name, `could not connect to ${host}: ${errMsg(err)}`, pgFix(err));
  } finally {
    await client.end().catch(() => {});
  }
}

// ── Google OAuth ─────────────────────────────────────────────────────────────
async function checkGoogle() {
  const id = e.GOOGLE_CLIENT_ID?.trim();
  const secret = e.GOOGLE_CLIENT_SECRET?.trim();
  if (!id || !secret) {
    report("FAIL", "Google OAuth", "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be set", "create an OAuth client (Web application) in Google Cloud Console > APIs & Services > Credentials");
    return;
  }
  const base = (e.BETTER_AUTH_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
  const redirectUri = `${base}/api/auth/callback/google`;
  try {
    const discovery = (await fetch("https://accounts.google.com/.well-known/openid-configuration", { signal: AbortSignal.timeout(TIMEOUT) }).then((r) => r.json())) as { token_endpoint: string };
    // Exchange a deliberately invalid code: Google checks the client credentials first,
    // so "invalid_grant" proves the id and secret are right, and "invalid_client" that they are not.
    const res = await fetch(discovery.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: "placemetric-doctor-invalid-code", client_id: id, client_secret: secret, redirect_uri: redirectUri }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const body = (await res.json()) as { error?: string; error_description?: string };
    if (body.error === "invalid_grant") {
      report("PASS", "Google OAuth", "client id and secret accepted by Google");
      report("WARN", "Google redirect URI", `can't be checked by API; make sure the client lists ${redirectUri}`, "Google Cloud Console > Credentials > your client > Authorized redirect URIs");
    } else if (body.error === "invalid_client" || body.error === "unauthorized_client") {
      report("FAIL", "Google OAuth", `Google rejected the client: ${body.error_description ?? body.error}`, "copy the client id and secret again from the same OAuth client; a deleted or reset secret also causes this");
    } else if (body.error === "redirect_uri_mismatch") {
      report("FAIL", "Google OAuth", `redirect URI not registered: ${redirectUri}`, "add it under Authorized redirect URIs for this client");
    } else {
      report("WARN", "Google OAuth", `unexpected reply (${res.status}): ${body.error ?? "no error code"} ${body.error_description ?? ""}`.trim());
    }
  } catch (err) {
    report("FAIL", "Google OAuth", `could not reach Google: ${errMsg(err)}`, "check your network connection");
  }
}

// ── Resend ───────────────────────────────────────────────────────────────────
async function resend(path: string, init: RequestInit = {}) {
  const res = await fetch(`https://api.resend.com${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${e.RESEND_API_KEY?.trim()}`, "content-type": "application/json" },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const body = (await res.json().catch(() => ({}))) as { name?: string; message?: string; id?: string; data?: { name: string; status: string }[] };
  return { status: res.status, body };
}

async function checkResend(sendTo: string | null) {
  if (!e.RESEND_API_KEY?.trim()) {
    report("FAIL", "Resend", "RESEND_API_KEY is not set", "create a key at resend.com/api-keys");
    return;
  }
  const from = e.EMAIL_FROM?.trim() ?? "";
  const sender = senderAddress(from);
  const domain = sender?.split("@")[1];
  try {
    const { status, body } = await resend("/domains");
    if (status === 200) {
      report("PASS", "Resend API key", "valid (full access)");
      if (domain && domain !== "resend.dev") {
        const d = body.data?.find((x) => x.name === domain);
        if (!d) report("FAIL", "EMAIL_FROM domain", `${domain} is not added in Resend`, "add and verify it at resend.com/domains, or use onboarding@resend.dev for now");
        else if (d.status !== "verified") report("FAIL", "EMAIL_FROM domain", `${domain} is ${d.status}, not verified`, "finish the DNS records at resend.com/domains");
        else report("PASS", "EMAIL_FROM domain", `${domain} verified`);
      }
    } else if (status === 401 && body.name === "restricted_api_key") {
      report("PASS", "Resend API key", "valid (sending access only)");
    } else {
      report("FAIL", "Resend API key", `rejected (${status}): ${body.message ?? body.name ?? "no message"}`, "create a new key at resend.com/api-keys and paste it without spaces");
      return;
    }
  } catch (err) {
    report("FAIL", "Resend API key", `could not reach Resend: ${errMsg(err)}`, "check your network connection");
    return;
  }
  if (domain === "resend.dev") {
    report("WARN", "EMAIL_FROM", "onboarding@resend.dev only delivers to your Resend account's own address", "verify a domain at resend.com/domains before other users sign up with email");
  }

  if (sendTo === null) {
    report("SKIP", "Resend test email", "not sent; run with --send-email to send one");
    return;
  }
  if (!sendTo) {
    report("FAIL", "Resend test email", "no recipient: pass an address after --send-email or set ADMIN_EMAILS");
    return;
  }
  try {
    const { status, body } = await resend("/emails", {
      method: "POST",
      body: JSON.stringify({
        from,
        to: [sendTo],
        subject: "PlaceMetric doctor: test email",
        text: "This test email was sent by npm run doctor. If you can read it, PlaceMetric can send verification and password-reset emails.",
      }),
    });
    if (status === 200 && body.id) report("PASS", "Resend test email", `sent to ${mask(sendTo)} (id ${body.id}); check that inbox, including spam`);
    else {
      const testingOnly = /only send testing emails/i.test(body.message ?? "");
      report(
        "FAIL",
        "Resend test email",
        `not sent (${status}): ${body.message ?? body.name ?? "no message"}`,
        testingOnly ? "with onboarding@resend.dev, send to the address you signed up to Resend with" : "check EMAIL_FROM and the key's sending permission",
      );
    }
  } catch (err) {
    report("FAIL", "Resend test email", `could not reach Resend: ${errMsg(err)}`, "check your network connection");
  }
}

// ── AI providers ─────────────────────────────────────────────────────────────
type ModelList = { ids: string[] } | { status: number; message: string };

async function listModels(url: string, key: string): Promise<ModelList> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(TIMEOUT) });
  const body = (await res.json().catch(() => ({}))) as { data?: { id: string }[]; error?: { message?: string } | string; detail?: string };
  if (res.ok && Array.isArray(body.data)) return { ids: body.data.map((m) => m.id) };
  const message = typeof body.error === "string" ? body.error : (body.error?.message ?? body.detail ?? "no message");
  return { status: res.status, message };
}

function disabled(provider: string) {
  return e.AI_DISABLED_PROVIDERS?.split(",").map((s) => s.trim().toLowerCase()).includes(provider);
}

async function checkGroq() {
  const key = e.GROQ_API_KEY?.trim();
  const models = [
    { name: "GROQ_MODEL", provider: "groq-primary", id: e.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL },
    { name: "GROQ_FALLBACK_MODEL", provider: "groq-secondary", id: e.GROQ_FALLBACK_MODEL?.trim() || DEFAULT_GROQ_FALLBACK_MODEL },
  ];
  if (!key) {
    report("WARN", "Groq", "GROQ_API_KEY is not set, so the chain skips Groq", "create a key at console.groq.com/keys");
    return;
  }
  try {
    const r = await listModels("https://api.groq.com/openai/v1/models", key);
    if ("ids" in r) {
      for (const { name, provider, id } of models) {
        if (r.ids.includes(id)) report("PASS", name, `key valid; ${id} available${disabled(provider) ? ` (${provider} disabled by AI_DISABLED_PROVIDERS)` : ""}`);
        else report("FAIL", name, `key valid, but ${id} is not in the model list`, `set ${name} to one of the listed models (console.groq.com/docs/models)`);
      }
      if (models[0]!.id === models[1]!.id) report("WARN", "GROQ_FALLBACK_MODEL", "is the same as GROQ_MODEL, so the chain has no second Groq model", "set another model; rate limits are per model");
    } else {
      report("FAIL", "Groq", `rejected (${r.status}): ${r.message}`, r.status === 401 ? "create a new key at console.groq.com/keys and paste it without spaces" : undefined);
    }
  } catch (err) {
    report("FAIL", "Groq", `could not reach Groq: ${errMsg(err)}`, "check your network connection");
  }
}

async function checkNim() {
  const key = e.NVIDIA_API_KEY?.trim();
  const model = e.NIM_MODEL?.trim() || DEFAULT_NIM_MODEL;
  const base = (e.NIM_BASE_URL?.trim() || "https://integrate.api.nvidia.com/v1").replace(/\/$/, "");
  if (!key) {
    report("SKIP", "NVIDIA NIM", "NVIDIA_API_KEY not set (needed only for local tests with invented data; off in production)");
    return;
  }
  let ids: string[];
  try {
    const r = await listModels(`${base}/models`, key);
    if (!("ids" in r)) {
      report("FAIL", "NVIDIA NIM", `model list failed (${r.status}): ${r.message}`, "check NIM_BASE_URL and the key");
      return;
    }
    ids = r.ids;
  } catch (err) {
    report("FAIL", "NVIDIA NIM", `could not reach ${base}: ${errMsg(err)}`, "check your network connection and NIM_BASE_URL");
    return;
  }

  const listed = NIM_CANDIDATES.filter((id) => ids.includes(id));
  const missing = NIM_CANDIDATES.filter((id) => !ids.includes(id));
  if (missing.length) report("WARN", "NIM probe models", `not listed: ${missing.join(", ")}`, "update src/lib/ai/nim-candidates.ts from NIM's model list");
  else report("PASS", "NIM probe models", `all ${listed.length} listed`);
  if (!ids.includes(model)) {
    report("FAIL", "NIM_MODEL", `${model} is not in NIM's model list`, "set NIM_MODEL to a listed id (npm run ai:probe picks one)");
    return;
  }

  // An unknown model returns 404 whatever the key, so the key is proven by calling a real one.
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "user", content: "Reply with OK." }], max_tokens: 1, temperature: 0 }),
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) report("PASS", "NVIDIA NIM key", `valid; ${model} answered${disabled("nim") ? " (NIM disabled by AI_DISABLED_PROVIDERS)" : ""}`);
    else {
      const text = (await res.text().catch(() => "")).slice(0, 200);
      const keyProblem = res.status === 401 || res.status === 403;
      report(keyProblem ? "FAIL" : "WARN", "NVIDIA NIM key", `${model} returned ${res.status}: ${text}`, keyProblem ? "create a new key at build.nvidia.com and paste it without spaces" : undefined);
    }
  } catch (err) {
    report("WARN", "NVIDIA NIM key", `${model} did not answer: ${errMsg(err)}`);
  }
}

// ── Cloudflare Workers AI (embeddings) ───────────────────────────────────────
async function checkEmbeddings() {
  const account = e.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = e.CLOUDFLARE_API_TOKEN?.trim();
  const model = e.EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;
  if (!account || !token) {
    report("SKIP", "Cloudflare embeddings", "CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN not set, so search uses keywords only");
    return;
  }
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      // The models name their input differently.
      body: JSON.stringify(model.includes("embeddinggemma-2") ? { input: ["learn SQL joins"] } : { text: ["learn SQL joins"] }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const body = (await res.json().catch(() => ({}))) as { result?: { data?: (number[] | { embedding: number[] })[] }; errors?: { message: string }[] };
    const first = body.result?.data?.[0];
    const size = (Array.isArray(first) ? first : first?.embedding)?.length;
    if (res.ok && size) report("PASS", "Cloudflare embeddings", `key valid; ${model} answered with ${size} dimensions`);
    else {
      const message = body.errors?.map((x) => x.message).join("; ") || "no message";
      const keyProblem = res.status === 401 || res.status === 403;
      report("FAIL", "Cloudflare embeddings", `${model} returned ${res.status}: ${message}`, keyProblem ? "create a token with only the Workers AI permission, and check the account id" : "check EMBEDDING_MODEL; npm run embed:probe compares models");
    }
  } catch (err) {
    report("FAIL", "Cloudflare embeddings", `could not reach Cloudflare: ${errMsg(err)}`, "check your network connection");
  }
}

// ── JSearch (RapidAPI) ───────────────────────────────────────────────────────
async function checkJsearch(enabled: boolean) {
  const key = e.JSEARCH_API_KEY?.trim();
  if (!enabled) {
    report("SKIP", "JSearch", key ? "not checked; run with --jsearch (uses 1 request of the monthly quota)" : "JSEARCH_API_KEY not set (needed only by the job sync)");
    return;
  }
  if (!key) {
    report("FAIL", "JSearch", "JSEARCH_API_KEY is not set", "subscribe to JSearch's Basic (free) plan on RapidAPI and copy the key");
    return;
  }
  // JSearch retired /search in 2026; /search-v2 returns { data: { jobs, cursor } }.
  const url = new URL("https://jsearch.p.rapidapi.com/search-v2");
  url.search = new URLSearchParams({ query: "software engineer jobs in Bengaluru", page: "1", num_pages: "1", country: "in", date_posted: "week" }).toString();
  try {
    const res = await fetch(url, { headers: { "x-rapidapi-key": key, "x-rapidapi-host": "jsearch.p.rapidapi.com" }, signal: AbortSignal.timeout(30_000) });
    const limit = res.headers.get("x-ratelimit-requests-limit");
    const remaining = res.headers.get("x-ratelimit-requests-remaining");
    const quota = limit ? `quota ${limit} requests a month, ${remaining ?? "?"} left` : "quota headers missing";
    const body = (await res.json().catch(() => ({}))) as { status?: string; data?: unknown[] | { jobs?: unknown[] }; message?: string };
    const jobs = Array.isArray(body.data) ? body.data : body.data?.jobs;
    if (res.ok && Array.isArray(jobs)) report("PASS", "JSearch", `key valid; ${jobs.length} listings for a Bengaluru test query; ${quota}`);
    else if (res.status === 403) report("FAIL", "JSearch", `refused (403): ${body.message ?? "no message"}`, "subscribe this RapidAPI app to JSearch's Basic (free) plan");
    else if (res.status === 429) report("FAIL", "JSearch", `quota or rate limit reached (429); ${quota}`, "wait for the quota to reset; never upgrade to a paid plan");
    else report("FAIL", "JSearch", `unexpected reply (${res.status}): ${body.message ?? "no message"}; ${quota}`);
  } catch (err) {
    report("FAIL", "JSearch", `could not reach RapidAPI: ${errMsg(err)}`, "check your network connection");
  }
}

// ── Run ──────────────────────────────────────────────────────────────────────
async function main() {
  const args = process.argv.slice(2);
  const flag = args.indexOf("--send-email");
  let sendTo: string | null = null;
  if (flag !== -1) {
    const next = args[flag + 1];
    sendTo = next && !next.startsWith("--") ? next : (e.ADMIN_EMAILS?.split(",")[0]?.trim() ?? "");
  }

  console.log("PlaceMetric doctor\n");
  checkEnv();
  await checkDatabase("DATABASE_URL");
  await checkDatabase("DATABASE_URL_DIRECT");
  await checkGoogle();
  await checkResend(sendTo);
  await checkGroq();
  await checkNim();
  await checkEmbeddings();
  await checkJsearch(args.includes("--jsearch"));

  const failed = results.filter((s) => s === "FAIL").length;
  const warned = results.filter((s) => s === "WARN").length;
  console.log(`\n${failed ? `${failed} failed` : "All checks passed"}${warned ? `, ${warned} warning${warned === 1 ? "" : "s"}` : ""}.`);
  process.exit(failed ? 1 : 0);
}

void main();
