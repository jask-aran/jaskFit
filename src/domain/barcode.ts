/** An EAN-8, UPC-A, EAN-13 or GTIN-14 with a right check digit, as one key per product (a UPC-A is an EAN-13 with a
    leading zero). The catalog Worker keys products the same way (worker/catalog/foods.js). */
export function barcodeKey(v: string | undefined): string | undefined {
  if (!v || !/^(\d{8}|\d{12,14})$/.test(v)) return undefined;
  const d = [...v].map(Number), check = d.pop()!, sum = d.reverse().reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0);
  if ((10 - sum % 10) % 10 !== check || !d.some(Boolean)) return undefined;
  return v.length === 12 ? "0" + v : v.length === 14 && v[0] === "0" ? v.slice(1) : v;
}
