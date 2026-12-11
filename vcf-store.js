const fs = require('node:fs');
const path = require('node:path');
const { put, list, del, head, get } = require('@vercel/blob');

const BLOB_PREFIX = 'vcfs/';
const DEFAULT_LOCAL_DIR = path.join(__dirname, '.data', 'vcfs');

function sanitizeSlug(rawInput, fallbackText = '') {
  const candidate = String(rawInput || fallbackText || 'contact')
    .trim()
    .toLowerCase()
    .replace(/\.vcf$/i, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return candidate || 'contact';
}

function unescapeVCardText(val) {
  return String(val || '')
    .replace(/\\n/gi, ' ')
    .replace(/\\([,;\\])/g, '$1')
    .trim();
}

function parseVCardSummary(vcfText) {
  const text = String(vcfText || '');
  const getField = (prefixRegex) => {
    const line = text
      .split(/\r?\n/)
      .find((l) => prefixRegex.test(l));
    if (!line) return '';
    const idx = line.indexOf(':');
    return idx >= 0 ? unescapeVCardText(line.slice(idx + 1)) : '';
  };

  return {
    name: getField(/^FN:/i),
    company: getField(/^ORG:/i),
    phone: getField(/^TEL[;:]/i),
    email: getField(/^EMAIL[;:]/i),
    website: getField(/^URL:/i),
    hasPhoto: /^PHOTO[;:]/im.test(text),
  };
}

function getStorageMode(env = process.env) {
  if (env.BLOB_READ_WRITE_TOKEN) return 'blob';
  if (env.VERCEL) return 'unconfigured';
  return 'local';
}

function createStorageNotConfiguredError() {
  const err = new Error(
    'Cloud storage is not connected on Vercel yet. In Vercel Dashboard open Storage → Create Database → Blob → Connect to Project, then redeploy.'
  );
  err.code = 'STORAGE_NOT_CONFIGURED';
  err.statusCode = 503;
  return err;
}

function isAccessMismatchError(err) {
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('private store') ||
    msg.includes('public store') ||
    msg.includes('cannot use public access') ||
    msg.includes('cannot use private access')
  );
}

async function streamToText(stream) {
  if (!stream) return '';
  return new Response(stream).text();
}

