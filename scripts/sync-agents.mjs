// Refresh agents-data.js from the real VYNTHERYX repo — READ-ONLY.
// It only GETs manifest.json files (and checks declared paths exist) from
// GitHub; it never writes to VYNTHERYX.
// Usage: node scripts/sync-agents.mjs
// Optional: GITHUB_TOKEN env raises the API rate limit (read-only use).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OWNER = 'Gowthamkumar09';
const REPO = 'VYNTHERYX';
const api = (p) => `https://api.github.com/repos/${OWNER}/${REPO}/${p}`;
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'vyntheryx-agent-tournament-sync' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, { allow404 = false } = {}) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, { headers });
    if (res.ok) return res.json();
    if (res.status === 404 && allow404) return null;
    // Rate limited: wait for the reset window (capped) and retry.
    if ((res.status === 403 || res.status === 429) && attempt < 4) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const reset = Number(res.headers.get('x-ratelimit-reset'));
      const waitMs = retryAfter > 0
        ? Math.min(retryAfter * 1000, 120000)
        : reset > 0 ? Math.min(Math.max(reset * 1000 - Date.now(), 1000), 120000)
        : attempt * 5000;
      console.error(`Rate limited (${res.status}) on ${url}; waiting ${Math.round(waitMs / 1000)}s…`);
      await sleep(waitMs);
      continue;
    }
    throw new Error(`GET ${url} -> ${res.status} ${res.statusText}`);
  }
  throw new Error(`GET ${url} -> still rate limited after retries`);
}

async function pathExists(commit, repoPath) {
  if (!repoPath) return false;
  const encoded = repoPath.split('/').map(encodeURIComponent).join('/');
  const found = await getJson(api(`contents/${encoded}?ref=${commit}`), { allow404: true });
  return Boolean(found && found.type === 'file');
}

const head = await getJson(api('commits/main'));
const commit = head.sha;
const dirs = await getJson(api(`contents/agents?ref=${commit}`));
if (!Array.isArray(dirs)) throw new Error('agents/ listing was not an array — aborting, snapshot untouched.');

const agents = [];
const failures = [];
for (const entry of dirs) {
  if (entry.type !== 'dir' || entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
  let manifest;
  try {
    const file = await getJson(api(`contents/agents/${entry.name}/manifest.json?ref=${commit}`), { allow404: true });
    if (!file) continue; // genuinely unregistered folder (no manifest) — not a failure
    manifest = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
  } catch (err) {
    // A real fetch/parse failure must be LOUD, never a silent skip that
    // quietly shrinks the roster.
    failures.push(`${entry.name}: ${err.message}`);
    continue;
  }
  const slug = manifest.slug || entry.name;
  if (slug !== entry.name) {
    failures.push(`${entry.name}: manifest slug "${slug}" does not match folder name`);
    continue;
  }
  if (!manifest.name || !manifest.role) {
    failures.push(`${entry.name}: manifest missing name/role`);
    continue;
  }
  const entrypoint = manifest.entrypoint || 'src/agent.mjs';
  const cli = manifest.cli || null;
  const testFile = manifest.testFile || null;
  // Verify declared paths actually exist — Code Readiness path points are
  // only awarded in full for verified files.
  const verifiedPaths = {
    entrypoint: await pathExists(commit, `agents/${entry.name}/${entrypoint}`),
    cli: cli ? await pathExists(commit, `agents/${entry.name}/${cli}`) : false,
    testFile: testFile ? await pathExists(commit, `agents/${entry.name}/${testFile}`) : false,
  };
  agents.push({
    slug,
    name: manifest.name,
    role: manifest.role,
    version: manifest.version || null,
    description: manifest.description || '',
    entrypoint,
    cli,
    testFile,
    capabilities: manifest.capabilities || [],
    technologies: manifest.technologies || [],
    enabledTools: manifest.enabledTools || [],
    temperature: manifest.temperature ?? null,
    verifiedPaths,
    sourcePath: `agents/${entry.name}/${entrypoint}`,
    manifestPath: `agents/${entry.name}/manifest.json`,
    sourceUrl: `https://github.com/${OWNER}/${REPO}/blob/${commit}/agents/${entry.name}/${entrypoint}`,
    manifestUrl: `https://github.com/${OWNER}/${REPO}/blob/${commit}/agents/${entry.name}/manifest.json`,
  });
}
if (failures.length) {
  throw new Error(`Sync aborted, snapshot untouched. Failures:\n- ${failures.join('\n- ')}`);
}
agents.sort((a, b) => a.slug.localeCompare(b.slug));
const slugs = new Set(agents.map((a) => a.slug));
if (slugs.size !== agents.length) throw new Error('Duplicate slugs in roster — aborting, snapshot untouched.');
if (agents.length !== 25) throw new Error(`Expected 25 registered agents, found ${agents.length} — aborting, snapshot untouched.`);

const out = `// Real VYNTHERYX agent roster — READ-ONLY snapshot.
// Source: ${OWNER}/${REPO} agents/*/manifest.json at commit ${commit}.
// Generated by scripts/sync-agents.mjs. VYNTHERYX code is never modified by
// this project; each agent keeps its own name, role and code entrypoint.
// Equal rules: roster identity and Code Readiness give no stat advantage.
// verifiedPaths records which declared entrypoint/cli/test files were
// confirmed to exist at the pinned commit.
(function (root) {
  var data = {
    sourceRepo: '${OWNER}/${REPO}',
    sourceCommit: '${commit}',
    agents: ${JSON.stringify(agents, null, 2)}
  };
  if (typeof module === 'object' && module.exports) module.exports = data;
  root.VYNTHERYX_AGENTS = data;
})(typeof self !== 'undefined' ? self : this);
`;
const target = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'agents-data.js');
// Atomic write: a crash mid-write can never leave a corrupt snapshot.
const tmp = `${target}.tmp-${process.pid}`;
fs.writeFileSync(tmp, out);
fs.renameSync(tmp, target);
console.log(`Wrote ${agents.length} real agents from ${OWNER}/${REPO}@${commit.slice(0, 7)}`);
