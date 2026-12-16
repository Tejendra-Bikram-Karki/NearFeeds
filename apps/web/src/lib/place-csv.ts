/** One place read from a spreadsheet, ready for the import API. */
export interface PlaceRow {
  name: string;
  lat: number;
  lng: number;
  category?: string;
  address?: string;
  city?: string;
  phone?: string;
  website?: string;
  hours?: string;
  description?: string;
  features?: string;
}

/** Column names people use, mapped to ours. */
const ALIASES: Record<string, keyof PlaceRow> = {
  name: 'name',
  title: 'name',
  business: 'name',
  lat: 'lat',
  latitude: 'lat',
  lng: 'lng',
  lon: 'lng',
  long: 'lng',
  longitude: 'lng',
  category: 'category',
  type: 'category',
  address: 'address',
  street: 'address',
  city: 'city',
  area: 'city',
  town: 'city',
  phone: 'phone',
  mobile: 'phone',
  telephone: 'phone',
  website: 'website',
  url: 'website',
  hours: 'hours',
  opening_hours: 'hours',
  openinghours: 'hours',
  description: 'description',
  about: 'description',
  features: 'features',
  amenities: 'features',
};

export const PLACE_CSV_TEMPLATE =
  'name,lat,lng,category,address,city,phone,website,hours,description,features\n' +
  'Momo Corner,27.7149,85.3109,nepali,Chaksibari Marg,Thamel,+97714412345,https://example.com,Daily 10:00-21:00,Steamed and fried momo,Takeaway; Delivery\n';

/** Splits CSV text into rows of cells (quotes, escaped quotes and newlines in quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\t') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

/**
 * Reads places from CSV with a header row. Rows without a name or with an
 * unusable position are reported by line number instead of imported.
 */
export function placesFromCsv(text: string): { rows: PlaceRow[]; problems: string[] } {
  const [header, ...body] = parseCsv(text);
  if (!header) return { rows: [], problems: ['The file is empty.'] };
  const columns = header.map(
    (h) =>
      ALIASES[
        h
          .trim()
          .toLowerCase()
          .replace(/[\s-]+/g, '_')
      ] ?? null,
  );
  const missing = (['name', 'lat', 'lng'] as const).filter((k) => !columns.includes(k));
  if (missing.length) {
    return {
      rows: [],
      problems: [
        `Add the column${missing.length > 1 ? 's' : ''} ${missing.join(', ')} to the first row.`,
      ],
    };
  }
  const rows: PlaceRow[] = [];
  const problems: string[] = [];
  body.forEach((cells, i) => {
    const raw: Partial<Record<keyof PlaceRow, string>> = {};
    columns.forEach((key, c) => {
      const value = cells[c]?.trim();
      if (key && value) raw[key] = value;
    });
    const lat = Number(raw.lat);
    const lng = Number(raw.lng);
    const line = i + 2;
    if (!raw.name) return void problems.push(`Line ${line}: no name.`);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      return void problems.push(
        `Line ${line} (${raw.name}): latitude and longitude are not numbers.`,
      );
    }
    const row: PlaceRow = { name: raw.name.slice(0, 150), lat, lng };
    for (const key of [
      'category',
      'address',
      'city',
      'phone',
      'website',
      'hours',
      'description',
      'features',
    ] as const) {
      if (raw[key]) row[key] = raw[key];
    }
    rows.push(row);
  });
  return { rows, problems };
}
