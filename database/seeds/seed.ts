import { config } from 'dotenv';
import { createPrismaClient } from '../src/client';
import { grantSuperAdmin, seedAccess } from './access';
import { seedBilling, seedPages, STARTER_PACKAGES } from './billing';
import { FEATURE_FLAGS, SECTORS, seedCatalogue } from './catalogue';
import { JOB_CATEGORIES, LOCALITIES, seedDiscovery, WORLD_LOCALITIES } from './discovery';
import { PHASE_1_SYSTEM_SETTINGS } from './system-settings';
import { LANGUAGES, SKILLS, seedTaxonomy } from './taxonomy';

config({ path: ['../.env', '.env'], quiet: true });

function log(line: string): void {
  process.stdout.write(`${line}\n`);
}

async function main(): Promise<void> {
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is not set');

  const prisma = createPrismaClient({ connectionString: url });
  try {
    for (const setting of PHASE_1_SYSTEM_SETTINGS) {
      await prisma.systemSetting.upsert({
        where: { key: setting.key },
        create: {
          key: setting.key,
          value: setting.value as never,
          description: setting.description,
        },
        // Keep admin-changed values; only refresh the description.
        update: { description: setting.description },
      });
    }
    log(`Seeded ${PHASE_1_SYSTEM_SETTINGS.length} system settings.`);

    const access = await seedAccess(prisma);
    log(`Seeded ${access.permissions} permissions and ${access.roles} system roles.`);

    await seedCatalogue(prisma);
    log(`Seeded sectors (${SECTORS.length}) and feature flags (${FEATURE_FLAGS.length}).`);

    await seedTaxonomy(prisma);
    log(`Seeded languages (${LANGUAGES.length}) and starter skills (${SKILLS.length}).`);

    await seedDiscovery(prisma);
    log(
      `Seeded job categories (${JOB_CATEGORIES.length}) and localities (${LOCALITIES.length + WORLD_LOCALITIES.length}).`,
    );

    await seedBilling(prisma);
    await seedPages(prisma);
    log(`Seeded ${STARTER_PACKAGES.length} starter packages, payment methods and public pages.`);

    const adminEmail = process.env['SEED_SUPER_ADMIN_EMAIL']?.trim().toLowerCase();
    if (adminEmail) {
      const granted = await grantSuperAdmin(prisma, adminEmail);
      log(
        granted
          ? `Granted Super Admin to ${adminEmail}.`
          : `No account for ${adminEmail} yet. Register it, then run db:seed again.`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  process.exit(1);
});
