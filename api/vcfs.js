const { buildVCard } = require('../vcard');
const { createVcfStore } = require('../vcf-store');
const { sendJson, parseJsonBody, getQueryParam } = require('../http-utils');

const vcfStore = createVcfStore();

module.exports = async function handler(req, res) {
  try {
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
  } catch (err) {
    sendJson(res, err.statusCode || 400, {
      error: err.message || 'Failed to manage contacts',
      code: err.code || undefined,
    });
  }
};
