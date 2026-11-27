/** Indian grouping: 2240000 -> ₹22,40,000 */
export function inr(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const neg = n < 0;
  const s = Math.round(Math.abs(n)).toString();
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (neg ? "-₹" : "₹") + (rest ? rest + "," : "") + last3;
}
/** Lakh shorthand: 2240000 -> ₹22.4L */
export function lakh(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return `₹${(n / 100000).toFixed(digits).replace(/\.0+$/, "")}L`;
}
export const pct = (x: number | null | undefined, digits = 0) =>
  x === null || x === undefined || !Number.isFinite(x) ? "—" : `${(x * 100).toFixed(digits)}%`;
export const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
export const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
