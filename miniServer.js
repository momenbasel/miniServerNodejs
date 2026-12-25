const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const host = '127.0.0.1';
const usage = 'Usage: node miniServer.js [file] [port]\nRun without arguments for prompts. Port 0 picks a free port.';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf'
};

function checkFile(input) {
  const file = path.resolve(input);
  try {
    if (!fs.lstatSync(file).isFile()) throw new Error('Choose a single file instead of a directory or link.');
    fs.accessSync(file, fs.constants.R_OK);
  } catch (error) {
    if (!error.code) throw error;
    throw new Error(`Cannot read ${JSON.stringify(file)}. Check the path and permissions.`);
  }
  return file;
}

function checkPort(input) {
  if (!/^\d+$/.test(input) || Number(input) > 65535) {
    throw new Error('Enter a port from 1 to 65535, or 0 for an available port.');
  }
  return Number(input);
}

async function promptOptions() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.once('SIGINT', () => rl.close());
  const lines = rl[Symbol.asyncIterator]();

  async function ask(label, fallback, validate) {
    while (true) {
      process.stdout.write(`${label} [${fallback}]: `);
      const { value, done } = await lines.next();
      if (done) throw new Error('Input closed. Preview cancelled.');
      try {
        return validate(value.trim() || fallback);
      } catch (error) {
        console.error(error.message);
      }
    }
  }

  try {
    console.log('miniServer | Local file preview');
    const file = await ask('File path', 'index.html', checkFile);
    const port = await ask('Port', '3000', checkPort);
    return { file, port };
  } finally {
    rl.close();
  }
}

function preview(file, port) {
  const type = types[path.extname(file).toLowerCase()] || 'application/octet-stream';
  let address;
  const server = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.once('finish', () => console.log(`${req.method} ${res.statusCode}`));

    function reply(status, body, contentType = 'text/plain; charset=utf-8') {
      res.writeHead(status, { 'Content-Type': contentType, 'Content-Length': Buffer.byteLength(body) });
      res.end(req.method === 'HEAD' ? undefined : body);
    }

    if (req.headers.host !== address.host) {
      return reply(403, 'Use the preview URL printed in your terminal.');
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.setHeader('Allow', 'GET, HEAD');
      return reply(405, 'Only GET and HEAD are supported.');
    }
    if (req.url.split('?')[0] !== '/') return reply(404, 'Only the selected file is available at /.');

    const flag = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK;
    fs.readFile(file, { flag }, (error, data) => {
      if (error) {
        const status = error.code === 'ENOENT' ? 404 : 500;
        return reply(status, 'Cannot read the selected file. Check it and reload.');
      }
      reply(200, data, type);
    });
  });

  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE'
      ? `Port ${port} is busy. Choose another port or use 0.`
      : `Could not start the preview: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    address = new URL(`http://${host}:${server.address().port}/`);
    console.log(`\nPreview ready\n  Open  ${address.href}\n  File  ${JSON.stringify(file)}`);
    console.log('Reload to see saved changes. Press Ctrl+C to stop.');
    process.once('SIGINT', () => server.close());
  });
}

async function main(args) {
  if (args[0] === '--help' || args[0] === '-h') return console.log(usage);
  if (args.length > 2) throw new Error(usage);
  const { file, port } = args.length
    ? { file: checkFile(args[0]), port: checkPort(args[1] ?? '3000') }
    : await promptOptions();
  preview(file, port);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
