import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Edit2,
  KeyRound,
  Loader2,
  Package,
  Plus,
  Search,
  Share2,
  Snowflake,
  Sparkles,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {
  INGREDIENT_CATEGORIES,
  INGREDIENT_UNITS,
  Ingredient,
  IngredientCategory,
  IngredientUnit,
  MENU_CATEGORIES,
  MenuCategory,
  OverheadType,
  PlatformPreset,
  Product,
  ProductIngredientItem,
  isBeverageCategory,
} from '../types';
import {
  calculateProductMetrics,
  createId,
  formatNumberId,
  formatRupiah,
  formatUnitPrice,
  getIngredientUnitPrice,
} from '../utils/calculations';
import { MissingApiKeyError, suggestRecipeWithAi } from '../utils/geminiClient';
import { CostBreakdownChart } from './CostBreakdownChart';
import { HppCardModal } from './HppCardModal';

interface CalculatorTabProps {
  ingredients: Ingredient[];
  products: Product[];
  editingProductId: string | null;
  creatingNewTrigger: number;
  onSelectEditProduct: (productId: string | null) => void;
  onSaveProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onAddIngredient: (ingredient: Ingredient) => void;
  onAddManyIngredients: (ingredients: Ingredient[]) => void;
  onGoToSettings: () => void;
}

function createEmptyProductDraft(): Product {
  return {
    id: createId('prod'),
    name: '',
    category: 'Minuman Kopi',
    portions: 1,
    items: [],
    packagingItems: [],
    overheadType: 'fixed',
    overheadValue: 1000,
    sellingPrice: 18000,
    platformPreset: 'grabfood',
    platformCommissionPercent: 20,
    platformFixedFee: 0,
    extraPackagingFee: 0,
    restoTaxPercent: 0,
    customOnlinePrice: 24000,
    updatedAt: new Date().toISOString(),
  };
}

function getPlatformLabel(preset: PlatformPreset, comm: number, fixedFee: number): string {
  if (preset === 'grabfood') return `GrabFood (${comm}%)`;
  if (preset === 'gofood') return `GoFood (${comm}%+${formatRupiah(fixedFee)})`;
  if (preset === 'shopeefood') return `ShopeeFood (${comm}%)`;
  return `Custom (${comm}%)`;
}

