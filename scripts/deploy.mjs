#!/usr/bin/env node
/**
 * Deploy / check for one app, driven by deploy/production.json. Dependency-free (Node 18+). By hand only:
 *   node scripts/deploy.mjs            ensure the Vercel project + settings, disconnect Git, set env vars whose
 *                                      shell variable is present, then `vercel deploy --prod` (idempotent)
 *   node scripts/deploy.mjs check      read-only diff of live state (project settings, domains, env NAMES, Git
 *                                      link, Cloudflare DNS) against the manifest; exit 1 on any difference
 * Needs VERCEL_API_KEY. DNS checks need CLOUDFLARE_API_TOKEN (skipped with a note when absent).
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cfg = JSON.parse(readFileSync(join(ROOT, "deploy/production.json"), "utf8"));
const V = cfg.vercel;
const TEAM = V.team_id;
const token = process.env[V.token_env];
if (!token) throw new Error(`${V.token_env} is not set`);
let problems = 0;
const log = (m) => console.log(`[deploy] ${m}`);
const diff = (m) => { problems++; console.log(`[deploy] DIFF ${m}`); };

async function vc(path, init = {}) {
  const res = await fetch(`https://api.vercel.com${path}${path.includes("?") ? "&" : "?"}teamId=${TEAM}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : {} };
}

const SETTINGS = ["framework", "buildCommand", "installCommand", "outputDirectory", "rootDirectory"];
const want = Object.fromEntries(SETTINGS.map((k) => [k, V.settings[k] ?? null]));

async function project(apply) {
  let live = (await vc(`/v9/projects/${V.project}`)).body;
  if (live.error) {
    if (!apply) { diff(`project ${V.project} does not exist`); return null; }
    const r = await vc("/v11/projects", { method: "POST", body: JSON.stringify({ name: V.project, ...want }) });
    if (r.status >= 300) throw new Error(JSON.stringify(r.body));
    log(`created project ${V.project}`);
    live = r.body;
  }
  const drift = SETTINGS.filter((k) => (live[k] ?? null) !== want[k]);
  if (drift.length && apply) {
    await vc(`/v9/projects/${live.id}`, { method: "PATCH", body: JSON.stringify(Object.fromEntries(drift.map((k) => [k, want[k]]))) });
    log(`applied settings: ${drift.join(", ")}`);
  } else for (const k of drift) diff(`setting ${k} is ${JSON.stringify(live[k] ?? null)}, manifest says ${JSON.stringify(want[k])}`);
  if (live.link) {
    if (apply) { await vc(`/v9/projects/${live.id}/link`, { method: "DELETE" }); log("disconnected Git link (deploys are manual)"); }
    else diff(`Git link is connected (${live.link.repo}); deploys are manual`);
  }
  return live;
}

async function domains(live, apply) {
  const have = ((await vc(`/v9/projects/${live.id}/domains`)).body.domains ?? []).map((d) => d.name);
  for (const d of V.domains) {
    if (have.includes(d)) continue;
    if (apply) {
      const r = await vc(`/v10/projects/${live.id}/domains`, { method: "POST", body: JSON.stringify({ name: d }) });
      if (r.status >= 300) throw new Error(`attach ${d}: ${JSON.stringify(r.body)}`);
      log(`attached domain ${d}`);
    } else diff(`domain ${d} is missing`);
  }
  for (const d of have.filter((x) => !V.domains.includes(x))) diff(`extra domain ${d} (not in manifest; remove it or declare it)`);
}

async function env(live, apply) {
  const have = (await vc(`/v9/projects/${live.id}/env`)).body.envs ?? [];
  for (const e of V.env ?? []) {
    const shell = e.source.startsWith("shell:") ? process.env[e.source.slice(6).split(/[ (]/)[0]] : undefined;
    if (apply && shell) {
      await vc(`/v10/projects/${live.id}/env?upsert=true`, { method: "POST", body: JSON.stringify({ key: e.name, value: shell, type: e.type ?? "sensitive", target: e.targets }) });
      log(`set env ${e.name} from ${e.source}`);
    } else if (!have.some((x) => x.key === e.name)) diff(`env ${e.name} is missing (source: ${e.source})`);
  }
  for (const x of have.filter((h) => !(V.env ?? []).some((e) => e.name === h.key))) diff(`extra env ${x.key} (not in manifest)`);
}

async function dns() {
  const t = process.env[cfg.cloudflare?.token_env ?? "CLOUDFLARE_API_TOKEN"];
  if (!t) return log("DNS: CLOUDFLARE_API_TOKEN not set, skipping DNS check");
  for (const d of cfg.cloudflare?.dns ?? []) {
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${d.zone_id}/dns_records?name=${encodeURIComponent(d.name)}`, { headers: { Authorization: `Bearer ${t}` } });
    const rows = ((await res.json()).result ?? []).filter((r) => ["A", "AAAA", "CNAME"].includes(r.type));
    if (!rows.some((r) => r.type === d.type && r.content === d.content && r.proxied === d.proxied)) {
      diff(`DNS ${d.name}: expected ${d.type} ${d.content} proxied=${d.proxied}, found ${rows.map((r) => `${r.type} ${r.content} proxied=${r.proxied}`).join(", ") || "nothing"}`);
    }
  }
}

const mode = process.argv[2] ?? "deploy";
if (mode === "check") {
  const live = await project(false);
  if (live) { await domains(live, false); await env(live, false); }
  await dns();
  log(problems ? `${problems} difference(s) from deploy/production.json` : "live state matches deploy/production.json");
  process.exit(problems ? 1 : 0);
}
const live = await project(true);
await domains(live, true);
await env(live, true);
mkdirSync(join(ROOT, ".vercel"), { recursive: true });
writeFileSync(join(ROOT, ".vercel/project.json"), JSON.stringify({ projectId: live.id, orgId: TEAM }));
log("deploying to production");
const r = spawnSync("npx", ["-y", V.cli ?? "vercel@latest", "deploy", "--prod", "--yes", "--token", token, "--scope", TEAM], { cwd: ROOT, stdio: "inherit" });
process.exit(r.status ?? 1);
