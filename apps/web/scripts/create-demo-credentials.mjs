// Print the environment lines that define the demo user's sign-in secrets.
//
//   node scripts/create-demo-credentials.mjs '<password>'
//
// The bcrypt hash contains "$". Docker Compose reads the single-quoted value
// literally. Next.js expands "$" even inside quotes, so apps/web/.env needs the
// escaped form printed by the --next flag.

import { randomBytes } from "node:crypto";

import bcrypt from "bcryptjs";

const MIN_PASSWORD_LENGTH = 8;
const COST = 12;

const args = process.argv.slice(2);
const forNext = args.includes("--next");
const password = args.find((arg) => arg !== "--next");

if (!password || password.length < MIN_PASSWORD_LENGTH) {
  console.error(`Usage: node scripts/create-demo-credentials.mjs '<password, ${MIN_PASSWORD_LENGTH}+ characters>' [--next]`);
  process.exit(1);
}

const hash = await bcrypt.hash(password, COST);

console.log(`AUTH_SECRET=${randomBytes(32).toString("hex")}`);
console.log(`HEDONIX_AUTH_PASSWORD_HASH=${forNext ? hash.replaceAll("$", "\\$") : `'${hash}'`}`);
