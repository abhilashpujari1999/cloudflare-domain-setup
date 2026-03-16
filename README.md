# cloudflare-domain-setup

A Node.js CLI that automates new client domain onboarding via the Cloudflare API.

What used to take 20–30 minutes of clicking through dashboards — adding a zone, creating DNS records, enabling SSL, setting security defaults — runs in under 60 seconds with a single command.

---

## What it does

1. **Adds the domain** to your Cloudflare account as a new zone
2. **Creates DNS records** — root A record, optional `www` CNAME, optional mail MX + SPF + A
3. **Enables SSL** — sets Full mode and forces HTTPS redirect
4. **Applies defaults** — security level (medium), browser cache TTL (4h)
5. **Prints nameservers** to update at the registrar

No dependencies. Pure Node.js using the built-in `https` module.

---

## Usage

### 1. Set environment variables

```bash
export CF_API_TOKEN=your_cloudflare_api_token
export CF_ACCOUNT_ID=your_cloudflare_account_id
```

Your API token needs the following permissions:
- **Zone:Edit** — to create zones and update settings
- **DNS:Edit** — to create DNS records

Create one at: https://dash.cloudflare.com/profile/api-tokens

### 2. Run

```bash
# Basic — root A record only
node index.js --domain example.com --ip 1.2.3.4

# With www CNAME
node index.js --domain example.com --ip 1.2.3.4 --www

# With www + mail records (MX, SPF TXT, mail A)
node index.js --domain example.com --ip 1.2.3.4 --www --mail

# Dry run — preview what would be created, no API calls
node index.js --domain example.com --ip 1.2.3.4 --www --mail --dry-run
```

### Options

| Flag | Description |
|------|-------------|
| `--domain` | Domain to configure (required) |
| `--ip` | Origin server IP address (required) |
| `--www` | Create `www` CNAME pointing to root domain |
| `--mail` | Create MX, SPF TXT, and `mail.` A record |
| `--dry-run` | Preview DNS records without making any API calls |

---

## Example output

```
╔══════════════════════════════════════════╗
║       Cloudflare Domain Setup CLI        ║
╚══════════════════════════════════════════╝
  Domain  : acmecorp.com
  Origin IP: 34.22.11.5
  www      : true
  Mail     : false
  Dry run  : false

[cloudflare-setup] Adding zone for acmecorp.com...
[cloudflare-setup] Zone created. ID: abc123def456
[cloudflare-setup] Nameservers to set at registrar:
[cloudflare-setup]   ada.ns.cloudflare.com
[cloudflare-setup]   bob.ns.cloudflare.com

[cloudflare-setup] Creating DNS records...
[cloudflare-setup]   Creating A record: acmecorp.com → 34.22.11.5
[cloudflare-setup]   Creating CNAME record: www.acmecorp.com → acmecorp.com

[cloudflare-setup] Enabling Universal SSL (Full Strict)...
[cloudflare-setup] SSL: Full mode enabled. HTTPS redirect: on.

[cloudflare-setup] Applying security & caching defaults...
[cloudflare-setup] Security level: medium. Browser cache TTL: 4h.

✓ Domain acmecorp.com is fully configured on Cloudflare.
  Update nameservers at your registrar to complete setup.
```

---

## DNS records created

| Scenario | Records |
|----------|---------|
| Base | `A` @ root (proxied) |
| `--www` | + `CNAME` www → root (proxied) |
| `--mail` | + `MX` @ root, `TXT` SPF @ root, `A` mail subdomain (unproxied) |

---

## Why I built this

I manage infrastructure for client web properties and noticed that onboarding a new domain to Cloudflare was the same 8-step manual process every single time. This script collapses that into one command. It's designed to eventually be called from a larger onboarding pipeline (triggered by a form submission or webhook) so new client domains can be provisioned with zero manual clicks.

---

## Extending it

Some natural next steps if you want to build on this:

- **Bulk onboarding** — accept a CSV of domains and loop
- **Webhook trigger** — wrap in an Express endpoint so it fires on new client signup
- **Page Rules / WAF** — add standard firewall rules per zone
- **Verification check** — poll the zone status until nameservers propagate
- **Slack/email notification** — post results to a channel when setup completes

---

## Requirements

- Node.js 16+
- A Cloudflare account with API access
- No npm install needed — zero external dependencies
