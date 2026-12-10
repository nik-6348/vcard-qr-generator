const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const QRCode = require('qrcode');
const { buildVCard, escapeVCardValue, normalizeWebsite, stripDataUrlPrefix } = require('./vcard');
const { server, embedCenterAvatarInSvg } = require('./scripts/dev-server');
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

test('stripDataUrlPrefix strips data URI prefix and whitespace', () => {
  assert.equal(stripDataUrlPrefix('data:image/jpeg;base64,/9j/ 4AAQ=='), '/9j/4AAQ==');
  assert.equal(stripDataUrlPrefix('  abc123==  '), 'abc123==');
});

test('buildVCard includes company, website, email, phone, and structured N field', () => {
  const vcard = buildVCard({
    firstName: 'Kuldeep',
    lastName: 'Sharma',
    company: 'Acme, Inc.',
    email: 'kuldeep@acme.com',
    website: 'acme.com',
    phone: '+919876543210',
  });

  assert.match(vcard, /^BEGIN:VCARD\r\nVERSION:3\.0\r\n/);
  assert.match(vcard, /\r\nN:Sharma;Kuldeep;;;\r\n/);
  assert.match(vcard, /\r\nFN:Kuldeep Sharma\r\n/);
  assert.match(vcard, /\r\nORG:Acme\\, Inc\.\r\n/);
  assert.match(vcard, /\r\nTEL;TYPE=CELL,VOICE:\+919876543210\r\n/);
  assert.match(vcard, /\r\nEMAIL;TYPE=INTERNET,WORK:kuldeep@acme\.com\r\n/);
  assert.match(vcard, /\r\nURL:https:\/\/acme\.com\r\n/);
  assert.match(vcard, /\r\nEND:VCARD$/);
});

test('buildVCard embeds PHOTO when includePhoto is true and omits it when false', () => {
  const contact = {
    firstName: 'Kuldeep',
    company: 'Acme Studio',
    photoBase64: 'data:image/jpeg;base64,AAAA',
    photoType: 'JPEG',
  };

  const withPhoto = buildVCard(contact, { includePhoto: true });
  const withoutPhoto = buildVCard(contact, { includePhoto: false });

  assert.match(withPhoto, /\r\nPHOTO;ENCODING=b;TYPE=JPEG:AAAA\r\n/);
  assert.doesNotMatch(withoutPhoto, /PHOTO;/);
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

test('embedCenterAvatarInSvg injects clipPath and image element into SVG', async () => {
  const rawSvg = await QRCode.toString('https://example.com/contact.vcf', { type: 'svg', errorCorrectionLevel: 'H' });
  const decorated = embedCenterAvatarInSvg(rawSvg, 'data:image/jpeg;base64,AAAA', 'JPEG', 'circle', '#ffffff');

  assert.ok(decorated.includes('clipPath id="qr-avatar-clip"'));
  assert.ok(decorated.includes('<image href="data:image/jpeg;base64,AAAA"'));
  assert.ok(decorated.includes('<circle'));
});

test('POST /api/qr supports hosted mode, center avatar ECC H upgrade, and GET /contact.vcf', async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const qrRes = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: '/api/qr',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(body) }));
        }
      );
      req.on('error', reject);
      req.write(
        JSON.stringify({
          mode: 'hosted',
          hostedUrl: 'acme.com/kuldeep.vcf',
          contact: {
            firstName: 'Kuldeep',
            company: 'Acme Studio',
            email: 'hi@acme.com',
            website: 'acme.com',
            photoBase64: 'data:image/jpeg;base64,AAAA',
          },
          options: {
            errorCorrectionLevel: 'M',
            showCenterAvatar: true,
            avatarShape: 'rounded',
          },
        })
      );
      req.end();
    });

    assert.equal(qrRes.status, 200);
    assert.equal(qrRes.json.mode, 'hosted');
    assert.equal(qrRes.json.qrPayload, 'https://acme.com/kuldeep.vcf');
    assert.equal(qrRes.json.errorCorrectionLevel, 'H');
    assert.equal(qrRes.json.hasPhoto, true);
    assert.ok(qrRes.json.svg.includes('<image href="data:image/jpeg;base64,AAAA"'));
    assert.match(qrRes.json.vcard, /PHOTO;ENCODING=b;TYPE=JPEG:AAAA/);

    const vcfRes = await new Promise((resolve, reject) => {
      http
        .get(`http://127.0.0.1:${port}/contact.vcf`, (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
        })
        .on('error', reject);
    });

    assert.equal(vcfRes.status, 200);
    assert.match(vcfRes.headers['content-type'], /text\/vcard/);
    assert.match(vcfRes.body, /PHOTO;ENCODING=b;TYPE=JPEG:AAAA/);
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

