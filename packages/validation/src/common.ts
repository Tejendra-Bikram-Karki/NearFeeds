import { clampRadiusKm, MAX_RADIUS_KM, MIN_RADIUS_KM } from '@nearfeeds/constants';
import { z } from 'zod';

export const uuidSchema = z.uuid();

/** WGS84 latitude and longitude in decimal degrees. */
export const coordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type Coordinates = z.infer<typeof coordinatesSchema>;

/** A discovery radius in kilometres, within the supported range. */
export const radiusKmSchema = z
  .number()
  .min(MIN_RADIUS_KM)
  .max(MAX_RADIUS_KM)
  .transform((km) => clampRadiusKm(km));
