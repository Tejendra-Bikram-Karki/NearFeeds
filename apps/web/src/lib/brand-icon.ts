/**
 * The NearFeeds logo mark as standalone SVG, for PNG app icons. It has the same
 * shapes and colours as components/logo.tsx and app/icon.svg: change all three together.
 */

/** Added to icon addresses. Icons are cached for a long time, so raise it when the artwork changes. */
export const ICON_VERSION = '2';

const GRADIENT =
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6629fa"/><stop offset="1" stop-color="#9b6bff"/></linearGradient></defs>';

/** The outlined pin, drawn in a 24 by 24 box. */
const PIN =
  '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.2" fill="#fff"/>';

/** The logo as it looks in the header: a rounded tile with the orange dot on its corner. */
export const BADGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -2 34 34">${GRADIENT}<rect width="32" height="32" rx="12" fill="url(#g)"/><g transform="translate(8 8) scale(.66667)">${PIN}</g><circle cx="29" cy="3" r="5" fill="#fff"/><circle cx="29" cy="3" r="3" fill="#fe8502"/></svg>`;

/**
 * The logo filling the whole square, for phones that cut icons to their own shape.
 * The dot moves in next to the pin, inside the middle 80% that is never cut off.
 */
export const FULL_BLEED_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${GRADIENT}<rect width="32" height="32" fill="url(#g)"/><g transform="translate(7.6 7.6) scale(.7)">${PIN}</g><circle cx="22.7" cy="9.3" r="3" fill="#fff"/><circle cx="22.7" cy="9.3" r="1.9" fill="#fe8502"/></svg>`;
