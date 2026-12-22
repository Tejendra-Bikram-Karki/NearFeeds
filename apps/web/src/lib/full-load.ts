/**
 * Opens a page with a full load instead of an in-app navigation. Use it whenever
 * someone signs in or out: Next keeps pages it fetched ahead in memory, so
 * "/employer" fetched while signed out is remembered as "go to log in". Following
 * that after signing in leaves an empty log in card on screen for good. A full load
 * starts clean, and after signing out it also drops the member's pages.
 */
export function fullLoad(path: string): void {
  window.location.assign(path);
}
