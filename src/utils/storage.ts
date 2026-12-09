import { SEED_INGREDIENTS, SEED_PRODUCTS } from '../data/seedData';
import {
  AppBackupData,
  INGREDIENT_CATEGORIES,
  Ingredient,
  IngredientCategory,
  MENU_CATEGORIES,
  MenuCategory,
  PlatformPreset,
  Product,
} from '../types';

const STORAGE_KEYS = {
  INGREDIENTS: 'kedaihpp_ingredients_v2',
  PRODUCTS: 'kedaihpp_products_v2',
  INITIALIZED: 'kedaihpp_initialized_v2',
};

const VALID_ING_CATS = new Set<string>(INGREDIENT_CATEGORIES);
const VALID_MENU_CATS = new Set<string>(MENU_CATEGORIES);

function normalizeIngredientCategory(raw: unknown): IngredientCategory {
  if (typeof raw === 'string' && VALID_ING_CATS.has(raw)) {
    return raw as IngredientCategory;
  }
  return 'Bahan Makanan & Bumbu';
}

function normalizeMenuCategory(raw: unknown): MenuCategory {
  if (typeof raw === 'string' && VALID_MENU_CATS.has(raw)) {
    return raw as MenuCategory;
  }
  return 'Minuman Kopi';
}

export function loadInitialData(): { ingredients: Ingredient[]; products: Product[] } {
  try {
    const initialized = localStorage.getItem(STORAGE_KEYS.INITIALIZED);
    const rawIngredients = localStorage.getItem(STORAGE_KEYS.INGREDIENTS);
    const rawProducts = localStorage.getItem(STORAGE_KEYS.PRODUCTS);

    if (!initialized || !rawIngredients || !rawProducts) {
      saveIngredients(SEED_INGREDIENTS);
      saveProducts(SEED_PRODUCTS);
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      return {
        ingredients: SEED_INGREDIENTS,
        products: SEED_PRODUCTS,
      };
    }

    const parsedIngredients = JSON.parse(rawIngredients);
    const parsedProducts = JSON.parse(rawProducts);

    if (!Array.isArray(parsedIngredients) || !Array.isArray(parsedProducts)) {
      throw new Error('Invalid localStorage payload');
    }

    return {
      ingredients: parsedIngredients,
      products: parsedProducts,
    };
  } catch {
    return {
      ingredients: SEED_INGREDIENTS,
      products: SEED_PRODUCTS,
    };
  }
}

export function saveIngredients(ingredients: Ingredient[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.INGREDIENTS, JSON.stringify(ingredients));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
  } catch {
    // Ignore storage quota errors
  }
}

export function saveProducts(products: Product[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(products));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
  } catch {
    // Ignore storage quota errors
  }
}

export function exportBackupJson(ingredients: Ingredient[], products: Product[]): void {
  const payload: AppBackupData = {
    version: 2,
    exportedAt: new Date().toISOString(),
    ingredients,
    products,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const dateStr = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.download = `backup-kedaihpp-${dateStr}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function validateBackupJson(rawText: string): AppBackupData {
  const parsed = JSON.parse(rawText) as Partial<AppBackupData>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Format file JSON tidak valid.');
  }
  if (!Array.isArray(parsed.ingredients) || !Array.isArray(parsed.products)) {
    throw new Error('File JSON tidak memiliki data bahan baku atau menu yang valid.');
  }

  const cleanIngredients: Ingredient[] = parsed.ingredients.map((item) => {
    if (!item || typeof item !== 'object' || !item.id || !item.name) {
      throw new Error('Salah satu data bahan baku tidak lengkap.');
    }
    const category = normalizeIngredientCategory(item.category);
    return {
      id: String(item.id),
      name: String(item.name),
      category,
      buyPrice: Math.max(0, Number(item.buyPrice) || 0),
      netContent: Math.max(1, Number(item.netContent) || 1),
      unit: item.unit === 'ml' || item.unit === 'pcs' ? item.unit : 'gram',
      shrinkagePercent:
        category === 'Es Batu & Air'
          ? Math.min(90, Math.max(0, Number(item.shrinkagePercent ?? 10)))
          : 0,
      updatedAt: item.updatedAt || new Date().toISOString(),
    };
  });

  const cleanProducts: Product[] = parsed.products.map((prod) => {
    if (!prod || typeof prod !== 'object' || !prod.id || !prod.name) {
      throw new Error('Salah satu data menu tidak lengkap.');
    }
    const preset: PlatformPreset =
      prod.platformPreset === 'gofood' ||
      prod.platformPreset === 'shopeefood' ||
      prod.platformPreset === 'custom'
        ? prod.platformPreset
        : 'grabfood';

    return {
      id: String(prod.id),
      name: String(prod.name),
      category: normalizeMenuCategory(prod.category),
      portions: Math.max(1, Number(prod.portions) || 1),
      items: Array.isArray(prod.items)
        ? prod.items.map((it) => ({
            ingredientId: String(it.ingredientId),
            amount: Math.max(0, Number(it.amount) || 0),
          }))
        : [],
      packagingItems: Array.isArray(prod.packagingItems)
        ? prod.packagingItems.map((it) => ({
            ingredientId: String(it.ingredientId),
            amount: Math.max(0, Number(it.amount) || 0),
          }))
        : [],
      overheadType: prod.overheadType === 'percent' ? 'percent' : 'fixed',
      overheadValue: Math.max(0, Number(prod.overheadValue) || 0),
      sellingPrice: Math.max(0, Number(prod.sellingPrice) || 0),
      platformPreset: preset,
      platformCommissionPercent: Math.min(85, Math.max(0, Number(prod.platformCommissionPercent ?? 20))),
      platformFixedFee: Math.max(0, Number(prod.platformFixedFee ?? 0)),
      extraPackagingFee: Math.max(0, Number(prod.extraPackagingFee ?? 0)),
      restoTaxPercent: Math.min(30, Math.max(0, Number(prod.restoTaxPercent ?? 0))),
      customOnlinePrice: Math.max(0, Number(prod.customOnlinePrice ?? 0)),
      updatedAt: prod.updatedAt || new Date().toISOString(),
    };
  });

  return {
    version: Number(parsed.version) || 2,
    exportedAt: String(parsed.exportedAt || new Date().toISOString()),
    ingredients: cleanIngredients,
    products: cleanProducts,
  };
}
