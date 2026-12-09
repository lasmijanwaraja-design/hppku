export type IngredientCategory =
  | 'Kopi & Bubuk Minuman'
  | 'Susu, Sirup & Pemanis'
  | 'Es Batu & Air'
  | 'Bahan Makanan & Bumbu'
  | 'Kemasan';

export const INGREDIENT_CATEGORIES: IngredientCategory[] = [
  'Kopi & Bubuk Minuman',
  'Susu, Sirup & Pemanis',
  'Es Batu & Air',
  'Bahan Makanan & Bumbu',
  'Kemasan',
];

export type IngredientUnit = 'gram' | 'ml' | 'pcs';

export const INGREDIENT_UNITS: IngredientUnit[] = ['gram', 'ml', 'pcs'];

export type MenuCategory =
  | 'Minuman Kopi'
  | 'Minuman Non-Kopi'
  | 'Makanan Berat'
  | 'Snack/Pastry';

export const MENU_CATEGORIES: MenuCategory[] = [
  'Minuman Kopi',
  'Minuman Non-Kopi',
  'Makanan Berat',
  'Snack/Pastry',
];

export function isBeverageCategory(category: MenuCategory): boolean {
  return category === 'Minuman Kopi' || category === 'Minuman Non-Kopi';
}

export interface Ingredient {
  id: string;
  name: string;
  category: IngredientCategory;
  buyPrice: number; // Harga beli per kemasan (Rp)
  netContent: number; // Isi bersih awal per kemasan
  unit: IngredientUnit;
  shrinkagePercent?: number; // Khusus Es Batu & Air (default 10%)
  updatedAt: string;
}

export interface ProductIngredientItem {
  ingredientId: string;
  amount: number; // Takaran pakai untuk seluruh porsi batch
}

export type OverheadType = 'fixed' | 'percent';

export type PlatformPreset = 'grabfood' | 'gofood' | 'shopeefood' | 'custom';

export interface Product {
  id: string;
  name: string;
  category: MenuCategory;
  portions: number; // Jumlah porsi per batch (default 1)
  items: ProductIngredientItem[]; // Bahan baku & Es Batu
  packagingItems: ProductIngredientItem[]; // Kemasan Takeaway/Online
  overheadType: OverheadType;
  overheadValue: number; // Nominal Rp tetap atau % dari biaya bahan
  sellingPrice: number; // Harga jual offline (Rp)
  platformPreset: PlatformPreset;
  platformCommissionPercent: number; // % komisi (default 20)
  platformFixedFee: number; // Rp biaya tetap (misal GoFood Rp1.000)
  extraPackagingFee: number; // Biaya bungkus tambahan online (Rp)
  restoTaxPercent: number; // Pajak resto / PB1 (%)
  customOnlinePrice: number; // Input simulasi "Jika Pasang Harga Jual Sendiri di Aplikasi (Rp)"
  updatedAt: string;
}

export interface ItemCostDetail {
  ingredientId: string;
  ingredientName: string;
  category: IngredientCategory;
  unit: IngredientUnit;
  amount: number;
  unitPrice: number;
  subtotalBatch: number;
  subtotalPerPortion: number;
  isMissing: boolean;
}

export interface ProductMetrics {
  rawMaterialPerPortion: number; // Bahan utama (selain Es Batu & Air dan Kemasan)
  iceWaterPerPortion: number; // Es Batu & Air
  ingredientsOnlyPerPortion: number; // rawMaterial + iceWater
  packagingPerPortion: number; // Kemasan Takeaway
  overheadPerPortion: number;
  hppDineIn: number; // Bahan baku + Es + Overhead (tanpa kemasan sekali pakai)
  hppTakeaway: number; // HPP Dine-in + seluruh biaya kemasan
  foodCostDineInPercent: number; // (hppDineIn / sellingPrice) * 100
  foodCostTakeawayPercent: number; // (hppTakeaway / sellingPrice) * 100
  profitOffline: number; // sellingPrice - hppDineIn
  marginOfflinePercent: number; // (profitOffline / sellingPrice) * 100
  recommendedOnlinePrice: number; // Agar profit bersih Rp sama dengan offline
  onlineCommissionAmount: number;
  onlineTaxAmount: number;
  customOnlineProfit: number; // Sisa profit bersih jika pasang customOnlinePrice
  customOnlineMarginPercent: number;
  isHighFoodCost: boolean; // Food Cost > 35%
  isLowMargin: boolean; // Margin < 25%
  isLoss: boolean; // Profit < 0
  itemDetails: ItemCostDetail[];
  packagingDetails: ItemCostDetail[];
}

export interface AppBackupData {
  version: number;
  exportedAt: string;
  ingredients: Ingredient[];
  products: Product[];
}

export type TabKey = 'dashboard' | 'ingredients' | 'calculator' | 'target';
