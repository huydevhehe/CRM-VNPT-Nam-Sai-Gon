/** Tính tiền thuế VAT và giá đã gồm VAT từ giá chưa thuế + VAT%. */
export function computeVatAmounts(price: number | null, vatPercent: number | null) {
  if (price === null || vatPercent === null) return null;
  const taxAmount = Math.round((price * vatPercent) / 100);
  return { taxAmount, priceWithVat: price + taxAmount };
}
