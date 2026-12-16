import { describe, expect, it } from 'vitest';
import {
  categorySlug,
  describeOutcomes,
  isPublicHttpsUrl,
  overpassQuery,
  placeFromOsm,
  placeFromRow,
} from './place-import.service';

describe('OpenStreetMap places', () => {
  it('maps tags to the seeded categories', () => {
    expect(categorySlug('restaurants', { amenity: 'cafe' })).toBe('cafe');
    expect(categorySlug('restaurants', { amenity: 'pub' })).toBe('bars');
    expect(categorySlug('restaurants', { amenity: 'restaurant', cuisine: 'nepalese' })).toBe(
      'nepali',
    );
    expect(categorySlug('restaurants', { amenity: 'restaurant', cuisine: 'pizza' })).toBe(
      'fast-food',
    );
    expect(categorySlug('restaurants', { amenity: 'restaurant', cuisine: 'thai' })).toBe(
      'chinese-asian',
    );
    expect(categorySlug('restaurants', { amenity: 'restaurant' })).toBe('other');
    expect(categorySlug('stays', { tourism: 'guest_house' })).toBe('guest-houses');
    expect(categorySlug('stays', { tourism: 'motel' })).toBe('hotels');
    expect(categorySlug('shops', { shop: 'supermarket' })).toBe('grocery');
    expect(categorySlug('shops', { shop: 'mobile_phone' })).toBe('electronics');
    expect(categorySlug('shops', { shop: 'florist' })).toBe('other');
  });

  it('builds a listing from a node or a way, and skips unnamed places', () => {
    const shop = placeFromOsm('shops', {
      type: 'way',
      id: 42,
      center: { lat: 27.7, lon: 85.3 },
      tags: {
        shop: 'books',
        name: 'Pilgrims',
        'name:en': 'Pilgrims Book House',
        phone: '01 4441234; 9800000000',
      },
    });
    expect(shop).toMatchObject({
      externalId: 'way/42',
      name: 'Pilgrims Book House',
      lat: 27.7,
      lng: 85.3,
      category: 'books-stationery',
      phone: '014441234',
      website: null,
    });
    expect(shop?.description).toMatch(/^Shop\. .*OpenStreetMap contributors/);
    expect(
      placeFromOsm('shops', { type: 'node', id: 1, lat: 1, lon: 1, tags: { shop: 'x' } }),
    ).toBeNull();
    expect(
      placeFromOsm('shops', { type: 'node', id: 1, tags: { shop: 'x', name: 'A' } }),
    ).toBeNull();
  });

  it('maps services and education places to their categories', () => {
    expect(categorySlug('services', { amenity: 'dentist' })).toBe('health');
    expect(categorySlug('services', { amenity: 'bank' })).toBe('finance');
    expect(categorySlug('services', { shop: 'hairdresser' })).toBe('beauty');
    expect(categorySlug('services', { shop: 'car_repair' })).toBe('vehicles');
    expect(categorySlug('services', { shop: 'laundry' })).toBe('repairs');
    expect(categorySlug('education', { amenity: 'kindergarten' })).toBe('kindergartens');
    expect(categorySlug('education', { amenity: 'university' })).toBe('colleges');
    expect(categorySlug('education', { amenity: 'driving_school' })).toBe('training');
    expect(
      placeFromOsm('services', {
        type: 'node',
        id: 7,
        lat: 27.7,
        lon: 85.3,
        tags: { shop: 'tailor', name: 'Ram Tailors' },
      })?.description,
    ).toMatch(/^Service\./);
  });
});

describe('Spreadsheet places', () => {
  const categories = new Set(['cafe', 'nepali', 'other']);

  it('keeps known categories, cleans contacts and splits features', () => {
    const place = placeFromRow(
      {
        name: 'Momo Corner',
        lat: 27.71234567,
        lng: 85.3123,
        category: 'Nepali',
        phone: '01-4412345, 9800000000',
        website: 'momocorner.example.com',
        features: 'Wi-Fi; Takeaway | Delivery',
        city: 'Thamel',
      },
      categories,
    );
    expect(place).toMatchObject({
      externalId: 'momo-corner@27.7123,85.3123',
      category: 'nepali',
      phone: '014412345',
      website: 'https://momocorner.example.com',
      features: ['Wi-Fi', 'Takeaway', 'Delivery'],
      description: 'Momo Corner in Thamel.',
    });
  });

  it('falls back to "other" for an unknown category', () => {
    expect(
      placeFromRow({ name: 'X', lat: 1, lng: 2, category: 'Spaceships' }, categories).category,
    ).toBe('other');
  });
});

describe('Overpass', () => {
  it('queries the sector around a point', () => {
    const q = overpassQuery('restaurants', { lat: 27.7, lng: 85.3, radiusKm: 1.5, limit: 50 });
    expect(q).toMatch(/^\[out:json\]\[timeout:\d+\];\(/);
    expect(q).toContain('(around:1500,27.7,85.3)');
    expect(q).toContain('out tags center qt 50;');
  });

  it('explains what each server said', () => {
    expect(
      describeOutcomes([
        { host: 'a.example', outcome: 'busy', status: 429 },
        { host: 'b.example', outcome: 'slow' },
      ]),
    ).toBe('a.example busy (429), b.example too slow');
  });
});

describe('isPublicHttpsUrl', () => {
  it('keeps public https servers and refuses internal ones', () => {
    expect(isPublicHttpsUrl('https://overpass.private.coffee/api/interpreter')).toBe(true);
    expect(isPublicHttpsUrl('http://overpass-api.de/api/interpreter')).toBe(false);
    expect(isPublicHttpsUrl('https://localhost/api')).toBe(false);
    expect(isPublicHttpsUrl('https://127.0.0.1/api')).toBe(false);
    expect(isPublicHttpsUrl('https://169.254.169.254/latest')).toBe(false);
    expect(isPublicHttpsUrl('https://10.0.0.5/x')).toBe(false);
    expect(isPublicHttpsUrl('https://[::1]/x')).toBe(false);
    expect(isPublicHttpsUrl('https://user:pw@example.com/x')).toBe(false);
    expect(isPublicHttpsUrl('not a url')).toBe(false);
  });
});
