/** Date helpers for demonstration data (offsets are relative to today so demo data never goes stale). */
export const day = (offset: number) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
