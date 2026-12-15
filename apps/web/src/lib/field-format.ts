import type { SectorFieldValue } from '@nearfeeds/constants';

/** How a saved value reads on a card or a listing page. */
export function formatFieldValue(type: string, value: SectorFieldValue): string {
  if (type === 'yes_no') return value ? 'Yes' : 'No';
  if (type === 'date' && typeof value === 'string') {
    const d = new Date(`${value}T00:00:00`);
    return Number.isNaN(d.getTime())
      ? value
      : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  if (type === 'number' && typeof value === 'number') return value.toLocaleString();
  return String(value);
}
