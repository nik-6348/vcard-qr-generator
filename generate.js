#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const QRCode = require('qrcode');
const { buildVCard, normalizeWebsite } = require('./vcard');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      i += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      'Usage: node generate.js --first "First" --last "Last" --company "Acme" --title "CEO" --phone "+919876543210" --email "hi@acme.com" --website "https://acme.com" [--photo avatar.jpg] [--hosted-url https://acme.com/contact.vcf] [--vcf-out contact.vcf] --out qr.png'
    );
    process.exit(0);
  }

  let photoBase64 = '';
  let photoType = 'JPEG';
  if (args.photo) {
    const photoPath = path.resolve(args.photo);
    const buf = fs.readFileSync(photoPath);
    photoBase64 = buf.toString('base64');
    photoType = path.extname(photoPath).toLowerCase() === '.png' ? 'PNG' : 'JPEG';
  }

  const contact = {
    firstName: args.first,
    lastName: args.last,
    company: args.company,
    title: args.title,
    phone: args.phone,
    workPhone: args.workPhone,
    email: args.email,
    website: args.website,
    street: args.street,
    city: args.city,
    state: args.state,
    postalCode: args.postalCode,
    country: args.country,
    note: args.note,
    photoBase64,
    photoType,
  };

  const vcardWithPhoto = buildVCard(contact, { includePhoto: true });
  const vcardCompact = buildVCard(contact, { includePhoto: false });
  const qrPayload = args['hosted-url'] ? normalizeWebsite(args['hosted-url']) : vcardCompact;

  if (args['vcf-out']) {
    const vcfPath = path.resolve(args['vcf-out']);
    fs.writeFileSync(vcfPath, vcardWithPhoto, 'utf8');
    console.log(`Saved .vcf (with photo if provided) to ${vcfPath}`);
  }

  const outPath = path.resolve(args.out || 'contact-qr.png');
  const ext = path.extname(outPath).toLowerCase();

  if (ext === '.svg') {
    const svg = await QRCode.toString(qrPayload, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
    fs.writeFileSync(outPath, svg, 'utf8');
  } else {
    await QRCode.toFile(outPath, qrPayload, { errorCorrectionLevel: 'M', margin: 2, width: 600 });
  }

  console.log(`Saved QR code to ${outPath}`);
  console.log(`QR payload mode: ${args['hosted-url'] ? 'hosted URL' : 'offline vCard 3.0'}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
