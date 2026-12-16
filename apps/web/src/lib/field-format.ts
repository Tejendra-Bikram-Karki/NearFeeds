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
  if (type === 'multi_choice' && typeof value === 'string') return value.split('; ').join(', ');
  if (type === 'time' && typeof value === 'string' && /^\d{2}:\d{2}/.test(value)) {
    const [h, m] = value.split(':').map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return String(value);
}
