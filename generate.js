#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const QRCode = require('qrcode');
const { buildVCard } = require('./vcard');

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
      'Usage: node generate.js --first "First" --last "Last" --company "Acme" --title "CEO" --phone "+919876543210" --email "hi@acme.com" --website "https://acme.com" --address "123 Business Park, Mumbai" --out contact-qr.png'
    );
    process.exit(0);
  }

  const vcard = buildVCard({
    firstName: args.first,
    lastName: args.last,
    company: args.company,
    title: args.title,
    phone: args.phone,
    workPhone: args.workPhone,
    email: args.email,
    website: args.website,
    address: args.address,
    note: args.note,
  });

  const outPath = path.resolve(args.out || 'contact-qr.png');
  const ext = path.extname(outPath).toLowerCase();

  if (ext === '.svg') {
    const svg = await QRCode.toString(vcard, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
    fs.writeFileSync(outPath, svg, 'utf8');
  } else {
    await QRCode.toFile(outPath, vcard, { errorCorrectionLevel: 'M', margin: 2, width: 640 });
  }

  console.log(`Saved QR code to ${outPath}`);
  console.log('--- vCard 3.0 Payload ---');
  console.log(vcard);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
