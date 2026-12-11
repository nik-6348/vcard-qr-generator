const QRCode = require('qrcode');
const { buildVCard } = require('./vcard');

async function generateQrResponse({ contact = {}, options = {} } = {}) {
  const vcard = buildVCard(contact);
  const byteLength = Buffer.byteLength(vcard, 'utf8');

  if (byteLength > 2953) {
    throw new Error(`Contact data is ${byteLength} bytes (max QR capacity is 2,953 bytes). Shorten note or fields.`);
  }

  const dark = /^#[0-9a-fA-F]{6}$/.test(options.dark) ? options.dark : '#0f172a';
  const light = /^#[0-9a-fA-F]{6}$/.test(options.light) ? options.light : '#ffffff';
  const errorCorrectionLevel = ['L', 'M', 'Q', 'H'].includes(options.errorCorrectionLevel)
    ? options.errorCorrectionLevel
    : 'M';

  const qrMeta = QRCode.create(vcard, { errorCorrectionLevel });
  const qrOpts = {
    errorCorrectionLevel,
    margin: 2,
    width: 640,
    color: { dark, light },
  };

  const [svg, pngDataUrl] = await Promise.all([
    QRCode.toString(vcard, { ...qrOpts, type: 'svg' }),
    QRCode.toDataURL(vcard, qrOpts),
  ]);

  return {
    vcard,
    byteLength,
    errorCorrectionLevel,
    qrVersion: qrMeta.version,
    qrModules: qrMeta.modules.size,
    svg,
    pngDataUrl,
  };
}

module.exports = {
  generateQrResponse,
};
