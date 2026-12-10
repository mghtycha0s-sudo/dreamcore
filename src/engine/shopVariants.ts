export const SHOP_TYPE = 'market_shop';

export const SHOP_VARIANTS = [
  { id: 'cafe', label: 'Café' },
  { id: 'florist', label: 'Blumenladen' },
  { id: 'kiosk', label: 'Kiosk' }
] as const;

export type ShopVariant = typeof SHOP_VARIANTS[number]['id'];
export const DEFAULT_SHOP_VARIANT: ShopVariant = 'kiosk';

export function isShopVariant(value: unknown): value is ShopVariant {
  return SHOP_VARIANTS.some(variant => variant.id === value);
}

export function shopVariantLabel(id: ShopVariant): string {
  return SHOP_VARIANTS.find(variant => variant.id === id)!.label;
}

export function nextShopVariant(id: ShopVariant): ShopVariant {
  return SHOP_VARIANTS[(SHOP_VARIANTS.findIndex(variant => variant.id === id) + 1) % SHOP_VARIANTS.length].id;
}