export const CalculatorTab: React.FC<CalculatorTabProps> = ({
  ingredients,
  products,
  editingProductId,
  creatingNewTrigger,
  onSelectEditProduct,
  onSaveProduct,
  onDeleteProduct,
  onAddIngredient,
  onAddManyIngredients,
  onGoToSettings,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Semua');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Editor state
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [draft, setDraft] = useState<Product>(createEmptyProductDraft);
  const [chartMode, setChartMode] = useState<'takeaway' | 'dinein'>('takeaway');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMissingKey, setAiMissingKey] = useState(false);
  const [saveToast, setSaveToast] = useState(false);
  const [previewCardProduct, setPreviewCardProduct] = useState<Product | null>(null);

  // Quick add ingredient modal inside editor
  const [quickIngOpen, setQuickIngOpen] = useState(false);
  const [quickIngTarget, setQuickIngTarget] = useState<'items' | 'packaging'>('items');
  const [quickIngName, setQuickIngName] = useState('');
  const [quickIngCat, setQuickIngCat] = useState<IngredientCategory>('Kopi & Bubuk Minuman');
  const [quickIngPrice, setQuickIngPrice] = useState('');
  const [quickIngContent, setQuickIngContent] = useState('');
  const [quickIngUnit, setQuickIngUnit] = useState<IngredientUnit>('gram');
  const [quickIngShrink, setQuickIngShrink] = useState('10');

  const ingredientsMap = useMemo(() => {
    const map = new Map<string, Ingredient>();
    ingredients.forEach((ing) => map.set(ing.id, ing));
    return map;
  }, [ingredients]);

  const rawIngredientsList = useMemo(
    () => ingredients.filter((ing) => ing.category !== 'Kemasan'),
    [ingredients]
  );

  const packagingIngredientsList = useMemo(
    () => ingredients.filter((ing) => ing.category === 'Kemasan'),
    [ingredients]
  );

  useEffect(() => {
    if (editingProductId) {
      const target = products.find((p) => p.id === editingProductId);
      if (target) {
        setDraft({
          ...target,
          items: target.items.map((it) => ({ ...it })),
          packagingItems: (target.packagingItems || []).map((it) => ({ ...it })),
        });
        setIsNewRecord(false);
        setIsEditorOpen(true);
        setAiNotice(null);
        setAiError(null);
      }
    }
  }, [editingProductId, products]);

  useEffect(() => {
    if (creatingNewTrigger > 0) {
      const fresh = createEmptyProductDraft();
      if (rawIngredientsList.length > 0) {
        fresh.items = [{ ingredientId: rawIngredientsList[0].id, amount: 15 }];
      }
      if (packagingIngredientsList.length > 0) {
        fresh.packagingItems = [{ ingredientId: packagingIngredientsList[0].id, amount: 1 }];
      }
      setDraft(fresh);
      setIsNewRecord(true);
      setIsEditorOpen(true);
      setAiNotice(null);
      setAiError(null);
    }
  }, [creatingNewTrigger]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = categoryFilter === 'Semua' || p.category === categoryFilter;
      const matchQ = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [products, search, categoryFilter]);

  const draftMetrics = useMemo(
    () => calculateProductMetrics(draft, ingredientsMap),
    [draft, ingredientsMap]
  );

  const openCreateNew = () => {
    onSelectEditProduct(null);
    const fresh = createEmptyProductDraft();
    if (rawIngredientsList.length > 0) {
      fresh.items = [{ ingredientId: rawIngredientsList[0].id, amount: 15 }];
    }
    if (packagingIngredientsList.length > 0) {
      fresh.packagingItems = [{ ingredientId: packagingIngredientsList[0].id, amount: 1 }];
    }
    setDraft(fresh);
    setIsNewRecord(true);
    setIsEditorOpen(true);
    setAiNotice(null);
    setAiError(null);
  };

  const openEditExisting = (prod: Product) => {
    onSelectEditProduct(prod.id);
    setDraft({
      ...prod,
      items: prod.items.map((it) => ({ ...it })),
      packagingItems: (prod.packagingItems || []).map((it) => ({ ...it })),
    });
    setIsNewRecord(false);
    setIsEditorOpen(true);
    setAiNotice(null);
    setAiError(null);
  };

  const handleCloseEditor = () => {
    setIsEditorOpen(false);
    onSelectEditProduct(null);
  };

  const handleDuplicateProduct = (prod: Product) => {
    const copy: Product = {
      ...prod,
      id: createId('prod'),
      name: `${prod.name} (Salinan)`,
      items: prod.items.map((it) => ({ ...it })),
      packagingItems: (prod.packagingItems || []).map((it) => ({ ...it })),
      updatedAt: new Date().toISOString(),
    };
    onSaveProduct(copy);
  };

  const handleAddRawRow = () => {
    if (rawIngredientsList.length === 0) {
      setQuickIngTarget('items');
      setQuickIngCat('Kopi & Bubuk Minuman');
      setQuickIngUnit('gram');
      setQuickIngOpen(true);
      return;
    }
    const usedIds = new Set(draft.items.map((i) => i.ingredientId));
    const unused = rawIngredientsList.find((ing) => !usedIds.has(ing.id)) || rawIngredientsList[0];
    setDraft((prev) => ({
      ...prev,
      items: [...prev.items, { ingredientId: unused.id, amount: 15 }],
    }));
  };

  const handleUpdateRawRow = (index: number, patch: Partial<ProductIngredientItem>) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    }));
  };

  const handleRemoveRawRow = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.filter((_, idx) => idx !== index),
    }));
  };

  const handleAddPackagingRow = () => {
    if (packagingIngredientsList.length === 0) {
      setQuickIngTarget('packaging');
      setQuickIngCat('Kemasan');
      setQuickIngUnit('pcs');
      setQuickIngOpen(true);
      return;
    }
    const usedIds = new Set(draft.packagingItems.map((i) => i.ingredientId));
    const unused =
      packagingIngredientsList.find((ing) => !usedIds.has(ing.id)) || packagingIngredientsList[0];
    setDraft((prev) => ({
      ...prev,
      packagingItems: [...prev.packagingItems, { ingredientId: unused.id, amount: 1 }],
    }));
  };

  const handleUpdatePackagingRow = (index: number, patch: Partial<ProductIngredientItem>) => {
    setDraft((prev) => ({
      ...prev,
      packagingItems: prev.packagingItems.map((item, idx) =>
        idx === index ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleRemovePackagingRow = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      packagingItems: prev.packagingItems.filter((_, idx) => idx !== index),
    }));
  };

  // Preset cepat takaran Es Batu (Cup 12 oz = 120gr, 14 oz = 150gr, 16 oz = 180gr)
  const handleApplyIcePreset = (grams: number) => {
    const iceInMaster =
      ingredients.find(
        (ing) => ing.category === 'Es Batu & Air' && ing.name.toLowerCase().includes('es')
      ) || ingredients.find((ing) => ing.category === 'Es Batu & Air');

    const totalGramsForBatch = grams * Math.max(1, draft.portions || 1);

    if (!iceInMaster) {
      const newIce: Ingredient = {
        id: createId('ing'),
        name: 'Es Batu Kristal (Susut 10%)',
        category: 'Es Batu & Air',
        buyPrice: 10000,
        netContent: 10000,
        unit: 'gram',
        shrinkagePercent: 10,
        updatedAt: new Date().toISOString(),
      };
      onAddIngredient(newIce);
      setDraft((prev) => ({
        ...prev,
        items: [...prev.items, { ingredientId: newIce.id, amount: totalGramsForBatch }],
      }));
      return;
    }

    setDraft((prev) => {
      const existingIdx = prev.items.findIndex((it) => {
        const ing = ingredientsMap.get(it.ingredientId);
        return ing?.category === 'Es Batu & Air';
      });

      if (existingIdx >= 0) {
        return {
          ...prev,
          items: prev.items.map((it, idx) =>
            idx === existingIdx ? { ...it, amount: totalGramsForBatch } : it
          ),
        };
      }

      return {
        ...prev,
        items: [...prev.items, { ingredientId: iceInMaster.id, amount: totalGramsForBatch }],
      };
    });
  };

  const handleSelectPlatformPreset = (preset: PlatformPreset) => {
    if (preset === 'grabfood') {
      setDraft((prev) => ({
        ...prev,
        platformPreset: 'grabfood',
        platformCommissionPercent: 20,
        platformFixedFee: 0,
      }));
    } else if (preset === 'gofood') {
      setDraft((prev) => ({
        ...prev,
        platformPreset: 'gofood',
        platformCommissionPercent: 20,
        platformFixedFee: 1000,
      }));
    } else if (preset === 'shopeefood') {
      setDraft((prev) => ({
        ...prev,
        platformPreset: 'shopeefood',
        platformCommissionPercent: 20,
        platformFixedFee: 0,
      }));
    } else {
      setDraft((prev) => ({
        ...prev,
        platformPreset: 'custom',
      }));
    }
  };

  const handleAiSuggestRecipe = async () => {
    if (!draft.name.trim()) {
      setAiMissingKey(false);
      setAiError('Ketik nama menu terlebih dahulu (contoh: Es Kopi Susu Gula Aren 12 oz).');
      return;
    }

    setAiLoading(true);
    setAiError(null);
    setAiMissingKey(false);
    setAiNotice(null);

    try {
      const data = await suggestRecipeWithAi({
        productName: draft.name.trim(),
        portions: draft.portions,
        existingIngredients: ingredients.map((ing) => ({
          id: ing.id,
          name: ing.name,
          unit: ing.unit,
          category: ing.category,
        })),
      });

      const newlyCreatedIngredients: Ingredient[] = [];
      const newRawItems: ProductIngredientItem[] = [];
      const newPkgItems: ProductIngredientItem[] = [];
      const localTempMap = new Map<string, Ingredient>(ingredientsMap);
      const now = new Date().toISOString();

      for (const aiItem of data.items || []) {
        let targetId = aiItem.matchedIngredientId;

        if (!targetId || !localTempMap.has(targetId)) {
          const existingByName = Array.from(localTempMap.values()).find(
            (ing) => ing.name.toLowerCase() === aiItem.ingredientName.toLowerCase()
          );
          if (existingByName) {
            targetId = existingByName.id;
          } else {
            const newIng: Ingredient = {
              id: createId('ing'),
              name: aiItem.ingredientName,
              category: aiItem.category,
              buyPrice: aiItem.estimatedBuyPrice,
              netContent: aiItem.estimatedNetContent,
              unit: aiItem.unit,
              shrinkagePercent:
                aiItem.category === 'Es Batu & Air' ? aiItem.shrinkagePercent ?? 10 : 0,
              updatedAt: now,
            };
            newlyCreatedIngredients.push(newIng);
            localTempMap.set(newIng.id, newIng);
            targetId = newIng.id;
          }
        }

        const matchedIng = localTempMap.get(targetId);
        if (matchedIng?.category === 'Kemasan') {
          newPkgItems.push({ ingredientId: targetId, amount: aiItem.usageAmount });
        } else {
          newRawItems.push({ ingredientId: targetId, amount: aiItem.usageAmount });
        }
      }

      if (newlyCreatedIngredients.length > 0) {
        onAddManyIngredients(newlyCreatedIngredients);
      }

      const nextPortions = data.portions || draft.portions || 1;
      const nextOverhead = data.overheadPerPortion ?? draft.overheadValue;
      const nextSelling = data.suggestedOfflinePrice ?? draft.sellingPrice;

      const updatedProduct: Product = {
        ...draft,
        category: data.category || draft.category,
        portions: nextPortions,
        items: newRawItems,
        packagingItems: newPkgItems,
        overheadType: 'fixed',
        overheadValue: nextOverhead,
        sellingPrice: nextSelling,
      };

      const tempMetrics = calculateProductMetrics(updatedProduct, localTempMap);
      updatedProduct.customOnlinePrice =
        Math.ceil(tempMetrics.recommendedOnlinePrice / 500) * 500;

      setDraft(updatedProduct);

      setAiNotice(
        newlyCreatedIngredients.length > 0
          ? `Resep & kemasan siap! ${newlyCreatedIngredients.length} bahan baru dengan estimasi harga telah ditambahkan ke Master Bahan.`
          : 'Resep, takaran es batu, dan kemasan berhasil disusun dari Master Bahan Anda.'
      );
    } catch (err) {
      if (err instanceof MissingApiKeyError) {
        setAiMissingKey(true);
      }
      setAiError(err instanceof Error ? err.message : 'Gagal memanggil AI Asisten Resep.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveQuickIngredient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickIngName.trim()) return;
    const newIng: Ingredient = {
      id: createId('ing'),
      name: quickIngName.trim(),
      category: quickIngCat,
      buyPrice: Math.max(0, Number(quickIngPrice) || 0),
      netContent: Math.max(0.01, Number(quickIngContent) || 1),
      unit: quickIngUnit,
      shrinkagePercent:
        quickIngCat === 'Es Batu & Air'
          ? Math.min(80, Math.max(0, Number(quickIngShrink) || 0))
          : 0,
      updatedAt: new Date().toISOString(),
    };
    onAddIngredient(newIng);

    if (newIng.category === 'Kemasan' || quickIngTarget === 'packaging') {
      setDraft((prev) => ({
        ...prev,
        packagingItems: [...prev.packagingItems, { ingredientId: newIng.id, amount: 1 }],
      }));
    } else {
      setDraft((prev) => ({
        ...prev,
        items: [...prev.items, { ingredientId: newIng.id, amount: 10 }],
      }));
    }

    setQuickIngName('');
    setQuickIngPrice('');
    setQuickIngContent('');
    setQuickIngOpen(false);
  };

  const handleSaveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    onSaveProduct({
      ...draft,
      name: draft.name.trim(),
      portions: Math.max(1, draft.portions || 1),
      updatedAt: new Date().toISOString(),
    });
    setSaveToast(true);
    setTimeout(() => {
      setSaveToast(false);
      handleCloseEditor();
    }, 550);
  };

  // ==========================================
  // VIEW A: MENU EDITOR / HPP CALCULATOR
  // ==========================================
  if (isEditorOpen) {
    const isDrink = isBeverageCategory(draft.category);
    const rounded500 = Math.ceil(draftMetrics.recommendedOnlinePrice / 500) * 500;
    const rounded1000 = Math.ceil(draftMetrics.recommendedOnlinePrice / 1000) * 1000;

    return (
      <div className="space-y-5 pb-6">
        {/* Top Editor Bar */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <button
            type="button"
            onClick={handleCloseEditor}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 transition inline-flex items-center gap-2 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
          </button>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
              {isNewRecord ? 'Hitung HPP Menu Baru' : draft.name || 'Edit Menu'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPreviewCardProduct(draft)}
              className="min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl border border-[#E7D8CB] bg-[#FDF8F4] text-[#5C3A21] text-xs sm:text-sm font-semibold hover:bg-[#F5EADF] transition inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              <span>Kartu HPP</span>
            </button>

            <button
              type="submit"
              form="menu-calculator-form"
              className="min-h-[44px] px-4 sm:px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition inline-flex items-center gap-2 shadow-sm shadow-emerald-600/20 whitespace-nowrap"
            >
              {saveToast ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Tersimpan</span>
                </>
              ) : (
                <span>Simpan Menu</span>
              )}
            </button>
          </div>
        </div>

        <form
          id="menu-calculator-form"
          onSubmit={handleSaveDraft}
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
        >
          {/* LEFT COLUMN */}
          <div className="lg:col-span-7 space-y-5">
            {/* a. Info Dasar + AI Asisten Resep Kedai */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                1. Info Menu &amp; AI Asisten Resep Kedai
              </h2>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Menu
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.name}
                    onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="Contoh: Es Kopi Susu Gula Aren 12 oz atau Rice Bowl Chicken Katsu"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                </div>

                <div className="p-3.5 rounded-xl bg-[#FDF8F4] border border-[#E7D8CB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#4A2C1D]">
                      AI Asisten Resep Kedai
                    </p>
                    <p className="text-xs text-[#6F4E37] mt-0.5">
                      Isi nama menu, lalu AI menyusun bahan, takaran es batu, dan kemasannya otomatis.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={handleAiSuggestRecipe}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#5C3A21] text-white text-xs sm:text-sm font-semibold hover:bg-[#4A2C1D] disabled:opacity-60 transition inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                  >
                    {aiLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Menyusun Resep...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Isi Resep Otomatis dengan AI</span>
                      </>
                    )}
                  </button>
                </div>

                {aiNotice && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                    {aiNotice}
                  </div>
                )}

                {aiError && (
                  <div
                    className={`p-3 rounded-xl border text-xs space-y-2 ${
                      aiMissingKey
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-rose-50 border-rose-200 text-rose-700'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {aiMissingKey && (
                        <KeyRound className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      )}
                      <span>{aiError}</span>
                    </div>
                    {aiMissingKey && (
                      <button
                        type="button"
                        onClick={onGoToSettings}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#5C3A21] text-white text-xs font-semibold hover:bg-[#4A2C1D] transition"
                      >
                        Buka Tab Pengaturan
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Kategori Menu
                    </label>
                    <select
                      value={draft.category}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, category: e.target.value as MenuCategory }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                    >
                      {MENU_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Jumlah Porsi per Batch
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      required
                      value={draft.portions}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          portions: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* b. Komposisi Bahan Baku & Es Batu */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    2. Komposisi Bahan Baku &amp; Es Batu
                  </h2>
                  <p className="text-xs text-slate-500">
                    Bahan &amp; Es / porsi:{' '}
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatRupiah(draftMetrics.ingredientsOnlyPerPortion)}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setQuickIngTarget('items');
                    setQuickIngCat('Kopi & Bubuk Minuman');
                    setQuickIngUnit('gram');
                    setQuickIngOpen(true);
                  }}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                >
                  + Buat Bahan Baru
                </button>
              </div>

              {/* Preset Cepat Takaran Es Batu untuk Minuman */}
              {isDrink && (
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200/80 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-sky-900">
                    <Snowflake className="w-4 h-4 text-sky-600 shrink-0" />
                    <span>Preset Cepat Takaran Es Batu per Cup</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Cup 12 oz', grams: 120 },
                      { label: 'Cup 14 oz', grams: 150 },
                      { label: 'Cup 16 oz', grams: 180 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => handleApplyIcePreset(preset.grams)}
                        className="min-h-[40px] px-2 py-1.5 rounded-lg bg-white border border-sky-200 text-xs font-semibold text-sky-900 hover:bg-sky-100 transition text-center"
                      >
                        <span className="block">{preset.label}</span>
                        <span className="font-mono text-[11px] text-sky-700">{preset.grams} gr</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {draft.items.length === 0 ? (
                <div className="p-5 rounded-xl border border-dashed border-slate-200 text-center">
                  <p className="text-xs text-slate-500 mb-3">
                    Belum ada bahan baku atau es batu yang ditambahkan.
                  </p>
                  <button
                    type="button"
                    onClick={handleAddRawRow}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Pilih Bahan Pertama</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {draft.items.map((item, idx) => {
                    const ing = ingredientsMap.get(item.ingredientId);
                    const unitPrice = ing ? getIngredientUnitPrice(ing) : 0;
                    const subtotalBatch = Math.max(0, item.amount) * unitPrice;
                    const subtotalPortion = subtotalBatch / Math.max(1, draft.portions || 1);

                    return (
                      <div
                        key={`raw-${idx}-${item.ingredientId}`}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5"
                      >
                        <div className="flex items-center gap-2">
                          <select
                            value={item.ingredientId}
                            onChange={(e) => handleUpdateRawRow(idx, { ingredientId: e.target.value })}
                            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
                          >
                            {!ing && (
                              <option value={item.ingredientId}>
                                (Bahan tidak ditemukan di Master)
                              </option>
                            )}
                            {rawIngredientsList.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.name} ({formatUnitPrice(getIngredientUnitPrice(opt))}/{opt.unit})
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => handleRemoveRawRow(idx)}
                            aria-label="Hapus bahan"
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <label className="text-xs text-slate-500 whitespace-nowrap">
                              Takaran:
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={item.amount}
                              onChange={(e) =>
                                handleUpdateRawRow(idx, {
                                  amount: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-24 min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-mono tabular-nums text-slate-900"
                            />
                            <span className="text-xs font-medium text-slate-600">
                              {ing?.unit || 'gram'}
                            </span>
                            {ing?.category === 'Es Batu & Air' && (ing.shrinkagePercent ?? 0) > 0 && (
                              <span className="text-[11px] text-sky-700 font-medium">
                                · susut {ing.shrinkagePercent}%
                              </span>
                            )}
                          </div>

                          <div className="text-right font-mono tabular-nums">
                            <span className="block text-sm font-bold text-slate-900">
                              {formatRupiah(subtotalBatch)}
                            </span>
                            {draft.portions > 1 && (
                              <span className="block text-[11px] text-slate-500">
                                {formatRupiah(subtotalPortion)} / porsi
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={handleAddRawRow}
                    className="w-full min-h-[44px] rounded-xl border border-dashed border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition flex items-center justify-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Bahan Baku / Es</span>
                  </button>
                </div>
              )}
            </section>

            {/* c. Komposisi Kemasan (Takeaway / Online) */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    3. Komposisi Kemasan (Takeaway &amp; Online)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Cup, lid, sedotan, paper bowl, box, sendok · Biaya kemasan/porsi:{' '}
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatRupiah(draftMetrics.packagingPerPortion)}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setQuickIngTarget('packaging');
                    setQuickIngCat('Kemasan');
                    setQuickIngUnit('pcs');
                    setQuickIngOpen(true);
                  }}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                >
                  + Buat Kemasan Baru
                </button>
              </div>

              {draft.packagingItems.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-slate-200 text-center">
                  <p className="text-xs text-slate-500 mb-3">
                    Belum ada kemasan sekali pakai. Tambahkan cup, lid, atau box untuk menghitung HPP Takeaway.
                  </p>
                  <button
                    type="button"
                    onClick={handleAddPackagingRow}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2"
                  >
                    <Package className="w-4 h-4" />
                    <span>Pilih Kemasan</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {draft.packagingItems.map((item, idx) => {
                    const ing = ingredientsMap.get(item.ingredientId);
                    const unitPrice = ing ? getIngredientUnitPrice(ing) : 0;
                    const subtotalBatch = Math.max(0, item.amount) * unitPrice;

                    return (
                      <div
                        key={`pkg-${idx}-${item.ingredientId}`}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5"
                      >
                        <div className="flex items-center gap-2">
                          <select
                            value={item.ingredientId}
                            onChange={(e) =>
                              handleUpdatePackagingRow(idx, { ingredientId: e.target.value })
                            }
                            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900"
                          >
                            {!ing && (
                              <option value={item.ingredientId}>
                                (Kemasan tidak ditemukan di Master)
                              </option>
                            )}
                            {packagingIngredientsList.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.name} ({formatUnitPrice(getIngredientUnitPrice(opt))}/{opt.unit})
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => handleRemovePackagingRow(idx)}
                            aria-label="Hapus kemasan"
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <label className="text-xs text-slate-500">Jumlah:</label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={item.amount}
                              onChange={(e) =>
                                handleUpdatePackagingRow(idx, {
                                  amount: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-20 min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-mono tabular-nums text-slate-900"
                            />
                            <span className="text-xs font-medium text-slate-600">
                              {ing?.unit || 'pcs'}
                            </span>
                          </div>
                          <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                            {formatRupiah(subtotalBatch)}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={handleAddPackagingRow}
                    className="w-full min-h-[42px] rounded-xl border border-dashed border-slate-300 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition flex items-center justify-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Item Kemasan</span>
                  </button>
                </div>
              )}
            </section>

            {/* d. Biaya Operasional / Overhead */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  4. Biaya Operasional / Overhead per Porsi
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Listrik mesin kopi, gas, air, dan tenaga kerja per 1 porsi.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, overheadType: 'fixed' as OverheadType }))
                  }
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition ${
                    draft.overheadType === 'fixed'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Nominal Tetap (Rp)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, overheadType: 'percent' as OverheadType }))
                  }
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition ${
                    draft.overheadType === 'percent'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Persentase Bahan (%)
                </button>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative flex-1">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                    {draft.overheadType === 'fixed' ? 'Rp' : '%'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={draft.overheadValue}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        overheadValue: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900"
                  />
                </div>
                <div className="text-right shrink-0">
                  <span className="block text-[11px] text-slate-500">Overhead / porsi</span>
                  <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                    {formatRupiah(draftMetrics.overheadPerPortion)}
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: HPP DINE-IN vs TAKEAWAY, OFFLINE PRICE, PLATFORM ONLINE, CHART */}
          <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-6">
            {/* Dual HPP Readout: Dine-in vs Takeaway */}
            <section className="bg-[#3B2314] text-white rounded-2xl p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-white/10">
                  <span className="block text-[11px] font-medium text-amber-100/80">
                    HPP Dine-in (Tanpa Kemasan)
                  </span>
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 text-white">
                    {formatRupiah(draftMetrics.hppDineIn)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-400/30">
                  <span className="block text-[11px] font-medium text-emerald-200">
                    HPP Takeaway / Online
                  </span>
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 text-emerald-300">
                    {formatRupiah(draftMetrics.hppTakeaway)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 pt-3 border-t border-white/10 text-[11px]">
                <div>
                  <span className="block text-amber-100/70">Bahan</span>
                  <span className="font-mono font-semibold tabular-nums text-white mt-0.5 block">
                    {formatRupiah(draftMetrics.rawMaterialPerPortion)}
                  </span>
                </div>
                <div>
                  <span className="block text-amber-100/70">Es &amp; Air</span>
                  <span className="font-mono font-semibold tabular-nums text-sky-300 mt-0.5 block">
                    {formatRupiah(draftMetrics.iceWaterPerPortion)}
                  </span>
                </div>
                <div>
                  <span className="block text-amber-100/70">Kemasan</span>
                  <span className="font-mono font-semibold tabular-nums text-white mt-0.5 block">
                    {formatRupiah(draftMetrics.packagingPerPortion)}
                  </span>
                </div>
                <div>
                  <span className="block text-amber-100/70">Overhead</span>
                  <span className="font-mono font-semibold tabular-nums text-amber-300 mt-0.5 block">
                    {formatRupiah(draftMetrics.overheadPerPortion)}
                  </span>
                </div>
              </div>
            </section>

            {/* Harga Jual Offline & Food Cost */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                5. Harga Jual Offline &amp; Food Cost
              </h2>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Harga Jual Offline / Kasir Kedai (Rp)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                    Rp
                  </span>
                  <input
                    type="number"
                    min={0}
                    required
                    value={draft.sellingPrice}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        sellingPrice: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 pl-10 pr-4 py-2.5 text-lg font-bold font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[11px] text-slate-500">Food Cost Dine-in</span>
                  <span
                    className={`text-base font-bold font-mono tabular-nums mt-0.5 block ${
                      draftMetrics.isHighFoodCost ? 'text-rose-600' : 'text-slate-900'
                    }`}
                  >
                    {formatNumberId(draftMetrics.foodCostDineInPercent, 1)}%
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[11px] text-slate-500">Profit Offline</span>
                  <span
                    className={`text-base font-bold font-mono tabular-nums mt-0.5 block ${
                      draftMetrics.isLoss ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatRupiah(draftMetrics.profitOffline)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[11px] text-slate-500">Margin Bersih</span>
                  <span
                    className={`text-base font-bold font-mono tabular-nums mt-0.5 block ${
                      draftMetrics.isLoss
                        ? 'text-rose-600'
                        : draftMetrics.isLowMargin
                        ? 'text-amber-600'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatNumberId(draftMetrics.marginOfflinePercent, 1)}%
                  </span>
                </div>
              </div>

              {(draftMetrics.isHighFoodCost || draftMetrics.isLowMargin) && (
                <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    {draftMetrics.isHighFoodCost &&
                      `Food Cost (${formatNumberId(draftMetrics.foodCostDineInPercent, 1)}%) melebihi batas ideal 35%. `}
                    {draftMetrics.isLowMargin &&
                      `Margin bersih (${formatNumberId(draftMetrics.marginOfflinePercent, 1)}%) di bawah 25%.`}
                  </span>
                </div>
              )}
            </section>

            {/* Panel Simulasi Platform Online: GrabFood / GoFood / ShopeeFood */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-emerald-600 shrink-0" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  6. Simulasi GrabFood / GoFood / ShopeeFood
                </h2>
              </div>

              {/* Preset Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {[
                  { key: 'grabfood' as PlatformPreset, label: 'GrabFood', sub: '20%' },
                  { key: 'gofood' as PlatformPreset, label: 'GoFood', sub: '20%+1rb' },
                  { key: 'shopeefood' as PlatformPreset, label: 'ShopeeFood', sub: '20%' },
                  { key: 'custom' as PlatformPreset, label: 'Custom', sub: 'Atur %' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleSelectPlatformPreset(opt.key)}
                    className={`min-h-[44px] px-2 py-1.5 rounded-xl text-xs font-semibold transition border ${
                      draft.platformPreset === opt.key
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="block">{opt.label}</span>
                    <span
                      className={`text-[10px] font-mono ${
                        draft.platformPreset === opt.key ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      {opt.sub}
                    </span>
                  </button>
                ))}
              </div>

              {/* Fee Parameters */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Komisi Platform (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    step={0.5}
                    value={draft.platformCommissionPercent}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        platformPreset: 'custom',
                        platformCommissionPercent: Math.min(80, Math.max(0, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Biaya Tetap Aplikasi (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={draft.platformFixedFee}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        platformPreset: 'custom',
                        platformFixedFee: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Biaya Bungkus Tambahan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={draft.extraPackagingFee}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        extraPackagingFee: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Pajak Resto / PB1 (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step={1}
                    value={draft.restoTaxPercent}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        restoTaxPercent: Math.min(30, Math.max(0, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900"
                  />
                </div>
              </div>

              {/* Recommended Online Price Box */}
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="block text-xs font-semibold text-emerald-950">
                      Rekomendasi Harga Jual Online
                    </span>
                    <span className="block text-[11px] text-emerald-800">
                      Profit bersih tetap sama persis ({formatRupiah(draftMetrics.profitOffline)}/porsi)
                    </span>
                  </div>
                  <span className="text-xl font-bold font-mono tabular-nums text-emerald-700 shrink-0">
                    {formatRupiah(draftMetrics.recommendedOnlinePrice)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, customOnlinePrice: rounded500 }))
                    }
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition"
                  >
                    Bulatkan Rp500 ({formatRupiah(rounded500)})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, customOnlinePrice: rounded1000 }))
                    }
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-xs font-semibold hover:bg-emerald-100/60 transition"
                  >
                    Bulatkan Rp1.000 ({formatRupiah(rounded1000)})
                  </button>
                </div>
              </div>

              {/* Custom Online Price Check */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Jika Pasang Harga Jual Sendiri di Aplikasi (Rp)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                    Rp
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={draft.customOnlinePrice}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        customOnlinePrice: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2 text-sm font-bold font-mono tabular-nums text-slate-900"
                  />
                </div>
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-slate-600">Sisa Profit Bersih setelah komisi &amp; HPP Takeaway:</span>
                  <span
                    className={`font-bold font-mono tabular-nums ${
                      draftMetrics.customOnlineProfit < 0
                        ? 'text-rose-600'
                        : draftMetrics.customOnlineProfit < draftMetrics.profitOffline
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatRupiah(draftMetrics.customOnlineProfit)} (
                    {formatNumberId(draftMetrics.customOnlineMarginPercent, 1)}%)
                  </span>
                </div>
              </div>
            </section>

            {/* Modal Composition Chart with Dine-in / Takeaway switch */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-xl">
                <button
                  type="button"
                  onClick={() => setChartMode('takeaway')}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold transition ${
                    chartMode === 'takeaway'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Grafik Takeaway
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('dinein')}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold transition ${
                    chartMode === 'dinein'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Grafik Dine-in
                </button>
              </div>
              <CostBreakdownChart
                rawMaterial={draftMetrics.rawMaterialPerPortion}
                iceWater={draftMetrics.iceWaterPerPortion}
                packaging={chartMode === 'takeaway' ? draftMetrics.packagingPerPortion : 0}
                overhead={draftMetrics.overheadPerPortion}
                profit={
                  chartMode === 'takeaway'
                    ? draft.sellingPrice - draftMetrics.hppTakeaway
                    : draftMetrics.profitOffline
                }
                sellingPrice={draft.sellingPrice}
                modeLabel={chartMode === 'takeaway' ? 'Takeaway (Offline)' : 'Dine-in'}
              />
            </div>
          </div>
        </form>

        {/* Quick Add Ingredient Modal inside Editor */}
        {quickIngOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl overflow-hidden border border-slate-200 shadow-xl">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">
                  {quickIngTarget === 'packaging' ? 'Tambah Kemasan ke Master' : 'Tambah Bahan ke Master'}
                </h3>
                <button
                  type="button"
                  onClick={() => setQuickIngOpen(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSaveQuickIngredient} className="p-5 space-y-3.5">
                <input
                  type="text"
                  required
                  value={quickIngName}
                  onChange={(e) => setQuickIngName(e.target.value)}
                  placeholder="Nama bahan atau kemasan"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                />
                <select
                  value={quickIngCat}
                  onChange={(e) => setQuickIngCat(e.target.value as IngredientCategory)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
                >
                  {INGREDIENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min={0}
                    required
                    value={quickIngPrice}
                    onChange={(e) => setQuickIngPrice(e.target.value)}
                    placeholder="Harga Rp"
                    className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    required
                    value={quickIngContent}
                    onChange={(e) => setQuickIngContent(e.target.value)}
                    placeholder="Isi"
                    className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                  <select
                    value={quickIngUnit}
                    onChange={(e) => setQuickIngUnit(e.target.value as IngredientUnit)}
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm"
                  >
                    {INGREDIENT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                {quickIngCat === 'Es Batu & Air' && (
                  <div className="flex items-center justify-between bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
                    <span className="text-xs font-semibold text-sky-900">Estimasi Penyusutan (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={80}
                      value={quickIngShrink}
                      onChange={(e) => setQuickIngShrink(e.target.value)}
                      className="w-16 rounded-lg border border-sky-200 bg-white px-2 py-1 text-right text-xs font-mono"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition"
                >
                  Simpan &amp; Gunakan di Menu
                </button>
              </form>
            </div>
          </div>
        )}

        <HppCardModal
          isOpen={Boolean(previewCardProduct)}
          product={previewCardProduct}
          ingredientsMap={ingredientsMap}
          onClose={() => setPreviewCardProduct(null)}
        />
      </div>
    );
  }

  // ==========================================
  // VIEW B: MENU CARDS LIST
  // ==========================================
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Kalkulator HPP Menu &amp; Harga Jual
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Bandingkan HPP Dine-in, Takeaway, dan rekomendasi harga jual GrabFood / GoFood / ShopeeFood.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateNew}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] transition flex items-center justify-center gap-2 shadow-sm shadow-emerald-600/20 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Menu</span>
        </button>
      </div>

      {/* Search & Category Filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari menu kopi, non-kopi, rice bowl, pastry..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {['Semua', ...MENU_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[#5C3A21] text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filteredProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">
            {products.length === 0 ? 'Belum ada menu yang dihitung' : 'Tidak ada menu yang cocok'}
          </p>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Klik tombol di bawah untuk mulai menghitung HPP menu atau gunakan AI Asisten Resep Kedai.
          </p>
          <button
            type="button"
            onClick={openCreateNew}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Hitung Menu Baru</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProducts.map((prod) => {
            const metrics = calculateProductMetrics(prod, ingredientsMap);
            const isDeleting = confirmDeleteId === prod.id;
            const onlinePlatformText = getPlatformLabel(
              prod.platformPreset,
              prod.platformCommissionPercent,
              prod.platformFixedFee
            );

            return (
              <div
                key={prod.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition"
              >
                <div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 truncate">{prod.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {prod.category} · {prod.portions} porsi/batch · Food Cost{' '}
                      <span
                        className={`font-mono font-semibold ${
                          metrics.isHighFoodCost ? 'text-rose-600' : 'text-slate-700'
                        }`}
                      >
                        {formatNumberId(metrics.foodCostDineInPercent, 1)}%
                      </span>
                    </p>
                  </div>

                  {/* Key Metrics Grid */}
                  <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-100">
                    <div>
                      <span className="block text-[11px] text-slate-500">HPP Dine-in</span>
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {formatRupiah(metrics.hppDineIn)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500">HPP Takeaway</span>
                      <span className="text-sm font-bold font-mono tabular-nums text-[#5C3A21]">
                        {formatRupiah(metrics.hppTakeaway)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500">Harga Jual Offline</span>
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {formatRupiah(prod.sellingPrice)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500">Profit Bersih</span>
                      <span
                        className={`text-sm font-bold font-mono tabular-nums ${
                          metrics.isLoss
                            ? 'text-rose-600'
                            : metrics.isLowMargin
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatRupiah(metrics.profitOffline)} ({formatNumberId(metrics.marginOfflinePercent, 0)}%)
                      </span>
                    </div>
                  </div>

                  {/* GrabFood / GoFood Recommendation Strip */}
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-600 truncate pr-2">
                      Rekomendasi {onlinePlatformText}
                    </span>
                    <span className="font-mono font-bold tabular-nums text-emerald-700 shrink-0">
                      {formatRupiah(metrics.recommendedOnlinePrice)}
                    </span>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  {isDeleting ? (
                    <div className="w-full flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-rose-700">Hapus menu ini?</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProduct(prod.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[38px] px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="w-full flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditExisting(prod)}
                        className="flex-1 min-w-[130px] min-h-[42px] px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Hitung / Simulasi</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewCardProduct(prod)}
                        className="min-h-[42px] px-3 rounded-xl border border-[#E7D8CB] bg-[#FDF8F4] text-[#5C3A21] text-xs font-semibold hover:bg-[#F5EADF] transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Kartu HPP</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateProduct(prod)}
                        aria-label={`Duplikat ${prod.name}`}
                        title="Duplikat menu"
                        className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition shrink-0"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(prod.id)}
                        aria-label={`Hapus ${prod.name}`}
                        title="Hapus menu"
                        className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <HppCardModal
        isOpen={Boolean(previewCardProduct)}
        product={previewCardProduct}
        ingredientsMap={ingredientsMap}
        onClose={() => setPreviewCardProduct(null)}
      />
    </div>
  );
};
