#!/usr/bin/env node

/**
 * cloudflare-domain-setup
 * Automates new client domain onboarding via the Cloudflare API.
 * - Adds domain to Cloudflare account
 * - Creates standard DNS records (A, CNAME, MX, TXT)
 * - Enables Universal SSL
 * - Sets security level and caching defaults
 *
 * Usage:
 *   node index.js --domain example.com --ip 1.2.3.4 [--www] [--mail] [--dry-run]
 */

const https = require("https");

// ── Config ────────────────────────────────────────────────────────────────────

const CF_API = "api.cloudflare.com";
const CF_BASE = "/client/v4";

function getConfig() {
  const token = process.env.CF_API_TOKEN;
  const accountId = process.env.CF_ACCOUNT_ID;

  if (!token) {
    fatal("CF_API_TOKEN environment variable is required.");
  }
  if (!accountId) {
    fatal("CF_ACCOUNT_ID environment variable is required.");
  }

  return { token, accountId };
}

// ── CLI Args ──────────────────────────────────────────────────────────────────

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = { www: false, mail: false, dryRun: false };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--domain") opts.domain = args[++i];
    else if (args[i] === "--ip") opts.ip = args[++i];
    else if (args[i] === "--www") opts.www = true;
    else if (args[i] === "--mail") opts.mail = true;
    else if (args[i] === "--dry-run") opts.dryRun = true;
  }

  if (!opts.domain) fatal("--domain is required. Example: --domain example.com");
  if (!opts.ip) fatal("--ip is required. Example: --ip 1.2.3.4");

  return opts;
}

// ── HTTP Client ───────────────────────────────────────────────────────────────

function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const options = {
      hostname: CF_API,
      path: CF_BASE + path,
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
      },
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          const json = JSON.parse(data);
          if (!json.success) {
            reject(new Error(json.errors.map((e) => e.message).join(", ")));
          } else {
            resolve(json.result);
          }
        } catch {
          reject(new Error("Invalid JSON response from Cloudflare API"));
        }
      });
    });

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// ── Cloudflare Operations ─────────────────────────────────────────────────────

async function addZone(domain, accountId, token) {
  log(`Adding zone for ${domain}...`);
  const result = await request(
    "POST",
    "/zones",
    { name: domain, account: { id: accountId }, jump_start: true },
    token
  );
  log(`Zone created. ID: ${result.id}`);
  log(`Nameservers to set at registrar:`);
  result.name_servers.forEach((ns) => log(`  ${ns}`));
  return result.id;
}

async function createDnsRecord(zoneId, record, token) {
  log(`  Creating ${record.type} record: ${record.name} → ${record.content}`);
  return request("POST", `/zones/${zoneId}/dns_records`, record, token);
}

async function enableSsl(zoneId, token) {
  log("Enabling Universal SSL (Full Strict)...");
  await request(
    "PATCH",
    `/zones/${zoneId}/settings/ssl`,
    { value: "full" },
    token
  );
  await request(
    "PATCH",
    `/zones/${zoneId}/settings/always_use_https`,
    { value: "on" },
    token
  );
  log("SSL: Full mode enabled. HTTPS redirect: on.");
}

async function setSecurityDefaults(zoneId, token) {
  log("Applying security & caching defaults...");
  await request(
    "PATCH",
    `/zones/${zoneId}/settings/security_level`,
    { value: "medium" },
    token
  );
  await request(
    "PATCH",
    `/zones/${zoneId}/settings/browser_cache_ttl`,
    { value: 14400 },
    token
  );
  log("Security level: medium. Browser cache TTL: 4h.");
}

// ── DNS Record Builder ────────────────────────────────────────────────────────

function buildRecords(domain, ip, opts) {
  const records = [];

  // Root A record
  records.push({ type: "A", name: domain, content: ip, ttl: 1, proxied: true });

  // www CNAME
  if (opts.www) {
    records.push({
      type: "CNAME",
      name: `www.${domain}`,
      content: domain,
      ttl: 1,
      proxied: true,
    });
  }

  // Mail MX + SPF
  if (opts.mail) {
    records.push({
      type: "MX",
      name: domain,
      content: `mail.${domain}`,
      ttl: 3600,
      proxied: false,
      priority: 10,
    });
    records.push({
      type: "TXT",
      name: domain,
      content: `v=spf1 mx ~all`,
      ttl: 3600,
      proxied: false,
    });
    records.push({
      type: "A",
      name: `mail.${domain}`,
      content: ip,
      ttl: 3600,
      proxied: false,
    });
  }

  return records;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function log(msg) {
  console.log(`[cloudflare-setup] ${msg}`);
}

function fatal(msg) {
  console.error(`[cloudflare-setup] ERROR: ${msg}`);
  process.exit(1);
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const opts = parseArgs();
  const { token, accountId } = getConfig();

  console.log(`
╔══════════════════════════════════════════╗
║       Cloudflare Domain Setup CLI        ║
╚══════════════════════════════════════════╝
  Domain  : ${opts.domain}
  Origin IP: ${opts.ip}
  www      : ${opts.www}
  Mail     : ${opts.mail}
  Dry run  : ${opts.dryRun}
`);

  if (opts.dryRun) {
    log("DRY RUN — no API calls will be made.\n");
    const records = buildRecords(opts.domain, opts.ip, opts);
    log("DNS records that would be created:");
    records.forEach((r) =>
      log(`  [${r.type}] ${r.name} → ${r.content}${r.proxied ? " (proxied)" : ""}`)
    );
    return;
  }

  try {
    // 1. Add zone
    const zoneId = await addZone(opts.domain, accountId, token);

    // 2. DNS records
    log("\nCreating DNS records...");
    const records = buildRecords(opts.domain, opts.ip, opts);
    for (const record of records) {
      await createDnsRecord(zoneId, record, token);
    }

    // 3. SSL
    log("");
    await enableSsl(zoneId, token);

    // 4. Security defaults
    log("");
    await setSecurityDefaults(zoneId, token);

    log(`
✓ Domain ${opts.domain} is fully configured on Cloudflare.
  Update nameservers at your registrar to complete setup.
`);
  } catch (err) {
    fatal(err.message);
  }
}

main();
