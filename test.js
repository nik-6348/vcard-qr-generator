const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { buildVCard, escapeVCardValue, normalizeWebsite } = require('./vcard');
const { generateQrResponse } = require('./qr-service');
const server = require('./server');
const apiQrHandler = require('./api/qr');

test('escapeVCardValue escapes backslashes, semicolons, commas, and newlines', () => {
  assert.equal(escapeVCardValue('Acme; Co, Inc\\Test\nLine2'), 'Acme\\; Co\\, Inc\\\\Test\\nLine2');
});

test('normalizeWebsite adds https:// when missing', () => {
  assert.equal(normalizeWebsite('example.com'), 'https://example.com');
  assert.equal(normalizeWebsite('http://example.com'), 'http://example.com');
  assert.equal(normalizeWebsite('https://example.com'), 'https://example.com');
  assert.equal(normalizeWebsite(''), '');
});

test('buildVCard includes company, website, email, phone, single address, and structured N field', () => {
  const vcard = buildVCard({
    firstName: 'Kuldeep',
    lastName: 'Sharma',
    company: 'Acme, Inc.',
    title: 'Founder',
    email: 'kuldeep@acme.com',
    website: 'acme.com',
    phone: '+919876543210',
    address: '402 MG Road, Bengaluru',
    note: 'Met at summit',
  });

  assert.match(vcard, /^BEGIN:VCARD\r\nVERSION:3\.0\r\n/);
  assert.match(vcard, /\r\nN:Sharma;Kuldeep;;;\r\n/);
  assert.match(vcard, /\r\nFN:Kuldeep Sharma\r\n/);
  assert.match(vcard, /\r\nORG:Acme\\, Inc\.\r\n/);
  assert.match(vcard, /\r\nTITLE:Founder\r\n/);
  assert.match(vcard, /\r\nTEL;TYPE=CELL,VOICE:\+919876543210\r\n/);
  assert.match(vcard, /\r\nEMAIL;TYPE=INTERNET,WORK:kuldeep@acme\.com\r\n/);
  assert.match(vcard, /\r\nURL:https:\/\/acme\.com\r\n/);
  assert.match(vcard, /\r\nADR;TYPE=WORK:;;402 MG Road\\, Bengaluru;;;;\r\n/);
  assert.match(vcard, /\r\nNOTE:Met at summit\r\n/);
  assert.match(vcard, /\r\nEND:VCARD$/);
  assert.doesNotMatch(vcard, /PHOTO/);
});

test('buildVCard supports company-only contact with X-ABShowAs:COMPANY', () => {
  const vcard = buildVCard({
    company: 'Acme Studio',
    email: 'hello@acmestudio.com',
    website: 'https://acmestudio.com',
  });

  assert.match(vcard, /\r\nN:;;;;\r\n/);
  assert.match(vcard, /\r\nFN:Acme Studio\r\n/);
  assert.match(vcard, /\r\nX-ABShowAs:COMPANY\r\n/);
  assert.match(vcard, /\r\nORG:Acme Studio\r\n/);
});

test('buildVCard throws if all key fields are empty', () => {
  assert.throws(() => buildVCard({}), /Provide at least a name/);
});

test('generateQrResponse returns valid SVG, PNG data URL, and QR dimensions', async () => {
  const result = await generateQrResponse({
    contact: {
      firstName: 'Kuldeep',
      company: 'Acme Studio',
      email: 'hi@acme.com',
      website: 'acme.com',
      address: 'MG Road, Bengaluru',
    },
    options: { dark: '#1d4ed8', light: '#ffffff', errorCorrectionLevel: 'M' },
  });

  assert.ok(result.svg.includes('<svg'));
  assert.ok(result.pngDataUrl.startsWith('data:image/png;base64,'));
  assert.equal(result.errorCorrectionLevel, 'M');
  assert.ok(result.qrVersion >= 1);
  assert.ok(result.qrModules >= 21);
  assert.ok(result.byteLength > 50);
});

test('server handles GET / and POST /api/qr', async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const request = (method, reqPath, payload) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: reqPath,
          method,
          headers: payload ? { 'Content-Type': 'application/json' } : {},
        },
        (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => resolve({ status: res.statusCode, body }));
        }
      );
      req.on('error', reject);
      if (payload) req.write(JSON.stringify(payload));
      req.end();
    });

  try {
    const home = await request('GET', '/');
    assert.equal(home.status, 200);
    assert.ok(home.body.includes('Contact vCard QR Studio'));
    assert.ok(!home.body.includes('Photo Avatar'));

    const qrRes = await request('POST', '/api/qr', {
      contact: {
        firstName: 'Kuldeep',
        company: 'Acme Studio',
        email: 'hi@acme.com',
        website: 'acme.com',
        address: 'Bengaluru, India',
      },
    });
    assert.equal(qrRes.status, 200);
    const json = JSON.parse(qrRes.body);
    assert.ok(json.svg.includes('<svg'));
    assert.match(json.vcard, /ADR;TYPE=WORK:;;Bengaluru\\, India;;;;/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Vercel api/qr handler handles POST JSON body and rejects GET', async () => {
  const createMockRes = () => {
    const headers = {};
    let body = '';
    return {
      statusCode: 200,
      headers,
      setHeader(k, v) {
        headers[k.toLowerCase()] = v;
      },
      end(chunk) {
        body = chunk || '';
      },
      getBody() {
        return JSON.parse(body);
      },
    };
  };

  const getRes = createMockRes();
  await apiQrHandler({ method: 'GET' }, getRes);
  assert.equal(getRes.statusCode, 405);

  const postRes = createMockRes();
  await apiQrHandler(
    {
      method: 'POST',
      body: {
        contact: { firstName: 'Kuldeep', company: 'Acme Studio', email: 'hi@acme.com', website: 'acme.com' },
      },
    },
    postRes
  );
  assert.equal(postRes.statusCode, 200);
  const parsed = postRes.getBody();
  assert.ok(parsed.svg.includes('<svg'));
  assert.match(parsed.vcard, /ORG:Acme Studio/);
});
