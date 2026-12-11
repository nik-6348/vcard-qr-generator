const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const QRCode = require('qrcode');
const { buildVCard, escapeVCardValue, normalizeWebsite, stripDataUrlPrefix } = require('./vcard');
const { embedCenterAvatarInSvg } = require('./qr-service');
const { createVcfStore, sanitizeSlug, parseVCardSummary, getStorageMode } = require('./vcf-store');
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

test('sanitizeSlug and parseVCardSummary normalize slugs and extract fields', () => {
  assert.equal(sanitizeSlug('Kuldeep Sharma.vcf'), 'kuldeep-sharma');
  assert.equal(sanitizeSlug('', 'Acme Studio'), 'acme-studio');

  const vcf = buildVCard({
    firstName: 'Kuldeep',
    company: 'Acme Studio',
    email: 'hi@acme.com',
    phone: '+919876543210',
    website: 'acme.com',
    photoBase64: 'data:image/jpeg;base64,AAAA',
  });
  const summary = parseVCardSummary(vcf);
  assert.equal(summary.name, 'Kuldeep');
  assert.equal(summary.company, 'Acme Studio');
  assert.equal(summary.email, 'hi@acme.com');
  assert.equal(summary.phone, '+919876543210');
  assert.equal(summary.website, 'https://acme.com');
  assert.equal(summary.hasPhoto, true);
});

