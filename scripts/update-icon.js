import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const imgPath = path.join(rootDir, 'public', 'gatekeep-logo.jpg');
const buf = fs.readFileSync(imgPath);
const b64 = buf.toString('base64');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%">
  <defs>
    <clipPath id="circleClip">
      <circle cx="256" cy="256" r="256" />
    </clipPath>
  </defs>
  <image href="data:image/jpeg;base64,${b64}" width="512" height="512" clip-path="url(#circleClip)" preserveAspectRatio="xMidYMid slice" />
</svg>`;

fs.writeFileSync(path.join(rootDir, 'public', 'icon.svg'), svg, 'utf-8');
console.log('Successfully generated public/icon.svg with circular-clipped logo.');
