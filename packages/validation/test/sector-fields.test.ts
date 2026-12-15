import { describe, expect, it } from 'vitest';
import { checkSectorFieldValues, sectorFieldsSchema } from '../src';

const fields = sectorFieldsSchema.parse([
  { key: 'seats', label: 'Seats', type: 'number', required: true },
  { key: 'fuel', label: 'Fuel', type: 'choice', options: ['Petrol', 'Diesel'] },
  { key: 'driver', label: 'Driver', type: 'yes_no' },
  { key: 'from', label: 'Available from', type: 'date' },
  { key: 'site', label: 'Booking page', type: 'link' },
]);

describe('sector field values', () => {
  it('keeps clean values and drops blanks and unknown keys', () => {
    expect(
      checkSectorFieldValues(fields, {
        seats: '4',
        fuel: 'Diesel',
        driver: false,
        from: '',
        site: 'https://example.com/book',
        other: 'x',
      }),
    ).toEqual({
      values: { seats: 4, fuel: 'Diesel', driver: false, site: 'https://example.com/book' },
      errors: [],
    });
  });

  it('reports each wrong or missing value against its field', () => {
    const { errors } = checkSectorFieldValues(fields, {
      fuel: 'Coal',
      from: 'soon',
      site: 'example',
    });
    expect(errors.map((e) => e.path)).toEqual([
      'fields.seats',
      'fields.fuel',
      'fields.from',
      'fields.site',
    ]);
  });

  it('refuses duplicate keys and choice fields without choices', () => {
    expect(
      sectorFieldsSchema.safeParse([
        { key: 'a1', label: 'A', type: 'text' },
        { key: 'a1', label: 'B', type: 'text' },
      ]).success,
    ).toBe(false);
    expect(
      sectorFieldsSchema.safeParse([{ key: 'c1', label: 'C', type: 'choice', options: ['x'] }])
        .success,
    ).toBe(false);
  });
});
