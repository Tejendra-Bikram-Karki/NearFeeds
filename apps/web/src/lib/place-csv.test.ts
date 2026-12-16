import { describe, expect, it } from 'vitest';
import { parseCsv, PLACE_CSV_TEMPLATE, placesFromCsv } from './place-csv';

describe('place CSV', () => {
  it('handles quotes, commas and newlines inside cells', () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"\nthere'],
    ]);
  });

  it('reads the template and common column names', () => {
    expect(placesFromCsv(PLACE_CSV_TEMPLATE).rows[0]).toMatchObject({
      name: 'Momo Corner',
      lat: 27.7149,
      lng: 85.3109,
      category: 'nepali',
      features: 'Takeaway; Delivery',
    });
    const { rows } = placesFromCsv('Title,Latitude,Longitude,Opening hours\nCafe,1.5,2.5,9-5');
    expect(rows).toEqual([{ name: 'Cafe', lat: 1.5, lng: 2.5, hours: '9-5' }]);
  });

  it('reports rows it cannot use and missing columns', () => {
    expect(placesFromCsv('name,lat,lng\n,1,2\nShop,abc,2\nOk,1,2').problems).toEqual([
      'Line 2: no name.',
      'Line 3 (Shop): latitude and longitude are not numbers.',
    ]);
    expect(placesFromCsv('name,city\nA,B').problems[0]).toMatch(/lat, lng/);
  });
});
