const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const test = require('node:test');

const script = path.join(__dirname, 'miniServer.js');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mini-preview-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function start(t, cwd, args, input = '') {
  const child = spawn(process.execPath, [script, ...args], { cwd, timeout: 10000 });
  t.after(() => child.kill());
  child.stdin.end(input);
  let errors = '';
  child.stderr.on('data', (data) => { errors += data; });
  const lines = readline.createInterface({ input: child.stdout });
  for await (const line of lines) {
    const match = line.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (match) return new URL(match[0]);
  }
  assert.fail(`Preview did not start: ${errors}`);
}

test('guided prompts retry invalid input and default to index.html', async (t) => {
  const dir = fixture(t);
  fs.writeFileSync(path.join(dir, 'index.html'), '<h1>Preview</h1>');
  const url = await start(t, dir, [], 'missing.html\n\ninvalid\n0\n');
  const response = await fetch(url);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(await response.text(), '<h1>Preview</h1>');
});

test('one file only, with binary bytes, HEAD, method handling and reload after edits', async (t) => {
  const dir = fixture(t);
  const bytes = Buffer.from([137, 80, 78, 71, 0, 255]);
  const file = path.join(dir, 'sample image.PNG');
  fs.writeFileSync(file, bytes);
  fs.writeFileSync(path.join(dir, 'other.txt'), 'other');
  const url = await start(t, dir, [file, '0']);
  const response = await fetch(url);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  const head = await fetch(url, { method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), String(bytes.length));
  assert.equal(await head.text(), '');
  assert.equal((await fetch(new URL('other.txt', url))).status, 404);
  const post = await fetch(url, { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
  fs.unlinkSync(file);
  assert.equal((await fetch(url)).status, 404);
  if (fs.constants.O_NOFOLLOW) {
    fs.symlinkSync('other.txt', file);
    assert.equal((await fetch(url)).status, 500);
    fs.unlinkSync(file);
  }
  fs.writeFileSync(file, 'replaced');
  assert.equal(await (await fetch(url)).text(), 'replaced');
});

test('invalid options, closed input and busy ports exit cleanly', async (t) => {
  const dir = fixture(t);
  fs.writeFileSync(path.join(dir, 'index.html'), 'test');
  const url = await start(t, dir, ['index.html', '0']);
  for (const [args, expected] of [
    [[], /cancelled/],
    [['.'], /single file/],
    [['missing'], /Cannot read/],
    [['index.html', '65536'], /65535/],
    [['index.html', '3000x'], /65535/],
    [['index.html', url.port], /busy/],
  ]) {
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd: dir, input: '', encoding: 'utf8', timeout: 3000,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, expected);
    assert.doesNotMatch(result.stdout, /Preview ready/);
  }
});
