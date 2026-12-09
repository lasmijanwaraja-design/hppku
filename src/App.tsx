import { useEffect, useState } from 'react';
import {
  Calculator,
  DatabaseBackup,
  LayoutDashboard,
  Package,
  Target,
} from 'lucide-react';
import { CalculatorTab } from './components/CalculatorTab';
import { DashboardTab } from './components/DashboardTab';
import { IngredientsTab } from './components/IngredientsTab';
import { TargetBackupTab } from './components/TargetBackupTab';
import { SEED_INGREDIENTS, SEED_PRODUCTS } from './data/seedData';
import { AppBackupData, Ingredient, Product, TabKey } from './types';
import { loadInitialData, saveIngredients, saveProducts } from './utils/storage';

const NAV_ITEMS: Array<{
  key: TabKey;
  label: string;
  mobileLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    key: 'dashboard',
    label: 'Dashboard F&B',
    mobileLabel: 'Dashboard',
    icon: LayoutDashboard,
  },
  {
    key: 'ingredients',
    label: 'Bahan, Es & Kemasan',
    mobileLabel: 'Bahan & Es',
    icon: Package,
  },
  {
    key: 'calculator',
    label: 'Kalkulator Menu',
    mobileLabel: 'Kalkulator',
    icon: Calculator,
  },
  {
    key: 'target',
    label: 'Target & Pengaturan',
    mobileLabel: 'Pengaturan',
    icon: Target,
  },
];

export default function App() {
  const [initialData] = useState(() => loadInitialData());
  const [ingredients, setIngredients] = useState<Ingredient[]>(initialData.ingredients);
  const [products, setProducts] = useState<Product[]>(initialData.products);
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');

  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [creatingNewTrigger, setCreatingNewTrigger] = useState<number>(0);

  useEffect(() => {
    saveIngredients(ingredients);
  }, [ingredients]);

  useEffect(() => {
    saveProducts(products);
  }, [products]);

  const handleAddIngredient = (ing: Ingredient) => {
    setIngredients((prev) => [ing, ...prev]);
  };

  const handleAddManyIngredients = (newItems: Ingredient[]) => {
    setIngredients((prev) => [...newItems, ...prev]);
  };

  const handleUpdateIngredient = (updated: Ingredient) => {
    setIngredients((prev) => prev.map((ing) => (ing.id === updated.id ? updated : ing)));
  };

  const handleDeleteIngredient = (id: string) => {
    setIngredients((prev) => prev.filter((ing) => ing.id !== id));
  };

  const handleSaveProduct = (product: Product) => {
    setProducts((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      if (exists) {
        return prev.map((p) => (p.id === product.id ? product : p));
      }
      return [product, ...prev];
    });
  };

  const handleDeleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleRestoreBackup = (data: AppBackupData) => {
    setIngredients(data.ingredients);
    setProducts(data.products);
    setEditingProductId(null);
  };

  const handleResetToSeed = () => {
    setIngredients(SEED_INGREDIENTS);
    setProducts(SEED_PRODUCTS);
    setEditingProductId(null);
  };

  const handleQuickAddProduct = () => {
    setEditingProductId(null);
    setCreatingNewTrigger((n) => n + 1);
    setActiveTab('calculator');
  };

  const handleEditProductFromDashboard = (productId: string) => {
    setEditingProductId(productId);
    setActiveTab('calculator');
  };

  const handleTabSwitch = (tab: TabKey) => {
    if (tab !== 'calculator') {
      setEditingProductId(null);
    }
    setActiveTab(tab);
  };

  const handleGoToAiSettings = () => {
    setEditingProductId(null);
    setActiveTab('target');
    setTimeout(() => {
      document.getElementById('ai-key-settings')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="px-6 h-16 flex items-center border-b border-slate-100">
          <span className="text-lg font-bold tracking-tight text-[#3B2314] whitespace-nowrap">
            Kedai<span className="text-emerald-600">HPP</span>
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleTabSwitch(item.key)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition whitespace-nowrap ${
                  isActive
                    ? 'bg-[#FDF8F4] text-[#4A2C1D] border border-[#E7D8CB]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 ${
                    isActive ? 'text-[#5C3A21]' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100">
          <button
            type="button"
            onClick={() => handleTabSwitch('target')}
            className="w-full px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 transition flex items-center gap-2.5 text-left"
          >
            <DatabaseBackup className="w-4 h-4 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-800 truncate">
                Simpan Otomatis Aktif
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {ingredients.length} bahan · {products.length} menu
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-4">
        <span className="text-base font-bold tracking-tight text-[#3B2314] whitespace-nowrap shrink-0">
          Kedai<span className="text-emerald-600">HPP</span>
        </span>
        <button
          type="button"
          onClick={() => handleTabSwitch('target')}
          className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <DatabaseBackup className="w-3.5 h-3.5 text-emerald-600" />
          <span>Pengaturan</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
          {activeTab === 'dashboard' && (
            <DashboardTab
              ingredients={ingredients}
              products={products}
              onAddProduct={handleQuickAddProduct}
              onGoToIngredients={() => handleTabSwitch('ingredients')}
              onEditProduct={handleEditProductFromDashboard}
              onGoToCalculator={() => handleTabSwitch('calculator')}
            />
          )}

          {activeTab === 'ingredients' && (
            <IngredientsTab
              ingredients={ingredients}
              onAddIngredient={handleAddIngredient}
              onAddManyIngredients={handleAddManyIngredients}
              onUpdateIngredient={handleUpdateIngredient}
              onDeleteIngredient={handleDeleteIngredient}
              onGoToSettings={handleGoToAiSettings}
            />
          )}

          {activeTab === 'calculator' && (
            <CalculatorTab
              ingredients={ingredients}
              products={products}
              editingProductId={editingProductId}
              creatingNewTrigger={creatingNewTrigger}
              onSelectEditProduct={setEditingProductId}
              onSaveProduct={handleSaveProduct}
              onDeleteProduct={handleDeleteProduct}
              onAddIngredient={handleAddIngredient}
              onAddManyIngredients={handleAddManyIngredients}
              onGoToSettings={handleGoToAiSettings}
            />
          )}

          {activeTab === 'target' && (
            <TargetBackupTab
              ingredients={ingredients}
              products={products}
              onRestoreBackup={handleRestoreBackup}
              onResetToSeed={handleResetToSeed}
            />
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        aria-label="Navigasi utama"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-4 h-16 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleTabSwitch(item.key)}
                className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-1 transition px-1 ${
                  isActive ? 'text-[#5C3A21]' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 1.9} />
                <span className="text-[11px] font-semibold tracking-tight leading-none whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
