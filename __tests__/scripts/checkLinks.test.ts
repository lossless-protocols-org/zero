/**
 * Launch item H-14: one script, run by the release script (it needs the
 * network, so never by `bun run check`), fetches every URL the app can open
 * (src/constants/links.ts) and fails on anything but 200, and on a Terms page
 * without the purchase section. Here it runs against a server on this machine.
 */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type {AddressInfo} from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

const SCRIPT = fromRoot('scripts', 'check-links.mjs');
let server: http.Server;
let base = '';
let termsBody = '';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'links-'));

beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.url === '/gone') {
      response.writeHead(404).end('not found');
    } else if (request.url === '/moved') {
      response.writeHead(302, {location: '/privacy'}).end();
    } else {
      response.writeHead(200, {'content-type': 'text/html'}).end(request.url === '/terms' ? termsBody : '<p>ok</p>');
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  // listen(port, host) on TCP always gives an AddressInfo, never a pipe name.
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(dir, {recursive: true, force: true});
});

const run = (source: string): Promise<{code: number | null; said: string}> => {
  const file = path.join(dir, 'links.ts');
  fs.writeFileSync(file, source.replaceAll('$BASE', base));
  return new Promise(resolve => {
    // Not spawnSync: the server above lives in this process and must keep answering.
    const child = spawn(process.execPath, [SCRIPT], {env: {...process.env, ZERO_LINKS_FILE: file}});
    let said = '';
    child.stdout.on('data', (chunk: Buffer) => (said += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (said += chunk.toString()));
    child.on('close', code => resolve({code, said}));
  });
};
const LINKS = [
  "export const SUPPORT_EMAIL = 'hello@lossless.dev';",
  "export const PRIVACY_POLICY_URL = '$BASE/privacy';",
  "export const BUG_REPORT_URL =\n  '$BASE/moved';",
  "export const TERMS_URL = '$BASE/terms';",
].join('\n');

it('passes when every link answers 200 (after redirects) and the Terms hold the purchase section', async () => {
  termsBody = '<h2>If you buy zero Pro</h2>';
  const result = await run(LINKS);
  expect(result.said).toMatch(/3 links answer 200/);
  expect(result.code).toBe(0);
});

it('fails on a link that answers 404, and names it', async () => {
  termsBody = '<h2>If you buy zero Pro</h2>';
  const result = await run(`${LINKS}\nexport const PLAY_STORE_URL = '$BASE/gone';`);
  expect(result.said).toMatch(/FAILED PLAY_STORE_URL .*\/gone: status 404/);
  expect(result.code).toBe(1);
});

it('fails when the Terms page lacks the purchase section', async () => {
  termsBody = '<h2>Terms</h2>';
  const result = await run(LINKS);
  expect(result.said).toMatch(/FAILED TERMS_URL .*does not hold "If you buy zero Pro"/);
  expect(result.code).toBe(1);
});

it('fails when a server cannot be reached, when there is no Terms link, and when a URL has no name to check it by', async () => {
  termsBody = '<h2>If you buy zero Pro</h2>';
  const dead = await run(`${LINKS}\nexport const DISCORD_UPDATES_URL = 'http://127.0.0.1:1/x';`);
  expect(dead.said).toMatch(/FAILED DISCORD_UPDATES_URL/);
  expect(dead.code).toBe(1);
  expect((await run("export const PRIVACY_POLICY_URL = '$BASE/privacy';")).said).toMatch(/no TERMS_URL/);
  const unnamed = await run(`${LINKS}\nexport const MORE = {help: '$BASE/gone'};`);
  expect(unnamed.said).toMatch(/read 3 named URL\(s\) but the file holds 4/);
  expect(unnamed.code).toBe(1);
});

it('reads every URL in the real links file', () => {
  const source = fs.readFileSync(fromRoot('src', 'constants', 'links.ts'), 'utf8');
  const named = source.match(/export const \w+\s*=\s*'https?:\/\/[^']+'/g) ?? [];
  expect(named.length).toBeGreaterThan(0);
  expect(named).toHaveLength((source.match(/'https?:\/\/[^']+'/g) ?? []).length);
  expect(source).toMatch(/export const TERMS_URL =/);
});
