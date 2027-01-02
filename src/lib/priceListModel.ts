/* Price list form data: rows, loading saved rules, validation and the save payload (same rules as the web form). */
import { toDecimalText } from '@/lib/appTheme';

export type DiscountRow = { type: 'Percentage' | 'Fixed' | 'NoDiscount'; value: string };
export type Tier = { min: number; max: string; prices: Record<number, string> };
export type VariantBlock = { uid: number; label: string; tiers: Tier[] };
/* A block has either tiers, or one tier list per variant */
export type ProductBlock = { productUID: number; name: string; tiers: Tier[]; variants: VariantBlock[] };
/* A price column: a customer type, or uid 0 for specific customers */
export type PriceColumn = { uid: number; label: string };

export const newTier = (min = 1): Tier => ({ min, max: '', prices: {} });

export function blocksFromRules(rules: Array<Record<string, any>>): ProductBlock[] {
  const blocks: ProductBlock[] = [];
  for (const r of rules) {
    const productUID = Number(r.ProductUID);
    let block = blocks.find((b) => b.productUID === productUID);
    if (!block) {
      block = { productUID, name: String(r.ProductName ?? `Product #${productUID}`), tiers: [], variants: [] };
      blocks.push(block);
    }
    let tiers = block.tiers;
    const variantUID = Number(r.VariantUID ?? 0);
    if (variantUID > 0) {
      let variant = block.variants.find((v) => v.uid === variantUID);
      if (!variant) {
        const label = [r.BrandName, r.SizeName].filter(Boolean).join(' / ') || `Variant #${variantUID}`;
        variant = { uid: variantUID, label, tiers: [] };
        block.variants.push(variant);
      }
      tiers = variant.tiers;
    }
    const min = Number(r.MinQty ?? 1);
    const max = r.MaxQty == null || Number(r.MaxQty) === 0 ? '' : String(Number(r.MaxQty));
    let tier = tiers.find((t) => t.min === min && t.max === max);
    if (!tier) {
      tier = { min, max, prices: {} };
      tiers.push(tier);
    }
    tier.prices[Number(r.CustomerTypeUID ?? 0)] = toDecimalText(r.Price, 0);
  }
  return blocks;
}

/* The tier lists of a block, with the label used in messages */
export const tierGroups = (block: ProductBlock) =>
  block.variants.length
    ? block.variants.map((v) => ({ label: v.label, tiers: v.tiers }))
    : [{ label: '', tiers: block.tiers }];

/* Before another tier can be added, every existing one must be complete */
export function nextTierError(tiers: Tier[], columns: PriceColumn[]): string {
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    if (!(Number(t.max) > 0)) return `Tier ${i + 1}: set Max Qty before adding another tier.`;
    if (Number(t.max) <= t.min) return `Tier ${i + 1}: Max Qty must be greater than Min Qty (${t.min}).`;
    if (columns.some((c) => !(Number(t.prices[c.uid]) > 0))) return `Tier ${i + 1}: fill all prices with a value greater than zero.`;
  }
  return '';
}

export function rulesError(blocks: ProductBlock[], columns: PriceColumn[]): string {
  if (!blocks.length) return 'Add at least one product rule, or switch Scope to All Products.';
  for (const block of blocks) {
    for (const group of tierGroups(block)) {
      const where = group.label ? `${block.name} (${group.label})` : block.name;
      if (!group.tiers.length) return `${where}: add at least one price tier.`;
      for (let i = 0; i < group.tiers.length; i++) {
        const t = group.tiers[i];
        const max = Number(t.max) || 0;
        const at = `${where}, tier ${i + 1}`;
        if (i < group.tiers.length - 1 && max <= 0) return `${at}: Max Qty is required (only the last tier can be open-ended).`;
        if (max > 0 && max <= t.min) return `${at}: Max Qty must be greater than Min Qty (${t.min}).`;
        const prevMax = i > 0 ? Number(group.tiers[i - 1].max) : 0;
        if (prevMax > 0 && t.min !== prevMax + 1) return `${at}: Min Qty must be ${prevMax + 1}.`;
        if (columns.some((c) => !(Number(t.prices[c.uid]) > 0))) return `${at}: fill all prices with a value greater than zero.`;
      }
    }
  }
  return '';
}

export function discountsError(columns: PriceColumn[], discounts: Record<number, DiscountRow>): string {
  for (const c of columns) {
    const d = discounts[c.uid];
    if (d?.type === 'NoDiscount') continue;
    if (!(Number(d?.value) > 0)) return `Discount for "${c.label}": enter a value greater than zero, or select No Discount.`;
  }
  return '';
}

export const discountPayload = (columns: PriceColumn[], discounts: Record<number, DiscountRow>) =>
  columns.map((c) => ({
    CustomerTypeUID: c.uid,
    DiscountType: discounts[c.uid]?.type ?? 'Percentage',
    DiscountValue: Number(discounts[c.uid]?.value) || 0,
  }));

export const rulesPayload = (blocks: ProductBlock[], columns: PriceColumn[]) =>
  blocks.flatMap((block) => {
    const lists = block.variants.length ? block.variants.map((v) => ({ uid: v.uid, tiers: v.tiers })) : [{ uid: 0, tiers: block.tiers }];
    return lists.flatMap((list) =>
      list.tiers.flatMap((t) =>
        columns.map((c) => ({
          ProductUID: block.productUID,
          VariantUID: list.uid,
          MinQty: t.min,
          MaxQty: Number(t.max) > 0 ? Number(t.max) : null,
          CustomerTypeUID: c.uid,
          Price: Number(t.prices[c.uid]) || 0,
        })),
      ),
    );
  });

/* Digits with at most `decimals` places */
export function cleanAmount(text: string, decimals: number) {
  const [whole, ...rest] = text.replace(/[^\d.]/g, '').split('.');
  return rest.length && decimals > 0 ? `${whole}.${rest.join('').slice(0, decimals)}` : whole;
}
