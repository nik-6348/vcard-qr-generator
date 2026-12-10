const { generateQrResponse } = require('../qr-service');
const { sendJson, parseJsonBody } = require('../http-utils');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const body = await parseJsonBody(req);
    const result = await generateQrResponse(body);
    sendJson(res, 200, result);
  } catch (err) {
    sendJson(res, 400, { error: err.message || 'Failed to generate QR code' });
  }
};
