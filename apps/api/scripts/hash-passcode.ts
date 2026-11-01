import bcrypt from 'bcryptjs';

const passcode = process.argv[2];

if (!passcode) {
  console.error('Usage: npm run hash-passcode <your-passcode>');
  process.exit(1);
}

const saltRounds = 12;
const hash = bcrypt.hashSync(passcode, saltRounds);

console.log('\nGenerated Bcrypt Hash:');
console.log(hash);
console.log('\nCopy and paste this into your PASSCODE_HASH in apps/api/.env or .env\n');
