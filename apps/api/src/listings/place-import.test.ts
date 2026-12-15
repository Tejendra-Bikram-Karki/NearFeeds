import { describe, expect, it } from 'vitest';
import { categorySlug, placeFromOsm } from './place-import.service';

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
});