function createVcfStore({
  env = process.env,
  localDir = DEFAULT_LOCAL_DIR,
  blobClient = { put, list, del, head, get },
  fetchImpl = globalThis.fetch,
} = {}) {
  const mode = getStorageMode(env);
  let detectedBlobAccess = env.BLOB_ACCESS === 'public' ? 'public' : 'private';

  async function withBlobAccessRetry(fn) {
    try {
      return await fn(detectedBlobAccess);
    } catch (err) {
      if (!isAccessMismatchError(err)) throw err;
      const fallbackAccess = detectedBlobAccess === 'private' ? 'public' : 'private';
      const result = await fn(fallbackAccess);
      detectedBlobAccess = fallbackAccess;
      return result;
    }
  }

  async function readBlobText(pathname, fallbackUrl) {
    if (typeof blobClient.get === 'function') {
      const result = await withBlobAccessRetry((access) =>
        blobClient.get(pathname, { access, useCache: false })
      );
      if (!result || result.statusCode === 304) return null;
      return streamToText(result.stream);
    }

    if (fallbackUrl) {
      const resp = await fetchImpl(fallbackUrl);
      if (!resp.ok) return null;
      return resp.text();
    }
    return null;
  }

  function ensureLocalDir() {
    fs.mkdirSync(localDir, { recursive: true });
  }

  function localFilePath(slug) {
    return path.join(localDir, `${slug}.vcf`);
  }

  async function saveVcf({ slug, fallbackName, vcfContent }) {
    const cleanSlug = sanitizeSlug(slug, fallbackName);
    const pathname = `/c/${cleanSlug}.vcf`;
    const summary = parseVCardSummary(vcfContent);

    if (mode === 'unconfigured') {
      throw createStorageNotConfiguredError();
    }

    if (mode === 'blob') {
      const blob = await withBlobAccessRetry((access) =>
        blobClient.put(`${BLOB_PREFIX}${cleanSlug}.vcf`, vcfContent, {
          access,
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'text/vcard; charset=utf-8',
        })
      );
      return {
        slug: cleanSlug,
        pathname,
        blobUrl: blob.url,
        size: Buffer.byteLength(vcfContent, 'utf8'),
        updatedAt: new Date().toISOString(),
        storageMode: mode,
        ...summary,
      };
    }

    ensureLocalDir();
    const target = localFilePath(cleanSlug);
    fs.writeFileSync(target, vcfContent, 'utf8');
    const stat = fs.statSync(target);
    return {
      slug: cleanSlug,
      pathname,
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
      storageMode: mode,
      ...summary,
    };
  }

  async function listVcfs() {
    if (mode === 'unconfigured') {
      return { storageMode: mode, configured: false, items: [] };
    }

    if (mode === 'blob') {
      const result = await blobClient.list({ prefix: BLOB_PREFIX, limit: 100 });
      const vcfBlobs = (result.blobs || [])
        .filter((b) => b.pathname.endsWith('.vcf'))
        .sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));

      const items = await Promise.all(
        vcfBlobs.map(async (b) => {
          const slug = path.basename(b.pathname, '.vcf');
          let summary = { name: slug, company: '', phone: '', email: '', website: '', hasPhoto: false };
          try {
            const content = await readBlobText(b.pathname, b.url);
            if (content) {
              summary = parseVCardSummary(content);
            }
          } catch {
            // Keep minimal listing if blob read fails
          }
          return {
            slug,
            pathname: `/c/${slug}.vcf`,
            blobUrl: b.url,
            size: b.size,
            updatedAt: new Date(b.uploadedAt).toISOString(),
            ...summary,
          };
        })
      );

      return { storageMode: mode, configured: true, items };
    }

    ensureLocalDir();
    const files = fs.readdirSync(localDir).filter((f) => f.endsWith('.vcf'));
    const items = files
      .map((file) => {
        const full = path.join(localDir, file);
        const stat = fs.statSync(full);
        const slug = path.basename(file, '.vcf');
        const content = fs.readFileSync(full, 'utf8');
        return {
          slug,
          pathname: `/c/${slug}.vcf`,
          size: stat.size,
          updatedAt: stat.mtime.toISOString(),
          ...parseVCardSummary(content),
        };
      })
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

    return { storageMode: mode, configured: true, items };
  }

  async function getVcf(rawSlug) {
    const cleanSlug = sanitizeSlug(rawSlug);
    if (!cleanSlug) return null;

    if (mode === 'unconfigured') {
      throw createStorageNotConfiguredError();
    }

    if (mode === 'blob') {
      const blobPath = `${BLOB_PREFIX}${cleanSlug}.vcf`;
      try {
        const content = await readBlobText(blobPath);
        if (!content) return null;
        return { slug: cleanSlug, content };
      } catch {
        return null;
      }
    }

    const target = localFilePath(cleanSlug);
    if (!fs.existsSync(target)) return null;
    return {
      slug: cleanSlug,
      content: fs.readFileSync(target, 'utf8'),
    };
  }

  async function deleteVcf(rawSlug) {
    const cleanSlug = sanitizeSlug(rawSlug);
    if (mode === 'unconfigured') {
      throw createStorageNotConfiguredError();
    }

    if (mode === 'blob') {
      await blobClient.del(`${BLOB_PREFIX}${cleanSlug}.vcf`);
      return { ok: true, slug: cleanSlug };
    }

    const target = localFilePath(cleanSlug);
    if (!fs.existsSync(target)) {
      const err = new Error(`Contact "${cleanSlug}.vcf" not found.`);
      err.statusCode = 404;
      throw err;
    }
    fs.unlinkSync(target);
    return { ok: true, slug: cleanSlug };
  }

  return {
    mode,
    saveVcf,
    listVcfs,
    getVcf,
    deleteVcf,
  };
}

module.exports = {
  createVcfStore,
  sanitizeSlug,
  parseVCardSummary,
  getStorageMode,
};
