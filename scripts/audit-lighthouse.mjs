#!/usr/bin/env node
/**
 * Lighthouse quality gate for the production build.
 *
 * Serves build/ on an ephemeral localhost port (with gzip for text assets,
 * mirroring GitHub Pages), runs Lighthouse in mobile mode against key page
 * templates, takes the median category scores across repeated runs (CPU
 * variance on shared CI runners is large), writes JSON reports to
 * .tmp/lighthouse/, and fails if any category falls below its threshold.
 *
 * Usage:
 *   npm run build
 *   npm run audit:lighthouse
 *
 * Set LIGHTHOUSE_RUNS to change the number of samples per page (default 3).
 *
 * Chrome discovery order: CHROME_PATH env, common system Chrome/Chromium
 * paths, then a local Playwright Chromium cache (developer convenience).
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const BUILD_DIR = path.resolve(ROOT, process.env.LIGHTHOUSE_BUILD_DIR || 'build');
const REPORT_DIR = path.resolve(ROOT, '.tmp/lighthouse');
const RUNS = Math.max(1, Number.parseInt(process.env.LIGHTHOUSE_RUNS || '3', 10) || 3);

// Representative templates: marketing home, tutorials hub, a track map,
// a standard lesson (with footer timestamp + mark complete), and the
// capstone pages with the interactive RequestFlow.
const PAGES = [
  {name: 'home', path: '/'},
  {name: 'tutorials-hub', path: '/docs/'},
  {name: 'track-map', path: '/docs/mlops/llmops/track-map/'},
  {name: 'lesson', path: '/docs/mlops/llmops/why-llmops/'},
  {name: 'capstone', path: '/docs/mlops/capstone/support-agent/'},
  {name: 'toolgate', path: '/docs/security/capstone/toolgate/'},
  {name: 'modelmux', path: '/docs/ai-tools/capstone/modelmux/'},
];

// Mobile Lighthouse category floors. Accessibility, Best Practices, and SEO
// are kept at 1.0 so a regression blocks CI immediately; performance has a
// little headroom for CI CPU variance while still catching real regressions.
const THRESHOLDS = {
  performance: 0.75,
  accessibility: 1,
  'best-practices': 1,
  seo: 1,
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const COMPRESSIBLE_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.svg',
  '.txt',
  '.xml',
  '.webmanifest',
]);

function resolveBuildFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const relative = decoded.replace(/^\/+/, '');
  let filePath = path.resolve(BUILD_DIR, relative);
  if (filePath !== BUILD_DIR && !filePath.startsWith(`${BUILD_DIR}${path.sep}`)) {
    return null;
  }
  try {
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
  } catch {
    // A clean URL without an extension may refer to a directory index.
    if (!path.extname(filePath)) {
      filePath = path.join(filePath, 'index.html');
    }
  }
  if (filePath !== BUILD_DIR && !filePath.startsWith(`${BUILD_DIR}${path.sep}`)) {
    return null;
  }
  return filePath;
}

function createStaticServer() {
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, {'Content-Type': 'text/plain; charset=utf-8'});
      res.end('Method not allowed');
      return;
    }
    const requestUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const filePath = resolveBuildFile(requestUrl.pathname);
    let stat = null;
    try {
      stat = filePath ? fs.statSync(filePath) : null;
    } catch {
      stat = null;
    }
    if (!filePath || !stat || !stat.isFile()) {
      res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
      res.end('Not found');
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME_TYPES[extension] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    };
    let body = fs.readFileSync(filePath);
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (
      COMPRESSIBLE_EXTENSIONS.has(extension) &&
      /\bgzip\b/i.test(acceptEncoding) &&
      body.length > 1024
    ) {
      body = zlib.gzipSync(body, {level: 9});
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(body);
    }
  });
  return server;
}


function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function findChrome() {
  const candidates = [];
  if (process.env.CHROME_PATH) {
    candidates.push(process.env.CHROME_PATH);
  }
  candidates.push(
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  );
  const playwrightCache = path.join(process.env.HOME || '', '.cache/ms-playwright');
  try {
    for (const entry of fs.readdirSync(playwrightCache)) {
      if (!entry.startsWith('chromium-')) {
        continue;
      }
      candidates.push(
        path.join(playwrightCache, entry, 'chrome-linux64/chrome'),
        path.join(playwrightCache, entry, 'chrome-linux/chrome'),
      );
    }
  } catch {
    // No Playwright browser cache on this machine.
  }
  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
}

function formatScore(score) {
  if (typeof score !== 'number' || Number.isNaN(score)) {
    return 'n/a';
  }
  return String(Math.round(score * 100));
}

function failingCategoryAudits(lhr, categoryKey) {
  const category = lhr.categories[categoryKey];
  if (!category) {
    return [];
  }
  const failures = [];
  for (const ref of category.auditRefs || []) {
    if (!ref.weight) {
      continue;
    }
    const audit = lhr.audits[ref.id];
    if (!audit || typeof audit.score !== 'number') {
      continue;
    }
    if (audit.score < 1) {
      failures.push({
        id: audit.id,
        title: audit.title,
        score: audit.score,
        displayValue: audit.displayValue || '',
      });
    }
  }
  return failures;
}

async function main() {
  if (!fs.existsSync(path.join(BUILD_DIR, 'index.html'))) {
    throw new Error(`No build found at ${BUILD_DIR}. Run "npm run build" first.`);
  }
  const chromePath = findChrome();
  if (!chromePath) {
    throw new Error(
      'No Chrome/Chromium binary found. Set CHROME_PATH or install Chrome.',
    );
  }
  process.env.CHROME_PATH = chromePath;

  const chromeLauncher = await import('chrome-launcher');
  const lighthouse = (await import('lighthouse')).default;

  await fsp.mkdir(REPORT_DIR, {recursive: true});
  const server = createStaticServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  let chrome;
  const summary = {
    timestamp: new Date().toISOString(),
    chrome: chromePath,
    thresholds: THRESHOLDS,
    runs: RUNS,
    pages: [],
  };
  let failed = false;

  try {
    chrome = await chromeLauncher.launch({
      chromeFlags: [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
      ],
      logLevel: 'error',
    });

    console.log(
      `Lighthouse gate — ${PAGES.length} pages, ${RUNS} run${RUNS === 1 ? '' : 's'} each (median), mobile mode`,
    );
    for (const page of PAGES) {
      const url = `http://127.0.0.1:${port}${page.path}`;
      const samples = [];
      for (let run = 0; run < RUNS; run += 1) {
        const result = await lighthouse(url, {
          port: chrome.port,
          output: 'json',
          logLevel: 'error',
          onlyCategories: Object.keys(THRESHOLDS),
        });
        if (!result || !result.lhr) {
          throw new Error(`Lighthouse returned no result for ${page.path}`);
        }
        const lhr = result.lhr;
        const sampleScores = {};
        for (const category of Object.keys(THRESHOLDS)) {
          sampleScores[category] = lhr.categories[category]?.score;
        }
        samples.push({lhr, scores: sampleScores});
      }
      const scores = {};
      const failures = {};
      const representative = [...samples].sort(
        (a, b) => (a.scores.performance ?? 0) - (b.scores.performance ?? 0),
      )[Math.floor(samples.length / 2)];
      for (const [category, threshold] of Object.entries(THRESHOLDS)) {
        const values = samples.map((sample) => sample.scores[category]);
        const score = values.every((value) => typeof value === 'number')
          ? median(values)
          : null;
        scores[category] = score;
        if (typeof score !== 'number' || score < threshold) {
          failed = true;
          failures[category] = failingCategoryAudits(representative.lhr, category);
        }
      }
      summary.pages.push({
        name: page.name,
        path: page.path,
        url,
        runs: samples.map((sample) =>
          Object.fromEntries(
            Object.entries(sample.scores).map(([key, value]) => [
              key,
              typeof value === 'number' ? Number(value.toFixed(2)) : null,
            ]),
          ),
        ),
        scores,
        display: Object.fromEntries(
          Object.entries(scores).map(([key, value]) => [key, formatScore(value)]),
        ),
        failures,
      });
      await fsp.writeFile(
        path.join(REPORT_DIR, `${page.name}.report.json`),
        JSON.stringify(representative.lhr, null, 2),
      );
      console.log(
        `${page.name.padEnd(14)} perf ${formatScore(scores.performance).padStart(3)} · a11y ${formatScore(scores.accessibility).padStart(3)} · best-practices ${formatScore(scores['best-practices']).padStart(3)} · seo ${formatScore(scores.seo).padStart(3)}`,
      );
      for (const [category, audits] of Object.entries(failures)) {
        console.error(`  FAIL ${category} (threshold ${THRESHOLDS[category]}):`);
        for (const audit of audits) {
          console.error(
            `    - ${audit.id}: ${audit.title}${audit.displayValue ? ` (${audit.displayValue})` : ''}`,
          );
        }
      }
    }
  } finally {
    if (chrome) {
      try {
        const killResult = chrome.kill();
        if (killResult && typeof killResult.then === 'function') {
          await killResult;
        }
      } catch {
        // Chrome may already be gone.
      }
    }
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }

  summary.failed = failed;
  await fsp.writeFile(
    path.join(REPORT_DIR, 'summary.json'),
    JSON.stringify(summary, null, 2),
  );

  if (failed) {
    console.error(
      `Lighthouse gate failed. Reports: ${path.relative(ROOT, REPORT_DIR)}/`,
    );
    process.exitCode = 1;
  } else {
    console.log(
      `Lighthouse gate passed. Reports: ${path.relative(ROOT, REPORT_DIR)}/`,
    );
  }
}

main().catch((error) => {
  console.error(`Lighthouse gate could not run: ${error.message}`);
  process.exitCode = 2;
});
