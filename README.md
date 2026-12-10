# vCard QR Code Generator

Generate scannable Contact QR codes (vCard 3.0) with Company Name, Website, Email, Phone, and Photo Avatar support.

## Features
- **Offline Direct QR**: Scanning with iOS or Android camera opens Contacts pre-filled with Name, Company, Website, Email, Phone, Address, and Note.
- **Hosted `.vcf` URL QR**: Point a clean QR code to a hosted `.vcf` file (with an embedded 256×256 JPEG profile photo) so scanning populates the **profile picture** directly in the user's phone Contacts.
- **Center Avatar Overlay**: Optionally displays your photo/logo in the center of the QR code (automatically uses Error Correction `H` and bakes into SVG & PNG downloads).

## Run Locally
```bash
npm install
npm run dev
# Open http://127.0.0.1:3456
```

## Deploy to Vercel
1. Import this repository at https://vercel.com/new (Framework Preset: **Other**).
2. Click **Deploy** — `public/index.html` and `api/qr.js` work automatically.

## Host Your `.vcf` (for Contact Profile Pic)
1. Open your deployed site, upload your profile pic, fill in your details, and click **Download .vcf**.
2. Place the downloaded file at `public/contact.vcf` (or `public/yourname.vcf`).
3. Commit and push to GitHub (Vercel auto-deploys; `vercel.json` serves `.vcf` with `Content-Type: text/vcard`).
4. In the app, switch to **Hosted .vcf URL QR**, enter `https://<your-vercel-domain>/contact.vcf`, and download your QR PNG/SVG.
