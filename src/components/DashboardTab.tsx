import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Coffee,
  Percent,
  Plus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Ingredient, Product, ProductMetrics, isBeverageCategory } from '../types';
import { calculateProductMetrics, formatNumberId, formatRupiah } from '../utils/calculations';

interface DashboardTabProps {
  ingredients: Ingredient[];
  products: Product[];
  onAddProduct: () => void;
  onGoToIngredients: () => void;
  onEditProduct: (productId: string) => void;
  onGoToCalculator: () => void;
}

interface ProductWithMetrics {
  product: Product;
  metrics: ProductMetrics;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  ingredients,
  products,
  onAddProduct,
  onGoToIngredients,
  onEditProduct,
  onGoToCalculator,
}) => {
  const ingredientsMap = useMemo(() => {
    const map = new Map<string, Ingredient>();
    ingredients.forEach((ing) => map.set(ing.id, ing));
    return map;
  }, [ingredients]);

  const evaluatedProducts: ProductWithMetrics[] = useMemo(() => {
    return products.map((product) => ({
      product,
      metrics: calculateProductMetrics(product, ingredientsMap),
    }));
  }, [products, ingredientsMap]);

  const summary = useMemo(() => {
    const beverageCount = evaluatedProducts.filter((e) =>
      isBeverageCategory(e.product.category)
    ).length;
    const foodCount = evaluatedProducts.length - beverageCount;

    if (evaluatedProducts.length === 0) {
      return {
        totalProducts: 0,
        beverageCount: 0,
        foodCount: 0,
        avgFoodCost: 0,
        avgMargin: 0,
        mostProfitable: null as ProductWithMetrics | null,
        lowestMargin: null as ProductWithMetrics | null,
        alertList: [] as ProductWithMetrics[],
      };
    }

    const avgFoodCost =
      evaluatedProducts.reduce((acc, item) => acc + item.metrics.foodCostDineInPercent, 0) /
      evaluatedProducts.length;

    const avgMargin =
      evaluatedProducts.reduce((acc, item) => acc + item.metrics.marginOfflinePercent, 0) /
      evaluatedProducts.length;

    const byProfitDesc = [...evaluatedProducts].sort(
      (a, b) => b.metrics.profitOffline - a.metrics.profitOffline
    );
    const byMarginAsc = [...evaluatedProducts].sort(
      (a, b) => a.metrics.marginOfflinePercent - b.metrics.marginOfflinePercent
    );

    const alertList = evaluatedProducts.filter(
      (item) => item.metrics.isHighFoodCost || item.metrics.isLowMargin
    );

    return {
      totalProducts: evaluatedProducts.length,
      beverageCount,
      foodCount,
      avgFoodCost,
      avgMargin,
      mostProfitable: byProfitDesc[0],
      lowestMargin: byMarginAsc[0],
      alertList,
    };
  }, [evaluatedProducts]);

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Dashboard F&amp;B Kedai
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pantau Food Cost, margin bersih, dan kelayakan harga jual menu minuman &amp; makanan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onGoToIngredients}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 active:scale-[0.99] transition flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-4 h-4 text-slate-500" />
            <span>+ Update Harga Bahan</span>
          </button>
          <button
            type="button"
            onClick={onAddProduct}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] transition flex items-center gap-2 shadow-sm shadow-emerald-600/20 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>+ Tambah Menu Baru</span>
          </button>
        </div>
      </div>

      {/* Automatic Warning Banner: Food Cost > 35% or Margin < 25% */}
      {summary.alertList.length > 0 && (
        <div role="alert" className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-amber-950">
                Peringatan Food Cost &gt; 35% atau Margin &lt; 25%
              </h2>
              <p className="text-xs sm:text-sm text-amber-900 mt-0.5">
                Terdapat {summary.alertList.length} menu yang melebihi batas ideal Food Cost (35%) atau
                margin bersih di bawah 25%. Klik menu untuk menyesuaikan resep atau harga jual.
              </p>

              <div className="mt-3 divide-y divide-amber-200/70 bg-white/85 border border-amber-200/80 rounded-xl overflow-hidden">
                {summary.alertList.map(({ product, metrics }) => {
                  const reasons: string[] = [];
                  if (metrics.isHighFoodCost) {
                    reasons.push(`Food Cost ${formatNumberId(metrics.foodCostDineInPercent, 1)}%`);
                  }
                  if (metrics.isLowMargin) {
                    reasons.push(`Margin ${formatNumberId(metrics.marginOfflinePercent, 1)}%`);
                  }

                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => onEditProduct(product.id)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-amber-50/70 transition"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {product.name}
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          HPP Dine-in {formatRupiah(metrics.hppDineIn)} · Jual{' '}
                          {formatRupiah(product.sellingPrice)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-bold font-mono tabular-nums ${
                            metrics.isLoss ? 'text-rose-600' : 'text-amber-800'
                          }`}
                        >
                          {reasons.join(' · ')}
                        </span>
                        <ArrowRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* KPI Grid (5 cards responsive: 2 cols mobile, 5 cols xl or 3+2) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2 text-slate-500 text-xs font-medium">
            <span>Menu Terdaftar</span>
            <Coffee className="w-4 h-4 text-[#5C3A21] shrink-0" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {summary.totalProducts}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {summary.beverageCount} Minuman · {summary.foodCount} Makanan
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2 text-slate-500 text-xs font-medium">
            <span>Rata-rata Food Cost</span>
            <Percent className="w-4 h-4 text-[#5C3A21] shrink-0" />
          </div>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-2 ${
              summary.totalProducts === 0
                ? 'text-slate-400'
                : summary.avgFoodCost > 35
                ? 'text-rose-600'
                : 'text-slate-900'
            }`}
          >
            {formatNumberId(summary.avgFoodCost, 1)}%
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {summary.totalProducts === 0
              ? 'Belum ada menu'
              : summary.avgFoodCost <= 35
              ? 'Ideal (target ≤ 35%)'
              : 'Tinggi (di atas 35%)'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2 text-slate-500 text-xs font-medium">
            <span>Rata-rata Margin</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-2 ${
              summary.totalProducts === 0
                ? 'text-slate-400'
                : summary.avgMargin < 25
                ? 'text-amber-600'
                : 'text-emerald-600'
            }`}
          >
            {formatNumberId(summary.avgMargin, 1)}%
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {summary.totalProducts === 0
              ? 'Belum ada menu'
              : summary.avgMargin >= 25
              ? 'Sehat (target ≥ 25%)'
              : 'Tipis (di bawah 25%)'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2 text-slate-500 text-xs font-medium">
            <span>Menu Paling Untung</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          {summary.mostProfitable ? (
            <>
              <p className="text-xl sm:text-2xl font-bold text-emerald-600 font-mono tabular-nums mt-2">
                {formatRupiah(summary.mostProfitable.metrics.profitOffline)}
              </p>
              <p className="text-xs font-medium text-slate-700 truncate mt-1">
                {summary.mostProfitable.product.name}
              </p>
            </>
          ) : (
            <p className="text-lg font-semibold text-slate-400 mt-3">—</p>
          )}
        </div>

        <div className="col-span-2 lg:col-span-1 bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2 text-slate-500 text-xs font-medium">
            <span>Margin Terendah</span>
            <TrendingDown className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          {summary.lowestMargin ? (
            <>
              <p
                className={`text-2xl font-bold font-mono tabular-nums mt-2 ${
                  summary.lowestMargin.metrics.isLoss
                    ? 'text-rose-600'
                    : summary.lowestMargin.metrics.isLowMargin
                    ? 'text-amber-600'
                    : 'text-slate-900'
                }`}
              >
                {formatNumberId(summary.lowestMargin.metrics.marginOfflinePercent, 1)}%
              </p>
              <p className="text-xs font-medium text-slate-700 truncate mt-1">
                {summary.lowestMargin.product.name}
              </p>
            </>
          ) : (
            <p className="text-lg font-semibold text-slate-400 mt-3">—</p>
          )}
        </div>
      </div>

      {/* Menu Cost & Margin Comparison */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Struktur Modal &amp; Food Cost per Menu
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Perbandingan HPP Dine-in, Takeaway, dan Profit Offline. Ketuk menu untuk mengubah simulasi.
            </p>
          </div>
          {products.length > 0 && (
            <button
              type="button"
              onClick={onGoToCalculator}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
            >
              Kelola Menu →
            </button>
          )}
        </div>

        {evaluatedProducts.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl">
            <p className="text-sm font-medium text-slate-700">Belum ada menu kedai terdaftar</p>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Mulai hitung HPP kopi, minuman, atau makanan Anda sekarang.
            </p>
            <button
              type="button"
              onClick={onAddProduct}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Menu Pertama</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {evaluatedProducts.map(({ product, metrics }) => {
              const total = Math.max(1, product.sellingPrice || metrics.hppTakeaway);
              const rawPct = Math.min(100, (metrics.rawMaterialPerPortion / total) * 100);
              const icePct = Math.min(100 - rawPct, (metrics.iceWaterPerPortion / total) * 100);
              const ovhPct = Math.min(100 - rawPct - icePct, (metrics.overheadPerPortion / total) * 100);
              const profitPct = Math.max(0, 100 - rawPct - icePct - ovhPct);

              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => onEditProduct(product.id)}
                  className="w-full py-3.5 text-left hover:bg-slate-50/80 transition rounded-xl px-2 -mx-2 flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-slate-900 truncate block">
                        {product.name}
                      </span>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                        {product.category} · Dine-in {formatRupiah(metrics.hppDineIn)} · Takeaway{' '}
                        {formatRupiah(metrics.hppTakeaway)}
                      </p>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-sm font-bold text-slate-900">
                        {formatRupiah(product.sellingPrice)}
                      </div>
                      <div
                        className={`text-xs font-semibold ${
                          metrics.isLoss
                            ? 'text-rose-600'
                            : metrics.isHighFoodCost || metrics.isLowMargin
                            ? 'text-amber-700'
                            : 'text-emerald-600'
                        }`}
                      >
                        {formatRupiah(metrics.profitOffline)} ({formatNumberId(metrics.marginOfflinePercent, 1)}%)
                      </div>
                    </div>
                  </div>

                  {/* Stacked proportion bar (Dine-in vs Offline Price) */}
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                      <div style={{ width: `${rawPct}%` }} className="bg-[#5C3A21] h-full" />
                      <div style={{ width: `${icePct}%` }} className="bg-sky-600 h-full" />
                      <div style={{ width: `${ovhPct}%` }} className="bg-amber-600 h-full" />
                      <div
                        style={{ width: `${profitPct}%` }}
                        className={`${metrics.isLoss ? 'bg-rose-500' : 'bg-emerald-600'} h-full`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>
                        Food Cost: {formatNumberId(metrics.foodCostDineInPercent, 1)}%
                      </span>
                      <span>
                        Rekomendasi Online: {formatRupiah(metrics.recommendedOnlinePrice)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}

            {/* Legend */}
            <div className="pt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#5C3A21]" />
                Bahan Utama
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-600" />
                Es Batu &amp; Air
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-600" />
                Overhead
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" />
                Profit Offline
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
