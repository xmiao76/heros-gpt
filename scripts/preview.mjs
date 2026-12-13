// Run only after local checks pass: npm run preview:upload -- --project-name NAME [--check-only]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const branch = 'huarong-preview';
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
class Blocked extends Error {}
function requireCheck(ok, reason) {
  if (!ok) throw new Blocked(reason);
}

// Snapshot the bytes we check, not a potentially changing dist/ or the project root.
function snapshot(destination) {
  requireCheck(lstatSync(dist).isDirectory() && lstatSync(join(dist, 'build.json')).isFile(), 'Missing static build or manifest.');
  const manifest = readFileSync(join(dist, 'build.json'));
  const { id, files } = JSON.parse(manifest);
  requireCheck(files && Object.hasOwn(files, 'index.html') && id === hash(JSON.stringify(files, Object.keys(files).sort())), 'Invalid build manifest or build ID.');
  const expected = new Map(Object.entries(files));
  expected.set('build.json', hash(manifest));
  let count = 0;
  function copy(prefix) {
    mkdirSync(join(destination, prefix));
    for (const entry of readdirSync(join(dist, prefix), { withFileTypes: true })) {
      const path = prefix + entry.name;
      requireCheck(!entry.name.startsWith('.') && !/^(?:_worker\.js|_routes\.json|_redirects|_headers)$/i.test(path), 'Only static game files may be uploaded.');
      if (entry.isDirectory()) { copy(path + '/'); continue; }
      requireCheck(entry.isFile() && expected.has(path), 'Unexpected file or link in dist/.');
      const bytes = readFileSync(join(dist, path));
      requireCheck(hash(bytes) === expected.get(path), 'Build checksum mismatch.');
      writeFileSync(join(destination, path), bytes, { flag: 'wx' });
      count++;
    }
  }
  copy('');
  requireCheck(count === expected.size && !Object.hasOwn(files, 'build.json'), 'Missing file or invalid manifest.');
  return { id, expected };
}

// No shell interpolation, interactive project creation, or inherited repo config.
function cli(cwd, args, output) {
  try {
    const stdout = execFileSync(process.execPath, [process.env.npm_execpath, 'exec', '--yes', '--', 'wrangler@4.173.1', ...args], {
      cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, CI: 'true', DO_NOT_TRACK: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_OUTPUT_FILE_PATH: output },
    });
    if (!output) return JSON.parse(stdout);
    const records = readFileSync(output, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
    const receipts = records.filter(r => r.type === 'pages-deploy-detailed');
    if (receipts.length === 1) return receipts[0];
  } catch { /* Never echo provider stdout, stderr, credentials or account details. */ }
  throw new Blocked(`Wrangler ${args[0]} failed or returned no verifiable result. Check CLI access and project settings.`);
}

async function verifyFiles(url, expected) {
  for (const [path, digest] of expected) {
    const resource = path === 'index.html' ? '' : path.split('/').map(encodeURIComponent).join('/');
    let verified = false;
    for (let attempt = 0; attempt < 4 && !verified; attempt++) {
      if (attempt) await wait(1000 * 2 ** attempt);
      try {
        const response = await fetch(url + resource, { redirect: 'error', signal: AbortSignal.timeout(20000) });
        verified = response.ok && hash(new Uint8Array(await response.arrayBuffer())) === digest;
      } catch { /* Allow for Pages propagation; never follow a redirect. */ }
    }
    requireCheck(verified, `Could not verify ${resource || 'index.html'} on the version-specific preview.`);
  }
}

