#!/usr/bin/env node
/**
 * The links check (launch item H-14), for the release script only: it needs
 * the network, so it is never part of `bun run check`. zero itself makes no
 * request; this is a tool on the release machine.
 *
 * Every URL in src/constants/links.ts must answer 200, and the Terms page
 * (TERMS_URL) must hold the purchase section ("If you buy zero Pro"). Nothing
 * else ties an app release to the site: the Terms could be reverted, or an
 * invite could expire, and the app would open a dead page with no error.
 *
 * Node only, no dependencies. Exits 1 with every failure listed.
 *
 *   node scripts/check-links.mjs
 *
 * ZERO_LINKS_FILE points it at another file (its tests).
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.ZERO_LINKS_FILE ?? path.join(ROOT, 'src/constants/links.ts');
const TERMS = 'TERMS_URL';
const TERMS_MUST_HOLD = 'If you buy zero Pro';
const TIMEOUT_MS = 20_000;

const source = fs.readFileSync(FILE, 'utf8');
const links = [...source.matchAll(/export const (\w+)\s*=\s*'(https?:\/\/[^']+)'/g)].map(([, name, url]) => ({
  name,
  url,
}));
// A URL the pattern above did not pair with a name would go unchecked: count them all.
const everyUrl = source.match(/'https?:\/\/[^']+'/g) ?? [];
const failures = [];
if (links.length === 0 || links.length !== everyUrl.length) {
  failures.push(`${FILE}: read ${links.length} named URL(s) but the file holds ${everyUrl.length}`);
}
if (!links.some(link => link.name === TERMS)) {
  failures.push(`${FILE}: no ${TERMS}`);
}

for (const {name, url} of links) {
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: globalThis.AbortSignal.timeout(TIMEOUT_MS),
      headers: {'user-agent': 'link-check', accept: 'text/html,*/*'},
    });
    const body = await response.text();
    if (response.status !== 200) {
      failures.push(`${name} ${url}: status ${response.status}`);
    } else if (name === TERMS && !body.includes(TERMS_MUST_HOLD)) {
      failures.push(`${name} ${url}: the page does not hold "${TERMS_MUST_HOLD}"`);
    } else {
      console.log(`check-links: 200 ${name} ${url}`);
    }
  } catch (error) {
    failures.push(`${name} ${url}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`check-links: FAILED ${failure}`);
  }
  process.exit(1);
}
console.log(`check-links: ${links.length} links answer 200 and the Terms hold the purchase section`);
