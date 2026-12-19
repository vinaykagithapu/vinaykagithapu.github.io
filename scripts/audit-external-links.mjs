#!/usr/bin/env node
/**
 * External link audit for the production build.
 *
 * Walks every HTML page in build/, collects outbound http(s) links, checks each
 * unique URL once, and reports what is broken versus what could not be
 * verified automatically (bot protection, timeouts, rate limits).
 *
 * Internal links are already enforced by Docusaurus (`onBrokenLinks: 'throw'`)
 * and redirects are covered by `@docusaurus/plugin-client-redirects`; this
 * script is only about the links that leave the site.
 *
 * Usage:
 *   npm run build
 *   npm run audit:links
 *   node scripts/audit-external-links.mjs --report link-audit-report.md
 *   node scripts/audit-external-links.mjs --limit 10 --verbose
 *
 * Exit codes:
 *   0 — every external URL answered OK or needed only a manual check
 *   1 — at least one URL is broken
 *   2 — the audit could not run (missing build, no HTML pages)
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const OWN_HOSTS = new Set(['vinaykagithapu.github.io']);
const USER_AGENT =
  'Mozilla/5.0 (compatible; vinaykagithapu.github.io-link-audit/1.0; +https://vinaykagithapu.github.io)';
// 401/403/405/406/429/451/999 usually mean the site refused the request or
// wants a browser, not that the page is gone. Timeouts and resets land here
// too, so an issue only fires on links that actually failed.
const MANUAL_STATUSES = new Set([401, 403, 405, 406, 429, 451, 999]);
const MAX_PAGES_PER_URL = 4;

function usage() {
  return `Usage: node scripts/audit-external-links.mjs [options]

Options:
  --dir <path>          Built site directory (default: build)
  --report <path>       Write a Markdown report to this path
  --concurrency <n>     Parallel requests (default: 8)
  --timeout <ms>        Per-request timeout in milliseconds (default: 15000)
  --limit <n>           Check only the first n unique URLs (smoke testing)
  --verbose             Print every URL as it is checked
  --help                Show this help`;
}

function parseArgs(argv) {
  const opts = {
    dir: 'build',
    report: null,
    concurrency: 8,
    timeout: 15000,
    limit: null,
    verbose: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      return value;
    };
    switch (arg) {
      case '--dir':
        opts.dir = next();
        break;
      case '--report':
        opts.report = next();
        break;
      case '--concurrency':
        opts.concurrency = Number.parseInt(next(), 10);
        if (!(opts.concurrency > 0)) throw new Error('--concurrency must be a positive integer');
        break;
      case '--timeout':
        opts.timeout = Number.parseInt(next(), 10);
        if (!(opts.timeout > 0)) throw new Error('--timeout must be a positive integer');
        break;
      case '--limit':
        opts.limit = Number.parseInt(next(), 10);
        if (!(opts.limit > 0)) throw new Error('--limit must be a positive integer');
        break;
      case '--verbose':
        opts.verbose = true;
        break;
      case '--help':
        console.log(usage());
        process.exit(0);
        break;
      default:
        throw new Error(`Unknown option: ${arg}\n\n${usage()}`);
    }
  }
  return opts;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function decodeHtmlEntities(value) {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&#0*38;/g, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*34;/g, '"')
    .replace(/&#x27;|&#0*39;/gi, "'");
}

function listHtmlFiles(dir) {
  const files = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, {withFileTypes: true})) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.html')) files.push(full);
    }
  };
  walk(dir);
  return files.sort();
}

function pageUrlFor(file, buildDir) {
  const rel = path.relative(buildDir, file).split(path.sep).join('/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'index.html'.length);
  return '/' + rel;
}

function isNonPublicHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '0.0.0.0' || host === '::' || host === '::1') return true;
  if (/^(127|10|192\.168|169\.254)\./.test(host)) return true;
  const m = host.match(/^172\.(\d+)\./);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  if (/^(fc|fd)[0-9a-f]{2}:/.test(host) || /^fe80:/.test(host)) return true;
  return false;
}

function normalizeExternalHref(rawHref) {
  let href = decodeHtmlEntities(rawHref).trim();
  if (!href || href.startsWith('#') || /\s/.test(href)) return null;
  if (href.startsWith('//')) href = 'https:' + href;
  if (!/^https?:\/\//i.test(href)) return null;

  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const hostname = url.hostname.toLowerCase();
  if (OWN_HOSTS.has(hostname) || isNonPublicHost(hostname)) return null;
  url.hash = '';
  return url.href;
}

const HREF_RE = /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

function collectExternalLinks(buildDir) {
  const pages = listHtmlFiles(buildDir);
  const links = new Map();

  for (const file of pages) {
    const html = fs.readFileSync(file, 'utf8');
    const page = pageUrlFor(file, buildDir);
    for (const match of html.matchAll(HREF_RE)) {
      const normalized = normalizeExternalHref(match[1] ?? match[2] ?? '');
      if (!normalized) continue;
      if (!links.has(normalized)) links.set(normalized, new Set());
      links.get(normalized).add(page);
    }
  }

  return {pages, links};
}

function classifyStatus(status) {
  if (status >= 200 && status < 400) return {bucket: 'ok', detail: `HTTP ${status}`};
  if (MANUAL_STATUSES.has(status)) return {bucket: 'blocked', detail: `HTTP ${status}`};
  if (status >= 400 && status < 500) return {bucket: 'broken', detail: `HTTP ${status}`};
  if (status >= 500) return {bucket: 'broken', detail: `HTTP ${status}`};
  return {bucket: 'blocked', detail: `HTTP ${status}`};
}

function describeError(error) {
  const code = error?.cause?.code || error?.code || '';
  const message = error?.cause?.message || error?.message || String(error);
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return {code: 'TIMEOUT', text: 'timed out'};
  if (code === 'ENOTFOUND' || /getaddrinfo ENOTFOUND/i.test(message)) {
    return {code: 'ENOTFOUND', text: 'DNS not found'};
  }
  if (code === 'ECONNREFUSED') return {code, text: 'connection refused'};
  if (/redirect/i.test(message)) return {code: 'REDIRECT', text: message};
  return {code: code || 'NETWORK', text: message};
}

async function checkUrl(url, timeoutMs) {
  let retried = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      retried = true;
      await sleep(1200);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'user-agent': USER_AGENT,
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'accept-language': 'en;q=0.9',
        },
        signal: controller.signal,
      });

      const {status} = response;
      const finalUrl = response.url || url;
      if (response.body) {
        try {
          await response.body.cancel();
        } catch {
          // The headers are all we need; failing to drain the body is harmless.
        }
      }

      // Retry transient server and rate-limit failures once.
      if ((status >= 500 || status === 429) && attempt === 0) continue;

      return {
        url,
        status,
        finalUrl,
        retried,
        ...classifyStatus(status),
      };
    } catch (error) {
      // Retry once so a transient reset or slow response does not fail the run.
      if (attempt === 0) continue;

      const described = describeError(error);
      if (described.code === 'ENOTFOUND' || described.code === 'ECONNREFUSED') {
        return {url, status: 0, finalUrl: url, retried, bucket: 'broken', detail: described.text};
      }
      if (described.code === 'REDIRECT') {
        return {url, status: 0, finalUrl: url, retried, bucket: 'broken', detail: described.text};
      }
      return {url, status: 0, finalUrl: url, retried, bucket: 'blocked', detail: described.text};
    } finally {
      clearTimeout(timer);
    }
  }

  return {url, status: 0, finalUrl: url, retried, bucket: 'blocked', detail: 'unreachable'};
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const runners = Array.from({length: Math.min(concurrency, items.length)}, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

function formatPages(pages) {
  const list = [...pages].sort();
  const shown = list.slice(0, MAX_PAGES_PER_URL).map((page) => `\`${page}\``);
  const extra = list.length - shown.length;
  return shown.join(', ') + (extra > 0 ? ` (+${extra} more)` : '');
}

function formatResult(result) {
  const redirect =
    result.finalUrl && result.finalUrl !== result.url ? ` → \`${result.finalUrl.replaceAll('`', '%60')}\`` : '';
  return `${result.detail}${redirect}`;
}

function buildMarkdownReport({generatedAt, pageCount, results, links, totalUrls, limitedTo, timeoutMs}) {
  const ok = results.filter((result) => result.bucket === 'ok');
  const broken = results.filter((result) => result.bucket === 'broken');
  const blocked = results.filter((result) => result.bucket === 'blocked');

  const lines = [
    '# External link audit',
    '',
    `Checked **${results.length}** of **${totalUrls}** unique external URLs found across **${pageCount}** pages in the production build on ${generatedAt}.`,
    '',
    `- OK: **${ok.length}**`,
    `- Broken: **${broken.length}**`,
    `- Needs manual check: **${blocked.length}** (bot protection, rate limits, or timeouts)`,
  ];
  if (limitedTo) lines.push(`- Limited to the first **${limitedTo}** URLs for this run (\`--limit\`).`);
  lines.push('', `Requests used a ${Math.round(timeoutMs / 1000)}s timeout and one retry.`);

  if (broken.length > 0) {
    lines.push('', '## Broken links', '');
    for (const result of broken) {
      lines.push(`- \`${result.url.replaceAll('`', '%60')}\` — ${formatResult(result)}`);
      lines.push(`  Found on: ${formatPages(links.get(result.url) ?? [])}`);
    }
  } else {
    lines.push('', 'No broken links found.');
  }

  if (blocked.length > 0) {
    lines.push(
      '',
      '## Needs manual check',
      '',
      'These URLs did not give a usable answer to an automated request. They are not counted as broken.',
      '',
    );
    for (const result of blocked) {
      lines.push(`- \`${result.url.replaceAll('`', '%60')}\` — ${formatResult(result)}`);
      lines.push(`  Found on: ${formatPages(links.get(result.url) ?? [])}`);
    }
  }

  lines.push('', '_Generated by `scripts/audit-external-links.mjs`._', '');
  return lines.join('\n');
}

function printConsoleSummary({pageCount, results, totalUrls, links, reportPath, limitedTo}) {
  const counts = {ok: 0, broken: 0, blocked: 0};
  for (const result of results) counts[result.bucket]++;

  console.log(`Scanned ${pageCount} pages → ${totalUrls} unique external URLs${limitedTo ? ` (checked ${results.length})` : ''}`);
  console.log(`  OK: ${counts.ok} · Broken: ${counts.broken} · Needs manual check: ${counts.blocked}`);

  for (const result of results.filter((r) => r.bucket === 'broken')) {
    console.log(`  BROKEN  ${result.url} — ${formatResult(result)}`);
  }
  if (counts.broken > 0) {
    console.log('  (found on:)');
    for (const result of results.filter((r) => r.bucket === 'broken')) {
      console.log(`    ${result.url} → ${formatPages(links.get(result.url) ?? [])}`);
    }
  }
  if (reportPath) console.log(`Report written to ${reportPath}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const buildDir = path.resolve(opts.dir);
  if (!fs.existsSync(buildDir) || !fs.statSync(buildDir).isDirectory()) {
    console.error(`Build directory not found: ${buildDir}\nRun "npm run build" first.`);
    process.exit(2);
  }

  const {pages, links} = collectExternalLinks(buildDir);
  if (pages.length === 0) {
    console.error(`No HTML pages found in ${buildDir}.`);
    process.exit(2);
  }

  let urls = [...links.keys()].sort();
  const totalUrls = urls.length;
  if (opts.limit) urls = urls.slice(0, opts.limit);

  const results = await mapWithConcurrency(urls, opts.concurrency, async (url, index) => {
    const result = await checkUrl(url, opts.timeout);
    if (opts.verbose) {
      console.log(`[${String(index + 1).padStart(3)}/${urls.length}] ${result.bucket.padEnd(7)} ${url} — ${formatResult(result)}`);
    }
    return result;
  });

  const generatedAt = new Date().toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
  const context = {
    generatedAt,
    pageCount: pages.length,
    results,
    links,
    totalUrls,
    limitedTo: opts.limit,
    timeoutMs: opts.timeout,
  };

  printConsoleSummary({...context, reportPath: opts.report});

  if (opts.report) {
    const reportPath = path.resolve(opts.report);
    fs.mkdirSync(path.dirname(reportPath), {recursive: true});
    fs.writeFileSync(reportPath, buildMarkdownReport(context));
  }

  const brokenCount = results.filter((result) => result.bucket === 'broken').length;
  process.exitCode = brokenCount > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(error?.stack || String(error));
  process.exit(2);
});
