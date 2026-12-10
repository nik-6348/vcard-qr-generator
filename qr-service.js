const QRCode = require('qrcode');
const { buildVCard, normalizeWebsite, stripDataUrlPrefix } = require('./vcard');

function embedCenterAvatarInSvg(svgString, photoBase64, photoType = 'JPEG', shape = 'circle', bgColor = '#ffffff') {
  const cleanB64 = stripDataUrlPrefix(photoBase64);
  if (!cleanB64) return svgString;

  const vbMatch = svgString.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  const size = vbMatch ? Number(vbMatch[1]) : 100;
  const center = size / 2;
  const badgeSize = size * 0.24;
  const pad = size * 0.025;
  const imgSize = badgeSize - pad * 2;
  const imgX = center - imgSize / 2;
  const imgY = center - imgSize / 2;
  const badgeX = center - badgeSize / 2;
  const badgeY = center - badgeSize / 2;
  const mime = photoType.toLowerCase() === 'png' ? 'image/png' : 'image/jpeg';
  const dataUri = `data:${mime};base64,${cleanB64}`;

  const clipMarkup =
    shape === 'rounded'
      ? `<rect x="${imgX}" y="${imgY}" width="${imgSize}" height="${imgSize}" rx="${imgSize * 0.2}" ry="${imgSize * 0.2}" />`
      : `<circle cx="${center}" cy="${center}" r="${imgSize / 2}" />`;

  const backingMarkup =
    shape === 'rounded'
      ? `<rect x="${badgeX}" y="${badgeY}" width="${badgeSize}" height="${badgeSize}" rx="${badgeSize * 0.22}" ry="${badgeSize * 0.22}" fill="${bgColor}" />`
      : `<circle cx="${center}" cy="${center}" r="${badgeSize / 2}" fill="${bgColor}" />`;

  const overlay = `<defs><clipPath id="qr-avatar-clip">${clipMarkup}</clipPath></defs>${backingMarkup}<image href="${dataUri}" x="${imgX}" y="${imgY}" width="${imgSize}" height="${imgSize}" preserveAspectRatio="xMidYMid slice" clip-path="url(#qr-avatar-clip)" />`;

  return svgString.replace('</svg>', `${overlay}</svg>`);
}

async function generateQrResponse({ contact = {}, mode = 'direct', hostedUrl = '', options = {} } = {}) {
  const vcardWithPhoto = buildVCard(contact, { includePhoto: true });
  const vcardCompact = buildVCard(contact, { includePhoto: false });

  let qrPayload = vcardCompact;
  if (mode === 'hosted') {
    const normalizedHosted = normalizeWebsite(hostedUrl);
    if (!normalizedHosted) {
      throw new Error('Enter a hosted .vcf URL for Hosted QR mode.');
    }
    qrPayload = normalizedHosted;
  }

  const dark = /^#[0-9a-fA-F]{6}$/.test(options.dark) ? options.dark : '#0f172a';
  const light = /^#[0-9a-fA-F]{6}$/.test(options.light) ? options.light : '#ffffff';
  const showCenterAvatar = Boolean(options.showCenterAvatar && stripDataUrlPrefix(contact.photoBase64));
  const avatarShape = options.avatarShape === 'rounded' ? 'rounded' : 'circle';

  // Enforce High (H) error correction when a center avatar covers part of the QR grid.
  const requestedEcl = ['L', 'M', 'Q', 'H'].includes(options.errorCorrectionLevel)
    ? options.errorCorrectionLevel
    : 'M';
  const errorCorrectionLevel = showCenterAvatar ? 'H' : requestedEcl;

  const qrOpts = {
    errorCorrectionLevel,
    margin: 2,
    width: 512,
    color: { dark, light },
  };

  const [rawSvg, pngDataUrl] = await Promise.all([
    QRCode.toString(qrPayload, { ...qrOpts, type: 'svg' }),
    QRCode.toDataURL(qrPayload, qrOpts),
  ]);

  const svg = showCenterAvatar
    ? embedCenterAvatarInSvg(rawSvg, contact.photoBase64, contact.photoType, avatarShape, light)
    : rawSvg;

  return {
    mode,
    qrPayload,
    vcard: vcardWithPhoto,
    vcardCompact,
    hasPhoto: Boolean(stripDataUrlPrefix(contact.photoBase64)),
    errorCorrectionLevel,
    qrByteLength: Buffer.byteLength(qrPayload, 'utf8'),
    vcfByteLength: Buffer.byteLength(vcardWithPhoto, 'utf8'),
    svg,
    pngDataUrl,
  };
}

module.exports = {
  embedCenterAvatarInSvg,
  generateQrResponse,
};
