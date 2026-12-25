import { createHash } from 'node:crypto';

const pin = process.argv[2]?.trim();
if (!pin || !/^\d{6}$/.test(pin)) {
  console.error('Usage: node scripts/hash-pin.mjs <6-stelliger-pin>');
  process.exit(1);
}

const hash = createHash('sha256').update(`badi-darts-v1:${pin}`).digest('hex');
console.log(hash);