async function preview(cwd, args) {
  const [flag, name, mode, ...extra] = args;
  requireCheck(flag === '--project-name' && name && /^[a-z0-9](?:[a-z0-9-]{0,56}[a-z0-9])?$/.test(name) &&
    (mode === undefined || mode === '--check-only') && !extra.length && process.env.npm_execpath,
    'Usage: npm run preview:upload -- --project-name NAME [--check-only]');
  const { id, expected } = snapshot(join(cwd, 'site'));
  requireCheck(name === 'heros-gpt', 'Use the configured heros-gpt project.');
  const wrangler = (args, output) => cli(cwd, ['pages', ...args], output);
  const project = ['--project-name', name];
  const domain = `${name}.pages.dev`;
  const matches = wrangler(['project', 'list', '--json']).filter(row => row['Project Name'] === name);
  requireCheck(matches.length === 1 && matches[0]['Project Domains']?.split(/,\s*/).includes(domain), 'No unique matching Pages project and domain. Confirm the target and account with the owner.');

  const { accounts } = cli(cwd, ['whoami', '--json']);
  const account = process.env.CLOUDFLARE_ACCOUNT_ID || (accounts.length === 1 && accounts[0].id);
  requireCheck(account && /^[a-f0-9]{32}$/.test(account) && accounts.some(a => a.id === account), 'Select the authenticated account with CLOUDFLARE_ACCOUNT_ID.');
  async function productionState() {
    // Wrangler's project table omits production_branch; read it directly through
    // the same login. Never follow redirects or write auth/metadata to disk.
    const { token } = cli(cwd, ['auth', 'token', '--json']);
    requireCheck(token, 'A Wrangler OAuth login or API token is required.');
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects/${name}`, {
      redirect: 'error', signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${token}` },
    });
    requireCheck(response.ok, `Pages metadata unavailable (HTTP ${response.status}).`);
    const { result: info } = await response.json();
    const live = info.production_branch;
    requireCheck(info.name === name && info.subdomain === domain && info.id && typeof live === 'string' && live.trim() && live.trim().toLowerCase() !== branch, 'Could not verify a distinct production branch on this Pages project.');
    const git = info.source?.config;
    requireCheck(info.source ? matches[0]['Git Provider'] === 'Yes' && git?.production_deployments_enabled === false && (!git.production_branch || git.production_branch === live) : matches[0]['Git Provider'] === 'No', 'Automatic production deployments must be disabled and branch settings consistent.');
    const canonical = info.canonical_deployment;
    requireCheck(canonical === null || (canonical?.id && canonical.environment === 'production'), 'Could not establish the current production deployment.');
    return JSON.stringify([info.id, live, canonical?.id, canonical?.url]);
  }

  const before = await productionState();
  if (mode === '--check-only') {
    console.log(`Preflight passed: ${name}, ${branch}, build ${id}. No upload.`);
    return;
  }
  let url;
  try {
    const receipt = wrangler(['deploy', 'site', ...project, '--branch', branch, '--commit-message', `Build ${id}`], join(cwd, 'receipt.jsonl'));
    requireCheck(receipt.pages_project === name && receipt.environment === 'preview' && receipt.deployment_id && typeof receipt.url === 'string', 'Cloudflare did not confirm a preview for this project.');
    url = receipt.url.replace(/\/?$/, '/');
    const short = url.match(/^https:\/\/([a-f0-9]{8})\./)?.[1];
    requireCheck(short && url === `https://${short}.${domain}/`, 'Expected a version-specific Pages URL, not an alias.');
    const previews = wrangler(['deployment', 'list', ...project, '--environment', 'preview', '--json']);
    requireCheck(previews.some(r => r.Id === receipt.deployment_id && r.Environment === 'Preview' && r.Branch === branch && r.Deployment?.replace(/\/?$/, '/') === url), 'Could not independently confirm preview branch, deployment ID and URL.');
    await verifyFiles(url, expected);
  } finally {
    // Even an interrupted upload or failed HTTP check may have created a deployment.
    requireCheck(await productionState() === before, 'Production state changed during upload. Investigate before retrying.');
  }
  console.log(`Preview ${url}\nBuild ${id}: ${expected.size} files verified; production unchanged.`);
  return url;
}

export async function upload(args) {
  const cwd = mkdtempSync(join(tmpdir(), 'huarong-preview-'));
  try { return await preview(cwd, args); }
  catch (error) {
    if (error instanceof Blocked) throw error;
    throw new Blocked('Preview blocked: inspect the build manifest and Pages metadata.');
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}

if (import.meta.main) {
  try { await upload(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
