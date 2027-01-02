/* Hands the product saved on the Add Product page back to the form that opened it. */
import type { InvoiceProduct } from '@/lib/api';

let held: InvoiceProduct | null = null;

export const holdCreatedProduct = (product: InvoiceProduct | null) => { held = product; };

/* Reading it clears it, so one product is added once */
export const takeCreatedProduct = () => {
  const product = held;
  held = null;
  return product;
};
