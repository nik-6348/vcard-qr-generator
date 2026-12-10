const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { generateQrResponse } = require('./qr-service');
const { buildVCard } = require('./vcard');
const { createVcfStore } = require('./vcf-store');
const { sendJson, parseJsonBody, getQueryParam } = require('./http-utils');

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '127.0.0.1';

let latestVcf = '';
const vcfStore = createVcfStore();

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

    if (req.method === 'GET' && pathname === '/contact.vcf') {
      const staticContactPath = path.join(__dirname, 'public', 'contact.vcf');
      const content = fs.existsSync(staticContactPath)
        ? fs.readFileSync(staticContactPath, 'utf8')
        : latestVcf;
      if (!content) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('No contact generated yet.');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/vcard; charset=utf-8',
        'Content-Disposition': 'inline; filename="contact.vcf"',
        'Cache-Control': 'public, max-age=0, must-revalidate',
      });
      res.end(content);
      return;
    }

    // Serve saved auto-hosted .vcf contacts: /c/<slug>.vcf or /api/vcf?slug=<slug>
    const hostedMatch = pathname.match(/^\/c\/([a-zA-Z0-9_-]+)\.vcf$/);
    if (req.method === 'GET' && (hostedMatch || pathname === '/api/vcf')) {
      const slug = hostedMatch ? hostedMatch[1] : getQueryParam(req, 'slug');
      if (!slug) {
        sendJson(res, 400, { error: 'Missing contact slug' });
        return;
      }
      const record = await vcfStore.getVcf(slug);
      if (!record) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Contact .vcf not found.');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/vcard; charset=utf-8',
        'Content-Disposition': `inline; filename="${record.slug}.vcf"`,
        'Cache-Control': 'public, max-age=0, must-revalidate',
      });
      res.end(record.content);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/qr') {
      const body = await parseJsonBody(req);
      const result = await generateQrResponse(body);
      latestVcf = result.vcard;
      sendJson(res, 200, result);
      return;
    }

    if (pathname === '/api/vcfs') {
      if (req.method === 'GET') {
        const listResult = await vcfStore.listVcfs();
        sendJson(res, 200, listResult);
        return;
      }
      if (req.method === 'POST') {
        const body = await parseJsonBody(req);
        const contact = body.contact || {};
        const vcfContent = buildVCard(contact, { includePhoto: true });
        const fallbackName =
          [contact.firstName, contact.lastName].filter(Boolean).join('-') ||
          contact.company ||
          'contact';
        const saved = await vcfStore.saveVcf({
          slug: body.slug,
          fallbackName,
          vcfContent,
        });
        sendJson(res, 201, saved);
        return;
      }
      if (req.method === 'DELETE') {
        const body = await parseJsonBody(req).catch(() => ({}));
        const slug = getQueryParam(req, 'slug') || body.slug;
        if (!slug) {
          sendJson(res, 400, { error: 'Missing slug to delete' });
          return;
        }
        const deleted = await vcfStore.deleteVcf(slug);
        sendJson(res, 200, deleted);
        return;
      }
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (err) {
    sendJson(res, err.statusCode || 400, {
      error: err.message || 'Request failed',
      code: err.code || undefined,
    });
  }
});

if (!process.env.VERCEL && require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`vCard QR Generator running at http://${HOST}:${PORT}`);
  });
}

module.exports = server;