test('vcf-store local mode supports save, list, get, and delete', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vcf-store-test-'));
  try {
    const store = createVcfStore({ env: {}, localDir: tmpDir });
    assert.equal(store.mode, 'local');

    const vcfContent = buildVCard({
      firstName: 'Kuldeep',
      company: 'Acme Studio',
      email: 'hi@acme.com',
      photoBase64: 'data:image/jpeg;base64,AAAA',
    });

    const saved = await store.saveVcf({ slug: 'kuldeep', vcfContent });
    assert.equal(saved.slug, 'kuldeep');
    assert.equal(saved.pathname, '/c/kuldeep.vcf');
    assert.equal(saved.hasPhoto, true);

    const listed = await store.listVcfs();
    assert.equal(listed.configured, true);
    assert.equal(listed.items.length, 1);
    assert.equal(listed.items[0].slug, 'kuldeep');

    const fetched = await store.getVcf('kuldeep');
    assert.match(fetched.content, /ORG:Acme Studio/);

    const deleted = await store.deleteVcf('kuldeep');
    assert.equal(deleted.ok, true);
    assert.equal((await store.listVcfs()).items.length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('vcf-store blob mode and unconfigured Vercel mode behave properly', async () => {
  assert.equal(getStorageMode({ VERCEL: '1' }), 'unconfigured');
  assert.equal(getStorageMode({ VERCEL: '1', BLOB_READ_WRITE_TOKEN: 'tok' }), 'blob');

  const unconfigured = createVcfStore({ env: { VERCEL: '1' } });
  const unconfList = await unconfigured.listVcfs();
  assert.equal(unconfList.configured, false);
  await assert.rejects(() => unconfigured.saveVcf({ slug: 'x', vcfContent: 'BEGIN:VCARD' }), {
    code: 'STORAGE_NOT_CONFIGURED',
  });

  const createMockBlobClient = (storeAccess) => {
    const memoryBlobs = new Map();
    const checkAccess = (opts) => {
      if (opts?.access !== storeAccess) {
        throw new Error(`Vercel Blob: Cannot use ${opts?.access} access on a ${storeAccess} store.`);
      }
    };
    return {
      async put(pathname, content, opts) {
        checkAccess(opts);
        const url = `https://blob.test/${pathname}`;
        memoryBlobs.set(pathname, { pathname, url, size: content.length, uploadedAt: new Date().toISOString(), content });
        return { url, pathname };
      },
      async list() {
        return { blobs: Array.from(memoryBlobs.values()) };
      },
      async get(pathname, opts) {
        checkAccess(opts);
        const b = memoryBlobs.get(pathname);
        if (!b) return null;
        return {
          statusCode: 200,
          stream: new Response(b.content).body,
          blob: b,
        };
      },
      async head(pathname) {
        const b = memoryBlobs.get(pathname);
        if (!b) throw new Error('Not found');
        return b;
      },
      async del(pathname) {
        memoryBlobs.delete(pathname);
      },
    };
  };

  for (const storeAccess of ['private', 'public']) {
    const blobStore = createVcfStore({
      env: { VERCEL: '1', BLOB_READ_WRITE_TOKEN: 'tok' },
      blobClient: createMockBlobClient(storeAccess),
    });

    const vcfContent = buildVCard({ firstName: 'Asha', company: 'Beta Corp', photoBase64: 'data:image/jpeg;base64,AAAA' });
    const saved = await blobStore.saveVcf({ slug: 'asha', vcfContent });
    assert.equal(saved.storageMode, 'blob');
    assert.equal(saved.pathname, '/c/asha.vcf');

    const listRes = await blobStore.listVcfs();
    assert.equal(listRes.items.length, 1);
    assert.equal(listRes.items[0].name, 'Asha');
    assert.equal(listRes.items[0].hasPhoto, true);

    const got = await blobStore.getVcf('asha');
    assert.match(got.content, /ORG:Beta Corp/);

    await blobStore.deleteVcf('asha');
    assert.equal((await blobStore.listVcfs()).items.length, 0);
  }
});

test('server handles /, /api/qr, /api/vcfs save/list/delete, and /c/:slug.vcf', async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const testSlug = `test-contact-${Date.now()}`;

  const requestJson = (method, reqPath, payload) =>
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
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
        }
      );
      req.on('error', reject);
      if (payload) req.write(JSON.stringify(payload));
      req.end();
    });

  try {
    const home = await requestJson('GET', '/');
    assert.equal(home.status, 200);
    assert.ok(home.body.includes('Contact vCard QR Code Generator'));

    const qrRes = await requestJson('POST', '/api/qr', {
      mode: 'hosted',
      hostedUrl: `127.0.0.1:${port}/c/${testSlug}.vcf`,
      contact: {
        firstName: 'Kuldeep',
        company: 'Acme Studio',
        email: 'hi@acme.com',
        website: 'acme.com',
        photoBase64: 'data:image/jpeg;base64,AAAA',
      },
      options: { errorCorrectionLevel: 'M', showCenterAvatar: true, avatarShape: 'rounded' },
    });
    assert.equal(qrRes.status, 200);
    const qrJson = JSON.parse(qrRes.body);
    assert.equal(qrJson.errorCorrectionLevel, 'H');
    assert.ok(qrJson.svg.includes('<image href="data:image/jpeg;base64,AAAA"'));

    const saveRes = await requestJson('POST', '/api/vcfs', {
      slug: testSlug,
      contact: {
        firstName: 'Kuldeep',
        company: 'Acme Studio',
        email: 'hi@acme.com',
        photoBase64: 'data:image/jpeg;base64,AAAA',
      },
    });
    assert.equal(saveRes.status, 201);
    const saved = JSON.parse(saveRes.body);
    assert.equal(saved.pathname, `/c/${testSlug}.vcf`);

    const listRes = await requestJson('GET', '/api/vcfs');
    assert.equal(listRes.status, 200);
    const listed = JSON.parse(listRes.body);
    assert.ok(listed.items.some((i) => i.slug === testSlug));

    const vcfRes = await requestJson('GET', `/c/${testSlug}.vcf`);
    assert.equal(vcfRes.status, 200);
    assert.match(vcfRes.headers['content-type'], /text\/vcard/);
    assert.match(vcfRes.body, /PHOTO;ENCODING=b;TYPE=JPEG:AAAA/);

    const delRes = await requestJson('DELETE', `/api/vcfs?slug=${testSlug}`);
    assert.equal(delRes.status, 200);

    const afterDel = await requestJson('GET', `/c/${testSlug}.vcf`);
    assert.equal(afterDel.status, 404);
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
