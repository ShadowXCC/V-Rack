/**
 * Creates an admin account and the demo lab without going through the setup
 * wizard, so a contributor can get a populated instance in one command.
 *
 * Development only — it prints the password it sets, which is the whole point
 * and also exactly why it must never be run against a real instance.
 *
 *   npm run seed:dev -- [username] [password]
 */

import { db } from "../db";
import { users } from "../db/schema";
import { hashPassword } from "../lib/auth/password";
import { seedDemoLab } from "../lib/demo/seed";
import { newId } from "../lib/id";
import { getSettings, updateSettings } from "../lib/settings";

const username = process.argv[2] ?? "admin";
const password = process.argv[3] ?? "demo-password-1234";

async function main() {
  const existing = await db.select({ id: users.id }).from(users).limit(1).get();
  if (existing) {
    console.error(
      "An account already exists. Delete the data directory first if you want a clean seed.",
    );
    process.exit(1);
  }

  const { hash, salt } = await hashPassword(password);
  await db.insert(users).values({
    id: newId(),
    username,
    passwordHash: hash,
    passwordSalt: salt,
  });

  await getSettings();
  await updateSettings({
    siteTitle: "My Homelab",
    tagline: "Documented with V-Rack",
    setupComplete: true,
  });

  await seedDemoLab();

  console.log(`Seeded. Sign in as "${username}" with password "${password}".`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
