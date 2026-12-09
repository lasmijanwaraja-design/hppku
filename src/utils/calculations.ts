import { Ingredient, ItemCostDetail, Product, ProductIngredientItem, ProductMetrics } from '../types';

export function formatRupiah(value: number, withPrefix = true): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  const isNegative = safe < 0;
  const formatted = Math.abs(safe)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const prefix = withPrefix ? 'Rp' : '';
  return isNegative ? `-${prefix}${formatted}` : `${prefix}${formatted}`;
}

export function formatUnitPrice(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return 'Rp0';
  if (value >= 100) {
    return formatRupiah(Math.round(value));
  }
  const rounded = Math.round(value * 100) / 100;
  const [intPart, decPart] = rounded.toString().split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (!decPart) return `Rp${formattedInt}`;
  const paddedDec = decPart.length === 1 ? decPart : decPart.slice(0, 2);
  return `Rp${formattedInt},${paddedDec}`;
}

export function formatNumberId(value: number, maxDecimals = 1): string {
  if (!Number.isFinite(value)) return '0';
  const factor = Math.pow(10, maxDecimals);
  const rounded = Math.round(value * factor) / factor;
  const [intPart, decPart] = rounded.toString().split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart ? `${formattedInt},${decPart}` : formattedInt;
}

export function getEffectiveContent(ingredient: Ingredient): number {
  if (!ingredient || ingredient.netContent <= 0) return 0;
  if (ingredient.category === 'Es Batu & Air') {
    const shrink = Math.min(90, Math.max(0, ingredient.shrinkagePercent ?? 0));
    return ingredient.netContent * (1 - shrink / 100);
  }
  return ingredient.netContent;
}

export function getIngredientUnitPrice(ingredient: Ingredient): number {
  const effective = getEffectiveContent(ingredient);
  if (effective <= 0) return 0;
  return ingredient.buyPrice / effective;
}

function mapItemDetails(
  list: ProductIngredientItem[],
  portions: number,
  ingredientsMap: Map<string, Ingredient>
): ItemCostDetail[] {
  return list.map((item) => {
    const ing = ingredientsMap.get(item.ingredientId);
    if (!ing) {
      return {
        ingredientId: item.ingredientId,
        ingredientName: 'Bahan tidak ditemukan',
        category: 'Bahan Makanan & Bumbu',
        unit: 'gram',
        amount: item.amount,
        unitPrice: 0,
        subtotalBatch: 0,
        subtotalPerPortion: 0,
        isMissing: true,
      };
    }

    const unitPrice = getIngredientUnitPrice(ing);
    const subtotalBatch = Math.max(0, item.amount) * unitPrice;
    const subtotalPerPortion = subtotalBatch / portions;

    return {
      ingredientId: ing.id,
      ingredientName: ing.name,
      category: ing.category,
      unit: ing.unit,
      amount: item.amount,
      unitPrice,
      subtotalBatch,
      subtotalPerPortion,
      isMissing: false,
    };
  });
}

export function calculateProductMetrics(
  product: Product,
  ingredientsMap: Map<string, Ingredient>
): ProductMetrics {
  const portions = Math.max(1, product.portions || 1);

  const itemDetails = mapItemDetails(product.items || [], portions, ingredientsMap);
  const packagingDetails = mapItemDetails(product.packagingItems || [], portions, ingredientsMap);

  let rawMaterialPerPortion = 0;
  let iceWaterPerPortion = 0;
  let extraPkgInsideItems = 0;

  for (const detail of itemDetails) {
    if (detail.category === 'Es Batu & Air') {
      iceWaterPerPortion += detail.subtotalPerPortion;
    } else if (detail.category === 'Kemasan') {
      extraPkgInsideItems += detail.subtotalPerPortion;
    } else {
      rawMaterialPerPortion += detail.subtotalPerPortion;
    }
  }

  const packagingPerPortion =
    packagingDetails.reduce((sum, d) => sum + d.subtotalPerPortion, 0) + extraPkgInsideItems;

  const ingredientsOnlyPerPortion = rawMaterialPerPortion + iceWaterPerPortion;

  const overheadPerPortion =
    product.overheadType === 'percent'
      ? ingredientsOnlyPerPortion * (Math.max(0, product.overheadValue) / 100)
      : Math.max(0, product.overheadValue);

  const hppDineIn = ingredientsOnlyPerPortion + overheadPerPortion;
  const hppTakeaway = hppDineIn + packagingPerPortion;

  const sellingPrice = Math.max(0, product.sellingPrice || 0);
  const foodCostDineInPercent = sellingPrice > 0 ? (hppDineIn / sellingPrice) * 100 : 0;
  const foodCostTakeawayPercent = sellingPrice > 0 ? (hppTakeaway / sellingPrice) * 100 : 0;

  const profitOffline = sellingPrice - hppDineIn;
  const marginOfflinePercent = sellingPrice > 0 ? (profitOffline / sellingPrice) * 100 : 0;

  // Platform online simulation
  const commissionFrac = Math.min(0.85, Math.max(0, (product.platformCommissionPercent || 0) / 100));
  const taxFrac = Math.min(0.3, Math.max(0, (product.restoTaxPercent || 0) / 100));
  const fixedFee = Math.max(0, product.platformFixedFee || 0);
  const extraPkg = Math.max(0, product.extraPackagingFee || 0);

  // Target: Payout_net - hppTakeaway - extraPkg == profitOffline (= sellingPrice - hppDineIn)
  // Payout_net = P_online * (1 - commissionFrac - taxFrac) - fixedFee
  // => P_online = (sellingPrice + packagingPerPortion + extraPkg + fixedFee) / (1 - commissionFrac - taxFrac)
  const netRetentionRate = Math.max(0.1, 1 - commissionFrac - taxFrac);
  const recommendedOnlinePrice =
    (sellingPrice + packagingPerPortion + extraPkg + fixedFee) / netRetentionRate;

  const onlineCommissionAmount = recommendedOnlinePrice * commissionFrac;
  const onlineTaxAmount = recommendedOnlinePrice * taxFrac;

  const customOnlinePrice = Math.max(0, product.customOnlinePrice || 0);
  const customOnlineNetPayout =
    customOnlinePrice * (1 - commissionFrac - taxFrac) - fixedFee;
  const customOnlineProfit = customOnlineNetPayout - hppTakeaway - extraPkg;
  const customOnlineMarginPercent =
    customOnlinePrice > 0 ? (customOnlineProfit / customOnlinePrice) * 100 : 0;

  return {
    rawMaterialPerPortion,
    iceWaterPerPortion,
    ingredientsOnlyPerPortion,
    packagingPerPortion,
    overheadPerPortion,
    hppDineIn,
    hppTakeaway,
    foodCostDineInPercent,
    foodCostTakeawayPercent,
    profitOffline,
    marginOfflinePercent,
    recommendedOnlinePrice,
    onlineCommissionAmount,
    onlineTaxAmount,
    customOnlineProfit,
    customOnlineMarginPercent,
    isHighFoodCost: foodCostDineInPercent > 35,
    isLowMargin: marginOfflinePercent < 25,
    isLoss: profitOffline < 0,
    itemDetails,
    packagingDetails,
  };
}

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
