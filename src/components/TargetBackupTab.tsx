import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RotateCcw,
  Target,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppBackupData, Ingredient, Product, isBeverageCategory } from '../types';
import { calculateProductMetrics, formatNumberId, formatRupiah } from '../utils/calculations';
import {
  clearUserApiKey,
  getBuildTimeApiKey,
  getSavedUserApiKey,
  saveUserApiKey,
  testGeminiConnection,
} from '../utils/geminiClient';
import { exportBackupJson, validateBackupJson } from '../utils/storage';

interface TargetBackupTabProps {
  ingredients: Ingredient[];
  products: Product[];
  onRestoreBackup: (data: AppBackupData) => void;
  onResetToSeed: () => void;
}

export const TargetBackupTab: React.FC<TargetBackupTabProps> = ({
  ingredients,
  products,
  onRestoreBackup,
  onResetToSeed,
}) => {
  const [targetMonthlyProfit, setTargetMonthlyProfit] = useState<number>(6000000);
  const [monthlyFixedCost, setMonthlyFixedCost] = useState<number>(0);
  const [operatingDays, setOperatingDays] = useState<number>(26);

  const [selectedWeights, setSelectedWeights] = useState<Record<string, number>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImport, setPendingImport] = useState<AppBackupData | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Gemini API Key settings state
  const [savedApiKey, setSavedApiKey] = useState<string>(() => getSavedUserApiKey());
  const [apiKeyInput, setApiKeyInput] = useState<string>(() => getSavedUserApiKey());
  const [showApiKey, setShowApiKey] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setSelectedWeights((prev) => {
      const next: Record<string, number> = { ...prev };
      let changed = false;
      products.forEach((p) => {
        if (next[p.id] === undefined) {
          next[p.id] = 1;
          changed = true;
        }
      });
      Object.keys(next).forEach((id) => {
        if (!products.some((p) => p.id === id)) {
          delete next[id];
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [products]);

  const ingredientsMap = useMemo(() => {
    const map = new Map<string, Ingredient>();
    ingredients.forEach((ing) => map.set(ing.id, ing));
    return map;
  }, [ingredients]);

  const productEvaluations = useMemo(() => {
    return products.map((product) => ({
      product,
      metrics: calculateProductMetrics(product, ingredientsMap),
    }));
  }, [products, ingredientsMap]);

  const simulation = useMemo(() => {
    const activeItems = productEvaluations.filter(
      ({ product }) => (selectedWeights[product.id] || 0) > 0
    );

    const totalWeight = activeItems.reduce(
      (sum, { product }) => sum + (selectedWeights[product.id] || 1),
      0
    );

    if (activeItems.length === 0 || totalWeight <= 0) {
      return {
        hasSelection: false,
        invalidProfit: false,
        dailyCups: 0,
        dailyFoodPortions: 0,
        totalDailyUnits: 0,
        totalMonthlyUnits: 0,
        monthlyRevenue: 0,
        dailyRevenue: 0,
        bepDailyUnits: 0,
        breakdown: [],
      };
    }

    const weightedAvgProfit = activeItems.reduce((sum, { product, metrics }) => {
      const share = (selectedWeights[product.id] || 1) / totalWeight;
      return sum + metrics.profitOffline * share;
    }, 0);

    if (weightedAvgProfit <= 0) {
      return {
        hasSelection: true,
        invalidProfit: true,
        dailyCups: 0,
        dailyFoodPortions: 0,
        totalDailyUnits: 0,
        totalMonthlyUnits: 0,
        monthlyRevenue: 0,
        dailyRevenue: 0,
        bepDailyUnits: 0,
        breakdown: [],
      };
    }

    const days = Math.max(1, operatingDays || 26);
    const totalNeededContribution =
      Math.max(0, targetMonthlyProfit) + Math.max(0, monthlyFixedCost);
    const totalMonthlyUnits = Math.ceil(totalNeededContribution / weightedAvgProfit);
    const bepMonthlyUnits =
      monthlyFixedCost > 0 ? Math.ceil(monthlyFixedCost / weightedAvgProfit) : 0;

    let dailyCups = 0;
    let dailyFoodPortions = 0;

    const breakdown = activeItems.map(({ product, metrics }) => {
      const share = (selectedWeights[product.id] || 1) / totalWeight;
      const monthlyUnits = Math.ceil(totalMonthlyUnits * share);
      const dailyUnits = Math.ceil(monthlyUnits / days);
      const monthlyRev = monthlyUnits * product.sellingPrice;
      const monthlyProfit = monthlyUnits * metrics.profitOffline;
      const isDrink = isBeverageCategory(product.category);

      if (isDrink) {
        dailyCups += dailyUnits;
      } else {
        dailyFoodPortions += dailyUnits;
      }

      return {
        product,
        metrics,
        isDrink,
        sharePercent: share * 100,
        monthlyUnits,
        dailyUnits,
        monthlyRev,
        monthlyProfit,
      };
    });

    const monthlyRevenue = breakdown.reduce((sum, b) => sum + b.monthlyRev, 0);
    const dailyRevenue = monthlyRevenue / days;

    return {
      hasSelection: true,
      invalidProfit: false,
      dailyCups,
      dailyFoodPortions,
      totalDailyUnits: dailyCups + dailyFoodPortions,
      totalMonthlyUnits,
      monthlyRevenue,
      dailyRevenue,
      bepDailyUnits: Math.ceil(bepMonthlyUnits / days),
      breakdown,
    };
  }, [productEvaluations, selectedWeights, targetMonthlyProfit, monthlyFixedCost, operatingDays]);

  const toggleProductSelect = (productId: string) => {
    setSelectedWeights((prev) => ({
      ...prev,
      [productId]: (prev[productId] || 0) > 0 ? 0 : 1,
    }));
  };

  const setProductWeight = (productId: string, weight: number) => {
    setSelectedWeights((prev) => ({
      ...prev,
      [productId]: Math.max(1, Math.min(10, weight)),
    }));
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setStatusMessage(null);

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const validated = validateBackupJson(text);
        setPendingImport(validated);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'File backup tidak valid.');
        setPendingImport(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const confirmImportAction = () => {
    if (!pendingImport) return;
    onRestoreBackup(pendingImport);
    setStatusMessage(
      `Data berhasil dipulihkan: ${pendingImport.ingredients.length} bahan baku/kemasan dan ${pendingImport.products.length} menu.`
    );
    setPendingImport(null);
  };

  const handleExport = () => {
    exportBackupJson(ingredients, products);
    setStatusMessage('File backup (.json) berhasil diunduh.');
    setTimeout(() => setStatusMessage(null), 4000);
  };

  const handleConfirmReset = () => {
    onResetToSeed();
    setConfirmReset(false);
    setStatusMessage(
      'Data dikembalikan ke contoh bahan kedai kopi & makanan serta 2 menu contoh.'
    );
    setTimeout(() => setStatusMessage(null), 4000);
  };

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setAiTestResult({
        type: 'error',
        message: 'Kolom API Key masih kosong. Tempel Gemini API Key kamu sebelum menyimpan.',
      });
      return;
    }
    saveUserApiKey(trimmed);
    setSavedApiKey(trimmed);
    setApiKeyInput(trimmed);
    setAiTestResult({
      type: 'success',
      message: 'API Key berhasil disimpan di browser perangkat ini.',
    });
  };

  const buildApiKey = getBuildTimeApiKey();
  const hasBuildKey = Boolean(buildApiKey);
  const hasSavedKey = Boolean(savedApiKey);
  const isAiReady = hasSavedKey || hasBuildKey;

  const handleDeleteApiKey = () => {
    clearUserApiKey();
    setSavedApiKey('');
    setApiKeyInput('');
    setAiTestResult({
      type: 'success',
      message: hasBuildKey
        ? 'API Key kustom dihapus. AI tetap aktif otomatis menggunakan kunci bawaan sistem.'
        : 'API Key telah dihapus dari penyimpanan browser.',
    });
  };

  const handleTestAiConnection = async () => {
    setAiTesting(true);
    setAiTestResult(null);
    try {
      const candidate = apiKeyInput.trim() || savedApiKey || buildApiKey;
      await testGeminiConnection(candidate);
      setAiTestResult({
        type: 'success',
        message: 'Tes Koneksi AI berhasil! API Key Gemini valid dan siap digunakan.',
      });
    } catch (err) {
      setAiTestResult({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal terhubung ke Gemini API. Periksa koneksi atau API Key kamu.',
      });
    } finally {
      setAiTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          Target Omzet Harian &amp; Pengaturan
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Hitung target penjualan harian, atur Gemini API Key mandiri, dan cadangkan data kedai Anda.
        </p>
      </div>

      {/* SECTION 1: TARGET PROFIT SIMULATOR */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-5">
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">
                Simulasi Target Profit Bulanan Kedai
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Target Keuntungan Bersih / Bulan
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                    Rp
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={500000}
                    value={targetMonthlyProfit}
                    onChange={(e) =>
                      setTargetMonthlyProfit(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm font-bold font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[4000000, 6000000, 10000000, 15000000].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTargetMonthlyProfit(val)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition ${
                        targetMonthlyProfit === val
                          ? 'bg-[#5C3A21] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {formatRupiah(val)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Biaya Tetap Bulanan (Sewa/Barista/WiFi)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                      Rp
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={100000}
                      value={monthlyFixedCost}
                      onChange={(e) =>
                        setMonthlyFixedCost(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 pl-10 pr-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Hari Buka per Bulan
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={operatingDays}
                    onChange={(e) =>
                      setOperatingDays(Math.min(31, Math.max(1, Number(e.target.value) || 26)))
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            {/* Menu Andalan Selection */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Pilih Menu Andalan (Minuman &amp; Makanan)
                </span>
                <span className="text-[11px] text-slate-500">Atur rasio porsi laris</span>
              </div>

              {productEvaluations.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-xl">
                  Tambahkan menu di tab Kalkulator terlebih dahulu untuk menjalankan simulasi.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {productEvaluations.map(({ product, metrics }) => {
                    const weight = selectedWeights[product.id] || 0;
                    const isSelected = weight > 0;
                    const isDrink = isBeverageCategory(product.category);

                    return (
                      <div
                        key={product.id}
                        className={`p-3 flex items-center justify-between gap-3 transition ${
                          isSelected ? 'bg-white' : 'bg-slate-50/70 opacity-70'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleProductSelect(product.id)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[40px]"
                        >
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                              isSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-slate-300 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {product.name}
                            </p>
                            <p className="text-xs text-slate-500 font-mono tabular-nums">
                              {isDrink ? 'Minuman' : 'Makanan'} · Profit{' '}
                              <span
                                className={
                                  metrics.isLoss
                                    ? 'text-rose-600 font-semibold'
                                    : 'text-emerald-700 font-semibold'
                                }
                              >
                                {formatRupiah(metrics.profitOffline)}
                              </span>{' '}
                              · Jual {formatRupiah(product.sellingPrice)}
                            </p>
                          </div>
                        </button>

                        {isSelected && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] text-slate-500">Bobot:</span>
                            <select
                              value={weight}
                              onChange={(e) => setProductWeight(product.id, Number(e.target.value))}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-mono font-semibold text-slate-800"
                            >
                              {[1, 2, 3, 4, 5].map((w) => (
                                <option key={w} value={w}>
                                  {w}x
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right: Target Output (Cup Minuman vs Porsi Makanan per hari) */}
        <div className="lg:col-span-5 space-y-4">
          <section className="bg-[#3B2314] text-white rounded-2xl p-5 space-y-4">
            <span className="text-xs font-medium text-amber-100/80">
              Target Penjualan Harian ({operatingDays} hari buka/bulan)
            </span>

            {!simulation.hasSelection ? (
              <p className="text-sm text-amber-100/80 py-4">
                Pilih minimal 1 menu di sebelah kiri untuk melihat target penjualan harian.
              </p>
            ) : simulation.invalidProfit ? (
              <div className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  Rata-rata profit menu yang dipilih ≤ Rp0. Naikkan harga jual offline menu agar
                  target profit bisa dihitung.
                </span>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-white/10">
                    <span className="block text-[11px] text-amber-100/80">Minuman / Hari</span>
                    <div className="flex items-baseline gap-1.5 mt-1">
                      <span className="text-3xl font-bold font-mono tabular-nums text-emerald-400">
                        {formatNumberId(simulation.dailyCups, 0)}
                      </span>
                      <span className="text-xs text-amber-100/80">cup</span>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white/10">
                    <span className="block text-[11px] text-amber-100/80">Makanan / Hari</span>
                    <div className="flex items-baseline gap-1.5 mt-1">
                      <span className="text-3xl font-bold font-mono tabular-nums text-amber-300">
                        {formatNumberId(simulation.dailyFoodPortions, 0)}
                      </span>
                      <span className="text-xs text-amber-100/80">porsi</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10 text-xs">
                  <div>
                    <span className="block text-amber-100/70">Total Terjual / Hari</span>
                    <span className="text-sm font-bold font-mono tabular-nums text-white mt-0.5 block">
                      {formatNumberId(simulation.totalDailyUnits, 0)} item/hari
                    </span>
                  </div>
                  <div>
                    <span className="block text-amber-100/70">Omzet Kotor / Hari</span>
                    <span className="text-sm font-bold font-mono tabular-nums text-white mt-0.5 block">
                      {formatRupiah(simulation.dailyRevenue)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-amber-100/70">Omzet Kotor / Bulan</span>
                    <span className="text-sm font-bold font-mono tabular-nums text-emerald-300 mt-0.5 block">
                      {formatRupiah(simulation.monthlyRevenue)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-amber-100/70">BEP Biaya Tetap</span>
                    <span className="text-sm font-bold font-mono tabular-nums text-white mt-0.5 block">
                      {monthlyFixedCost > 0
                        ? `${formatNumberId(simulation.bepDailyUnits, 0)} item/hari`
                        : '0 (Tanpa biaya tetap)'}
                    </span>
                  </div>
                </div>
              </>
            )}
          </section>

          {simulation.breakdown.length > 0 && !simulation.invalidProfit && (
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Rincian Target per Menu Andalan
              </h3>
              <div className="divide-y divide-slate-100">
                {simulation.breakdown.map((row) => (
                  <div key={row.product.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {row.product.name}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        Bauran {formatNumberId(row.sharePercent, 0)}% · {row.monthlyUnits}{' '}
                        {row.isDrink ? 'cup' : 'porsi'}/bln
                      </p>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <p className="text-sm font-bold text-emerald-700">
                        {formatNumberId(row.dailyUnits, 0)} {row.isDrink ? 'cup' : 'porsi'}/hr
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Profit {formatRupiah(row.monthlyProfit)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* SECTION 2: BACKUP & RESTORE JSON */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="pb-3 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">
            Manajemen Data &amp; Backup (.json)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tersimpan otomatis di browser ({ingredients.length} bahan/kemasan, {products.length}{' '}
            menu). Export JSON kapan saja untuk cadangan data kedai Anda.
          </p>
        </div>

        {statusMessage && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {importError && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-700">
            {importError}
          </div>
        )}

        {pendingImport && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
            <p className="text-xs sm:text-sm font-semibold text-amber-950">
              Konfirmasi Restore Data Backup
            </p>
            <p className="text-xs text-amber-800">
              File berisi <strong>{pendingImport.ingredients.length} bahan/kemasan</strong> dan{' '}
              <strong>{pendingImport.products.length} menu</strong>. Data saat ini akan diganti
              dengan isi file backup ini.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={confirmImportAction}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition"
              >
                Ya, Pulihkan Data
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Export Backup (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[48px] px-4 py-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4 text-slate-600" />
            <span>Import Restore (.json)</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileImport}
            className="hidden"
          />

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmReset}
                className="flex-1 min-h-[48px] px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition"
              >
                Konfirmasi Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[48px] px-3 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
              >
                Batal
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="min-h-[48px] px-4 py-3 rounded-xl border border-rose-200 bg-rose-50/50 text-rose-700 text-sm font-semibold hover:bg-rose-50 transition flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Data Contoh</span>
            </button>
          )}
        </div>
      </section>

      {/* SECTION 3: PENGATURAN AI (GEMINI API KEY) */}
      <section
        id="ai-key-settings"
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 scroll-mt-20"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FDF8F4] border border-[#E7D8CB] text-[#5C3A21] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Pengaturan AI (Gemini API Key)
              </h2>
              <p className="text-xs text-slate-500">
                {isAiReady
                  ? 'Fitur AI Scan Struk Belanja & AI Asisten Resep siap langsung dipakai.'
                  : 'Diperlukan untuk fitur AI Scan Struk Belanja & AI Asisten Resep di hosting statis.'}
              </p>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap self-start sm:self-auto ${
              isAiReady
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {hasSavedKey ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>AI Aktif (API Key Tersimpan)</span>
              </>
            ) : hasBuildKey ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>AI Aktif Otomatis</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>API Key Belum Diatur</span>
              </>
            )}
          </div>
        </div>

        {hasBuildKey && !hasSavedKey && (
          <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Kunci AI bawaan sudah aktif otomatis. Kamu bisa langsung memakai{' '}
              <strong>Tes Koneksi AI</strong>, <strong>AI Scan Struk Belanja</strong>, dan{' '}
              <strong>AI Asisten Resep</strong> tanpa mengisi kolom di bawah (kolom ini hanya
              opsional jika ingin mengganti dengan API Key pribadi).
            </span>
          </div>
        )}

        <form onSubmit={handleSaveApiKey} className="space-y-3">
          <div>
            <label
              htmlFor="gemini-api-key-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {hasBuildKey
                ? 'Gemini API Key Pribadi (Opsional / Cadangan)'
                : 'Gemini API Key'}
            </label>
            <div className="relative">
              <input
                id="gemini-api-key-input"
                type={showApiKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  hasBuildKey
                    ? 'Opsional: isi jika ingin mengganti key bawaan (AIza...)'
                    : 'Masukkan Gemini API Key (AIza...)'
                }
                autoComplete="off"
                className="w-full min-h-[46px] rounded-xl border border-slate-200 pl-3.5 pr-12 py-2.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((v) => !v)}
                aria-label={showApiKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 transition"
              >
                {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-1.5">
              Gratis! Dapatkan API Key di{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
              >
                aistudio.google.com/apikey
              </a>
              . Key hanya tersimpan aman di browser perangkat ini.
            </p>
          </div>

          {aiTestResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2 ${
                aiTestResult.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {aiTestResult.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span>{aiTestResult.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition inline-flex items-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>Simpan Key</span>
            </button>

            <button
              type="button"
              disabled={aiTesting}
              onClick={handleTestAiConnection}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#5C3A21] text-white text-sm font-semibold hover:bg-[#4A2C1D] disabled:opacity-60 transition inline-flex items-center gap-2"
            >
              {aiTesting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Mengetes Koneksi...</span>
                </>
              ) : (
                <span>Tes Koneksi AI</span>
              )}
            </button>

            {hasSavedKey && (
              <button
                type="button"
                onClick={handleDeleteApiKey}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50/50 text-rose-700 text-sm font-semibold hover:bg-rose-50 transition inline-flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                <span>Hapus Key</span>
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
};
