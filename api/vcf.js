const { createVcfStore } = require('../vcf-store');
const { sendJson, getQueryParam } = require('../http-utils');

const vcfStore = createVcfStore();

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const slug = getQueryParam(req, 'slug');
    if (!slug) {
      sendJson(res, 400, { error: 'Missing contact slug' });
      return;
    }

    const record = await vcfStore.getVcf(slug);
    if (!record) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Contact .vcf not found.');
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${record.slug}.vcf"`);
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    res.end(record.content);
  } catch (err) {
    sendJson(res, err.statusCode || 500, {
      error: err.message || 'Failed to load contact .vcf',
      code: err.code || undefined,
    });
  }
};
