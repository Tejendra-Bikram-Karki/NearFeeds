import { z } from 'zod';

/** A platform admin's change to a sector. */
export const sectorUpdateSchema = z
  .object({
    isActive: z.boolean().optional(),
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(500).optional(),
    sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Change at least one field.');
export type SectorUpdateInput = z.output<typeof sectorUpdateSchema>;
