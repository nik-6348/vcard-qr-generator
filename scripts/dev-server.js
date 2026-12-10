const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { embedCenterAvatarInSvg, generateQrResponse } = require('../qr-service');

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

let latestVcf = '';

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Request payload too large (max 1 MB)'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
      const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && req.url === '/contact.vcf') {
      if (!latestVcf) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('No contact generated yet.');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/vcard; charset=utf-8',
        'Content-Disposition': 'inline; filename="contact.vcf"',
      });
      res.end(latestVcf);
      return;
    }

    if (req.method === 'POST' && req.url === '/api/qr') {
      const body = await readJsonBody(req);
      const result = await generateQrResponse(body);
      latestVcf = result.vcard;
      sendJson(res, 200, result);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (err) {
    sendJson(res, 400, { error: err.message || 'Failed to generate QR code' });
  }
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`vCard QR Generator running at http://${HOST}:${PORT}`);
  });
}

module.exports = { server, embedCenterAvatarInSvg };
