# vCard QR Code Generator

Generate scannable Contact QR codes (vCard 3.0) with Company Name, Website, Email, Phone, Photo Avatar, and **auto-hosted `.vcf` contacts** (Save, List, Delete).

## Features
- **Offline Direct QR**: Scanning with iOS or Android camera opens Contacts pre-filled with Name, Company, Website, Email, Phone, Address, and Note.
- **Auto-Hosted `.vcf` URL QR**: Click **Save & Auto-Host `.vcf`** to publish `/c/<slug>.vcf` (including your embedded 256×256 JPEG profile photo), list all saved contacts, or delete them anytime.
- **Center Avatar Overlay**: Optionally displays your photo/logo in the center of the QR code (automatically uses Error Correction `H` and bakes into SVG & PNG downloads).

## Run Locally
```bash
npm install
npm start
# Open http://127.0.0.1:3456
```
Locally, saved `.vcf` contacts are stored in `.data/vcfs/`.

## Deploy on Vercel (with Auto-Host, List & Delete)
1. Import this repository at https://vercel.com/new (or connect `nik-6348/vcard-qr-generator`).
2. In your Vercel project dashboard, open **Storage → Create Database → Blob → Connect to Project** (sets `BLOB_READ_WRITE_TOKEN` automatically).
3. Redeploy. Saved `.vcf` contacts are stored in Vercel Blob and served at `https://<your-domain>/c/<slug>.vcf` with `Content-Type: text/vcard; charset=utf-8`.

*(You can also commit static `.vcf` files directly to `public/contact.vcf` — `vercel.json` serves `/*.vcf` with `text/vcard` headers automatically.)*
