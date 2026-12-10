/**
 * Builds a standards-compliant vCard 3.0 payload optimized for native iOS and Android camera scanners.
 * Supports optional Base64 PHOTO embedding for .vcf files / hosted vCard QR flows.
 */

function escapeVCardValue(value) {
  if (!value) return '';
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function normalizeWebsite(url) {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function stripDataUrlPrefix(input) {
  if (!input) return '';
  const trimmed = String(input).trim();
  const match = trimmed.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/s);
  if (match) {
    return match[2].replace(/\s+/g, '');
  }
  return trimmed.replace(/\s+/g, '');
}

function buildVCard(contact = {}, options = {}) {
  const includePhoto = options.includePhoto !== false;

  const firstName = (contact.firstName || '').trim();
  const lastName = (contact.lastName || '').trim();
  const company = (contact.company || '').trim();
  const title = (contact.title || '').trim();
  const phone = (contact.phone || '').trim();
  const workPhone = (contact.workPhone || '').trim();
  const email = (contact.email || '').trim();
  const website = normalizeWebsite(contact.website);
  const street = (contact.street || '').trim();
  const city = (contact.city || '').trim();
  const state = (contact.state || '').trim();
  const postalCode = (contact.postalCode || '').trim();
  const country = (contact.country || '').trim();
  const note = (contact.note || '').trim();
  const photoBase64 = includePhoto ? stripDataUrlPrefix(contact.photoBase64) : '';
  const photoType = (contact.photoType || 'JPEG').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'JPEG';

  const fullName = [firstName, lastName].filter(Boolean).join(' ') || company;
  if (!fullName && !phone && !email && !website) {
    throw new Error('Provide at least a name, company, phone, email, or website.');
  }

  const lines = ['BEGIN:VCARD', 'VERSION:3.0'];

  // Structured N field is required by iOS Contacts parser for reliable pre-population.
  if (firstName || lastName) {
    lines.push(`N:${escapeVCardValue(lastName)};${escapeVCardValue(firstName)};;;`);
    lines.push(`FN:${escapeVCardValue(fullName)}`);
  } else if (company) {
    lines.push('N:;;;;');
    lines.push(`FN:${escapeVCardValue(company)}`);
    lines.push('X-ABShowAs:COMPANY');
  } else {
    lines.push('N:;;;;');
    lines.push(`FN:${escapeVCardValue(email || phone || website)}`);
  }

  if (company) {
    lines.push(`ORG:${escapeVCardValue(company)}`);
  }
  if (title) {
    lines.push(`TITLE:${escapeVCardValue(title)}`);
  }
  if (phone) {
    lines.push(`TEL;TYPE=CELL,VOICE:${phone}`);
  }
  if (workPhone) {
    lines.push(`TEL;TYPE=WORK,VOICE:${workPhone}`);
  }
  if (email) {
    lines.push(`EMAIL;TYPE=INTERNET,WORK:${email}`);
  }
  if (website) {
    lines.push(`URL:${website}`);
  }
  if (street || city || state || postalCode || country) {
    lines.push(
      `ADR;TYPE=WORK:;;${escapeVCardValue(street)};${escapeVCardValue(city)};${escapeVCardValue(state)};${escapeVCardValue(postalCode)};${escapeVCardValue(country)}`
    );
  }
  if (note) {
    lines.push(`NOTE:${escapeVCardValue(note)}`);
  }
  if (photoBase64) {
    lines.push(`PHOTO;ENCODING=b;TYPE=${photoType}:${photoBase64}`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

module.exports = {
  buildVCard,
  escapeVCardValue,
  normalizeWebsite,
  stripDataUrlPrefix,
};
