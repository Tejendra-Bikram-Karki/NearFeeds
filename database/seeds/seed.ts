import { config } from 'dotenv';
import { createPrismaClient } from '../src/client';
import { PHASE_1_SYSTEM_SETTINGS } from './system-settings';

config({ path: ['../.env', '.env'], quiet: true });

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
    process.stdout.write(`Seeded ${PHASE_1_SYSTEM_SETTINGS.length} system settings.\n`);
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
