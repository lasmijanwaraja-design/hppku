import React, { useMemo, useState } from 'react';
import { Camera, Edit2, Plus, Search, Snowflake, Trash2, X } from 'lucide-react';
import {
  INGREDIENT_CATEGORIES,
  INGREDIENT_UNITS,
  Ingredient,
  IngredientCategory,
  IngredientUnit,
} from '../types';
import {
  createId,
  formatNumberId,
  formatRupiah,
  formatUnitPrice,
  getEffectiveContent,
  getIngredientUnitPrice,
} from '../utils/calculations';
import { ScanReceiptModal, ScannedIngredientDraft } from './ScanReceiptModal';

interface IngredientsTabProps {
  ingredients: Ingredient[];
  onAddIngredient: (ing: Ingredient) => void;
  onAddManyIngredients: (ings: Ingredient[]) => void;
  onUpdateIngredient: (ing: Ingredient) => void;
  onDeleteIngredient: (id: string) => void;
  onGoToSettings: () => void;
}

export const IngredientsTab: React.FC<IngredientsTabProps> = ({
  ingredients,
  onAddIngredient,
  onAddManyIngredients,
  onUpdateIngredient,
  onDeleteIngredient,
  onGoToSettings,
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isScanOpen, setIsScanOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [category, setCategory] = useState<IngredientCategory>('Kopi & Bubuk Minuman');
  const [buyPrice, setBuyPrice] = useState<string>('180000');
  const [netContent, setNetContent] = useState<string>('1000');
  const [unit, setUnit] = useState<IngredientUnit>('gram');
  const [shrinkagePercent, setShrinkagePercent] = useState<string>('10');

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients.filter((ing) => {
      const matchCategory = selectedCategory === 'Semua' || ing.category === selectedCategory;
      const matchQuery =
        !q || ing.name.toLowerCase().includes(q) || ing.category.toLowerCase().includes(q);
      return matchCategory && matchQuery;
    });
  }, [ingredients, search, selectedCategory]);

  const openCreateModal = () => {
    setEditingId(null);
    setName('');
    setCategory('Kopi & Bubuk Minuman');
    setBuyPrice('');
    setNetContent('');
    setUnit('gram');
    setShrinkagePercent('10');
    setIsFormOpen(true);
  };

  const openEditModal = (ing: Ingredient) => {
    setEditingId(ing.id);
    setName(ing.name);
    setCategory(ing.category);
    setBuyPrice(String(ing.buyPrice));
    setNetContent(String(ing.netContent));
    setUnit(ing.unit);
    setShrinkagePercent(String(ing.shrinkagePercent ?? (ing.category === 'Es Batu & Air' ? 10 : 0)));
    setIsFormOpen(true);
  };

  const handleCategoryChange = (nextCat: IngredientCategory) => {
    setCategory(nextCat);
    if (nextCat === 'Es Batu & Air') {
      if (!shrinkagePercent || shrinkagePercent === '0') {
        setShrinkagePercent('10');
      }
      if (unit === 'pcs') setUnit('gram');
    } else if (nextCat === 'Kemasan') {
      setUnit('pcs');
    }
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const priceNum = Math.max(0, Number(buyPrice) || 0);
    const contentNum = Math.max(0.01, Number(netContent) || 1);
    const shrinkNum =
      category === 'Es Batu & Air'
        ? Math.min(90, Math.max(0, Number(shrinkagePercent) || 0))
        : 0;

    const payload: Ingredient = {
      id: editingId || createId('ing'),
      name: name.trim(),
      category,
      buyPrice: priceNum,
      netContent: contentNum,
      unit,
      shrinkagePercent: shrinkNum,
      updatedAt: new Date().toISOString(),
    };

    if (editingId) {
      onUpdateIngredient(payload);
    } else {
      onAddIngredient(payload);
    }
    setIsFormOpen(false);
  };

  const handleImportScanned = (items: Omit<ScannedIngredientDraft, 'tempId' | 'selected'>[]) => {
    const now = new Date().toISOString();
    const newIngredients: Ingredient[] = items.map((item) => ({
      id: createId('ing'),
      name: item.name,
      category: item.category,
      buyPrice: item.buyPrice,
      netContent: item.netContent,
      unit: item.unit,
      shrinkagePercent: item.category === 'Es Batu & Air' ? item.shrinkagePercent : 0,
      updatedAt: now,
    }));
    onAddManyIngredients(newIngredients);
  };

  const previewBuyPrice = Number(buyPrice) || 0;
  const previewRawContent = Number(netContent) || 0;
  const previewShrink =
    category === 'Es Batu & Air' ? Math.min(90, Math.max(0, Number(shrinkagePercent) || 0)) : 0;
  const previewEffectiveContent =
    category === 'Es Batu & Air'
      ? previewRawContent * (1 - previewShrink / 100)
      : previewRawContent;
  const previewUnitPrice =
    previewEffectiveContent > 0 ? previewBuyPrice / previewEffectiveContent : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Master Bahan, Es &amp; Kemasan
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Kelola bahan minuman, dapur, kemasan, dan faktor penyusutan es batu secara otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsScanOpen(true)}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm font-semibold hover:bg-emerald-100 active:scale-[0.99] transition flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Camera className="w-4 h-4 text-emerald-700" />
            <span>Scan Struk AI</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] transition flex items-center gap-2 shadow-sm shadow-emerald-600/20 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Bahan</span>
          </button>
        </div>
      </div>

      {/* Search & Category Filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kopi, susu, es batu, ayam, cup 14 oz, paper bowl..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {['Semua', ...INGREDIENT_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-[#5C3A21] text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {filteredIngredients.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">
            {ingredients.length === 0
              ? 'Belum ada bahan terdaftar'
              : 'Tidak ada bahan yang cocok dengan filter'}
          </p>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Tambahkan bahan baku, es batu, atau kemasan secara manual maupun lewat Scan Struk AI.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Bahan Baru</span>
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
          {filteredIngredients.map((ing) => {
            const unitPrice = getIngredientUnitPrice(ing);
            const effectiveContent = getEffectiveContent(ing);
            const hasShrinkage =
              ing.category === 'Es Batu & Air' && (ing.shrinkagePercent ?? 0) > 0;
            const isDeleting = confirmDeleteId === ing.id;

            return (
              <div
                key={ing.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                      {ing.name}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {ing.category} · Beli {formatRupiah(ing.buyPrice)} /{' '}
                    <span className="font-mono tabular-nums">
                      {formatNumberId(ing.netContent, 0)} {ing.unit}
                    </span>
                    {hasShrinkage && (
                      <span className="text-sky-700 font-medium">
                        {' '}
                        · Susut {ing.shrinkagePercent}% (siap pakai{' '}
                        <span className="font-mono tabular-nums">
                          {formatNumberId(effectiveContent, 0)} {ing.unit}
                        </span>
                        )
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4">
                  <div className="sm:text-right">
                    <span className="block text-[11px] text-slate-500">
                      {hasShrinkage ? 'Harga Efektif' : 'Harga Satuan Terkecil'}
                    </span>
                    <span className="text-sm sm:text-base font-bold text-emerald-700 font-mono tabular-nums">
                      {formatUnitPrice(unitPrice)} / {ing.unit}
                    </span>
                  </div>

                  {isDeleting ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteIngredient(ing.id);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[38px] px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition"
                      >
                        Ya, Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50 transition"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(ing)}
                        aria-label={`Edit ${ing.name}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ing.id)}
                        aria-label={`Hapus ${ing.name}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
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

      {/* Add / Edit Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl">
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 mb-1" />
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Bahan / Kemasan' : 'Tambah Bahan / Kemasan Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Bahan / Kemasan
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Misal: Es Batu Kristal atau Cup 14 oz"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kategori
                </label>
                <select
                  value={category}
                  onChange={(e) => handleCategoryChange(e.target.value as IngredientCategory)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                >
                  {INGREDIENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Harga Beli per Kemasan (Rp)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                    Rp
                  </span>
                  <input
                    type="number"
                    min={0}
                    required
                    value={buyPrice}
                    onChange={(e) => setBuyPrice(e.target.value)}
                    placeholder="10000"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Isi Bersih Awal
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    required
                    value={netContent}
                    onChange={(e) => setNetContent(e.target.value)}
                    placeholder="10000"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Satuan
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as IngredientUnit)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  >
                    {INGREDIENT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Special Ice Shrinkage Factor Section */}
              {category === 'Es Batu & Air' && (
                <div className="rounded-xl bg-sky-50 border border-sky-200 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sky-900">
                      <Snowflake className="w-4 h-4 text-sky-600 shrink-0" />
                      <label className="text-xs font-bold">
                        Estimasi Penyusutan / Mencair (%)
                      </label>
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={80}
                        step={1}
                        value={shrinkagePercent}
                        onChange={(e) => setShrinkagePercent(e.target.value)}
                        className="w-16 rounded-lg border border-sky-200 bg-white px-2 py-1 text-right text-xs font-mono font-bold tabular-nums text-sky-900"
                      />
                      <span className="text-xs font-semibold text-sky-800">%</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-sky-800">
                    Berat efektif siap pakai:{' '}
                    <strong className="font-mono tabular-nums">
                      {formatNumberId(previewEffectiveContent, 0)} {unit}
                    </strong>{' '}
                    (dari {formatNumberId(previewRawContent, 0)} {unit} awal)
                  </p>
                </div>
              )}

              {/* Real-time Unit Price Preview */}
              <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3.5 flex items-center justify-between">
                <span className="text-xs font-medium text-emerald-900">
                  {category === 'Es Batu & Air' && previewShrink > 0
                    ? 'Harga Efektif Siap Pakai'
                    : 'Harga Satuan Terkecil'}
                </span>
                <span className="text-base font-bold text-emerald-700 font-mono tabular-nums">
                  {formatUnitPrice(previewUnitPrice)} / {unit}
                </span>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition"
                >
                  {editingId ? 'Simpan Perubahan' : 'Simpan Bahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ScanReceiptModal
        isOpen={isScanOpen}
        onClose={() => setIsScanOpen(false)}
        onImportItems={handleImportScanned}
        onGoToSettings={onGoToSettings}
      />
    </div>
  );
};
