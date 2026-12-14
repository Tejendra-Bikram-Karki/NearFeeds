import { config } from 'dotenv';
import { createPrismaClient } from '../src/client';
import { grantSuperAdmin } from './access';

config({ path: ['../.env', '.env'], quiet: true });

/**
 * Makes an existing account Super Admin, for local development and the very first
 * administrator: `pnpm admin:grant you@example.com`. Later grants go through the admin
 * screens, which are audited. Works the same in PowerShell, cmd and bash.
 */
async function main(): Promise<void> {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error('Usage: pnpm admin:grant you@example.com');
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is not set');
  const prisma = createPrismaClient({ connectionString: url });
  try {
    if (!(await grantSuperAdmin(prisma, email))) {
      throw new Error(`No account for ${email}. Register it first, then run this again.`);
    }
    process.stdout.write(
      `${email} is now Super Admin. Turn on two-factor sign-in at /account/security, log in again, then open /admin.\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
