const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { generateQrResponse } = require('./qr-service');
const { sendJson, parseJsonBody } = require('./http-utils');

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '127.0.0.1';

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const pathname = urlObj.pathname;

    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/qr') {
      const body = await parseJsonBody(req);
      const result = await generateQrResponse(body);
      sendJson(res, 200, result);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (err) {
    sendJson(res, err.statusCode || 400, {
      error: err.message || 'Request failed',
    });
  }
});

if (!process.env.VERCEL && require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`vCard QR Generator running at http://${HOST}:${PORT}`);
  });
}

module.exports = server;
