/**
 * FILE: src/scripts/staff.ts
 * PURPOSE: Manage staff accounts from the command line.
 *
 *   npm run staff:create -- someone@example.com "Their Name"
 *   npm run staff:reset-password -- someone@example.com
 *   npm run staff:disable -- someone@example.com
 *   npm run staff:enable -- someone@example.com
 *
 * Staff accounts are separate from customer accounts, and there is
 * deliberately no way to create one from the website. New accounts
 * and resets get a random password that is printed once; it is never
 * stored or logged anywhere else. Resetting and disabling sign the
 * account out everywhere.
 *
 * This changes the database in backend/.env's DATABASE_URL, so check
 * which database that is before running it.
 */

// Entry point: load backend/.env first (existing variables win).
import "dotenv/config";

import "../runtimeEnvironment.js";
import { createStaffAccount, resetStaffPassword, setStaffDisabled } from "../admin/staffAuth.js";
import { prisma } from "../db/prisma.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USAGE = [
  "Usage:",
  '  npm run staff:create -- someone@example.com "Their Name"',
  "  npm run staff:reset-password -- someone@example.com",
  "  npm run staff:disable -- someone@example.com",
  "  npm run staff:enable -- someone@example.com",
].join("\n");

function printPassword(email: string, password: string): void {
  console.log(`\nSign in at /admin/login as ${email} with this password:\n\n    ${password}\n`);
  console.log("It is shown only this once. Keep it in a password manager.");
}

async function run(action: string | undefined, email: string | undefined, name: string | undefined): Promise<number> {
  if (!email || !EMAIL_PATTERN.test(email.trim())) {
    console.error(USAGE);
    return 1;
  }

  switch (action) {
    case "create": {
      const created = await createStaffAccount({ email, displayName: name?.trim() || null });
      if (!created) {
        console.error(`${email} is already a staff account. Use staff:reset-password for a new password.`);
        return 1;
      }
      console.log(`Created the staff account ${email}.`);
      printPassword(email, created.password);
      return 0;
    }
    case "reset-password": {
      const reset = await resetStaffPassword(email);
      if (!reset) {
        console.error(`No staff account with the email ${email}.`);
        return 1;
      }
      console.log(`New password for ${email}; any open sessions have been signed out.`);
      printPassword(email, reset.password);
      return 0;
    }
    case "disable":
    case "enable": {
      const result = await setStaffDisabled(email, action === "disable");
      if (result === "not_found") {
        console.error(`No staff account with the email ${email}.`);
        return 1;
      }
      console.log(action === "disable" ? `${email} can no longer sign in.` : `${email} can sign in again.`);
      return 0;
    }
    default:
      console.error(USAGE);
      return 1;
  }
}

const [action, email, name] = process.argv.slice(2);
try {
  process.exitCode = await run(action, email, name);
} catch (error) {
  console.error("Could not update the staff account:", error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
