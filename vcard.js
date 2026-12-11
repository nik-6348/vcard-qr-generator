/**
 * Builds a clean, standards-compliant vCard 3.0 payload optimized for instant
 * native iOS and Android camera scanning (opens Contacts directly with no redirect).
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

function buildVCard(contact = {}) {
  const firstName = (contact.firstName || '').trim();
  const lastName = (contact.lastName || '').trim();
  const company = (contact.company || '').trim();
  const title = (contact.title || '').trim();
  const phone = (contact.phone || '').trim();
  const workPhone = (contact.workPhone || '').trim();
  const email = (contact.email || '').trim();
  const website = normalizeWebsite(contact.website);
  const address = (contact.address || '').trim();
  const note = (contact.note || '').trim();

  const fullName = [firstName, lastName].filter(Boolean).join(' ') || company;
  if (!fullName && !phone && !email && !website && !address) {
    throw new Error('Provide at least a name, company, phone, email, website, or address.');
  }

  const lines = ['BEGIN:VCARD', 'VERSION:3.0'];

  // Structured N field ensures reliable First/Last name pre-population on iOS Contacts.
  if (firstName || lastName) {
    lines.push(`N:${escapeVCardValue(lastName)};${escapeVCardValue(firstName)};;;`);
    lines.push(`FN:${escapeVCardValue(fullName)}`);
  } else if (company) {
    lines.push('N:;;;;');
    lines.push(`FN:${escapeVCardValue(company)}`);
    lines.push('X-ABShowAs:COMPANY');
  } else {
    lines.push('N:;;;;');
    lines.push(`FN:${escapeVCardValue(email || phone || website || address)}`);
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
  if (address) {
    lines.push(`ADR;TYPE=WORK:;;${escapeVCardValue(address)};;;;`);
  }
  if (note) {
    lines.push(`NOTE:${escapeVCardValue(note)}`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

module.exports = {
  buildVCard,
  escapeVCardValue,
  normalizeWebsite,
};
