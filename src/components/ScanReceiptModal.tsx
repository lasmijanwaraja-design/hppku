import React, { useState } from 'react';
import { Camera, Check, FileText, KeyRound, Loader2, Trash2, Upload, X } from 'lucide-react';
import {
  INGREDIENT_CATEGORIES,
  INGREDIENT_UNITS,
  IngredientCategory,
  IngredientUnit,
} from '../types';
import { formatUnitPrice } from '../utils/calculations';
import { MissingApiKeyError, scanReceiptWithAi } from '../utils/geminiClient';

export interface ScannedIngredientDraft {
  tempId: string;
  selected: boolean;
  name: string;
  category: IngredientCategory;
  buyPrice: number;
  netContent: number;
  unit: IngredientUnit;
  shrinkagePercent: number;
}

interface ScanReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportItems: (items: Omit<ScannedIngredientDraft, 'tempId' | 'selected'>[]) => void;
  onGoToSettings: () => void;
}

export const ScanReceiptModal: React.FC<ScanReceiptModalProps> = ({
  isOpen,
  onClose,
  onImportItems,
  onGoToSettings,
}) => {
  const [mode, setMode] = useState<'image' | 'text'>('image');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');
  const [receiptText, setReceiptText] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isMissingKey, setIsMissingKey] = useState(false);
  const [drafts, setDrafts] = useState<ScannedIngredientDraft[]>([]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setImagePreview(result);
      const commaIdx = result.indexOf(',');
      if (commaIdx !== -1) {
        setImageBase64(result.slice(commaIdx + 1));
        setImageMimeType(file.type || 'image/jpeg');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async () => {
    setError(null);
    setIsMissingKey(false);
    setLoading(true);
    try {
      const items = await scanReceiptWithAi(
        mode === 'image' ? { imageBase64, mimeType: imageMimeType } : { receiptText }
      );

      if (!items || items.length === 0) {
        setError(
          'Tidak ditemukan item bahan pada struk atau teks tersebut. Coba foto lebih jelas atau tempel teksnya.'
        );
        setDrafts([]);
      } else {
        setDrafts(
          items.map((item, idx) => ({
            tempId: `scan-${Date.now()}-${idx}`,
            selected: true,
            name: item.name,
            category: item.category,
            buyPrice: item.buyPrice,
            netContent: item.netContent,
            unit: item.unit,
            shrinkagePercent:
              item.category === 'Es Batu & Air' ? item.shrinkagePercent ?? 10 : 0,
          }))
        );
      }
    } catch (err) {
      if (err instanceof MissingApiKeyError) {
        setIsMissingKey(true);
      }
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses struk.');
    } finally {
      setLoading(false);
    }
  };

  const updateDraft = (tempId: string, patch: Partial<ScannedIngredientDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d)));
  };

  const removeDraft = (tempId: string) => {
    setDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const handleSaveSelected = () => {
    const selected = drafts.filter((d) => d.selected && d.name.trim());
    if (selected.length === 0) return;
    onImportItems(
      selected.map(({ name, category, buyPrice, netContent, unit, shrinkagePercent }) => ({
        name: name.trim(),
        category,
        buyPrice: Math.max(0, buyPrice),
        netContent: Math.max(1, netContent),
        unit,
        shrinkagePercent: category === 'Es Batu & Air' ? shrinkagePercent : 0,
      }))
    );
    setDrafts([]);
    setImagePreview(null);
    setImageBase64('');
    setReceiptText('');
    onClose();
  };

  const selectedCount = drafts.filter((d) => d.selected).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden border border-slate-200 shadow-xl">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 mb-1" />

        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              AI Scan Struk Belanja Kedai
            </h2>
            <p className="text-xs text-slate-500">
              Ekstrak bahan kopi, susu, es batu, bahan dapur, dan kemasan langsung ke Master Bahan.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setMode('image')}
              className={`min-h-[44px] rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition ${
                mode === 'image'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>Foto / Upload Struk</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('text')}
              className={`min-h-[44px] rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition ${
                mode === 'text'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Tempel Teks Belanjaan</span>
            </button>
          </div>

          {mode === 'image' ? (
            <div className="space-y-3">
              <label className="block border-2 border-dashed border-slate-200 hover:border-emerald-400 rounded-2xl p-5 text-center cursor-pointer transition bg-slate-50/50">
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {imagePreview ? (
                  <div className="space-y-3">
                    <img
                      src={imagePreview}
                      alt="Pratinjau struk belanja"
                      className="max-h-56 mx-auto rounded-xl object-contain border border-slate-200"
                    />
                    <p className="text-xs font-medium text-emerald-700">
                      Ketuk untuk mengganti foto struk
                    </p>
                  </div>
                ) : (
                  <div className="py-4 flex flex-col items-center gap-2">
                    <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <Upload className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800">
                      Ambil Foto atau Pilih Gambar Struk
                    </p>
                    <p className="text-xs text-slate-500">
                      Mendukung struk belanja supermarket, supplier kopi, atau toko plastik
                    </p>
                  </div>
                )}
              </label>

              <button
                type="button"
                disabled={loading || !imageBase64}
                onClick={handleAnalyze}
                className="w-full min-h-[46px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Membaca Struk dengan AI...</span>
                  </>
                ) : (
                  <span>Ekstrak Bahan dari Foto Struk</span>
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tempel catatan atau daftar belanjaan kedai
                </label>
                <textarea
                  rows={4}
                  value={receiptText}
                  onChange={(e) => setReceiptText(e.target.value)}
                  placeholder="Contoh:&#10;Greenfields Fresh Milk 1L 23.000&#10;Es Batu Kristal 10kg 10.000&#10;Cup 14oz + Lid 50pcs 35.000&#10;Dada Ayam Fillet 1kg 54.000"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
              <button
                type="button"
                disabled={loading || !receiptText.trim()}
                onClick={handleAnalyze}
                className="w-full min-h-[46px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menganalisis Daftar Belanja...</span>
                  </>
                ) : (
                  <span>Ekstrak Bahan dari Teks</span>
                )}
              </button>
            </div>
          )}

          {error && (
            <div
              className={`p-3.5 rounded-xl border text-xs sm:text-sm space-y-2.5 ${
                isMissingKey
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              <div className="flex items-start gap-2">
                {isMissingKey && <KeyRound className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />}
                <span>{error}</span>
              </div>
              {isMissingKey && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToSettings();
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#5C3A21] text-white text-xs font-semibold hover:bg-[#4A2C1D] transition"
                >
                  Buka Tab Pengaturan
                </button>
              )}
            </div>
          )}

          {drafts.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Hasil Ekstraksi ({drafts.length} item)
                </h3>
                <span className="text-xs text-slate-500">Periksa sebelum simpan</span>
              </div>

              <div className="space-y-2.5">
                {drafts.map((item) => {
                  const effective =
                    item.category === 'Es Batu & Air'
                      ? item.netContent * (1 - (item.shrinkagePercent || 0) / 100)
                      : item.netContent;
                  const unitPrice = effective > 0 ? item.buyPrice / effective : 0;

                  return (
                    <div
                      key={item.tempId}
                      className={`p-3.5 rounded-xl border transition ${
                        item.selected
                          ? 'border-emerald-200 bg-emerald-50/30'
                          : 'border-slate-200 bg-slate-50/50 opacity-70'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => updateDraft(item.tempId, { selected: !item.selected })}
                          className={`mt-1 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition ${
                            item.selected
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}
                          aria-label="Pilih item"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>

                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => updateDraft(item.tempId, { name: e.target.value })}
                            className="sm:col-span-2 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-900"
                          />
                          <select
                            value={item.category}
                            onChange={(e) => {
                              const nextCat = e.target.value as IngredientCategory;
                              updateDraft(item.tempId, {
                                category: nextCat,
                                shrinkagePercent: nextCat === 'Es Batu & Air' ? 10 : 0,
                              });
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                          >
                            {INGREDIENT_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs text-slate-500">Rp</span>
                            <input
                              type="number"
                              min={0}
                              value={item.buyPrice}
                              onChange={(e) =>
                                updateDraft(item.tempId, {
                                  buyPrice: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 sm:col-span-2">
                            <input
                              type="number"
                              min={1}
                              value={item.netContent}
                              onChange={(e) =>
                                updateDraft(item.tempId, {
                                  netContent: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900"
                            />
                            <select
                              value={item.unit}
                              onChange={(e) =>
                                updateDraft(item.tempId, {
                                  unit: e.target.value as IngredientUnit,
                                })
                              }
                              className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700"
                            >
                              {INGREDIENT_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                            {item.category === 'Es Batu & Air' && (
                              <div className="flex items-center gap-1">
                                <span className="text-[11px] text-sky-700 font-medium">Susut</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={80}
                                  value={item.shrinkagePercent}
                                  onChange={(e) =>
                                    updateDraft(item.tempId, {
                                      shrinkagePercent: Math.min(
                                        80,
                                        Math.max(0, Number(e.target.value) || 0)
                                      ),
                                    })
                                  }
                                  className="w-14 rounded-lg border border-sky-200 bg-white px-2 py-1 text-xs font-mono tabular-nums text-sky-800"
                                />
                                <span className="text-[11px] text-sky-700">%</span>
                              </div>
                            )}
                            <span className="ml-auto text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                              {formatUnitPrice(unitPrice)} / {item.unit}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeDraft(item.tempId)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                          aria-label="Hapus baris"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {drafts.length > 0 && (
          <div className="px-5 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-600">{selectedCount} item siap ditambahkan</span>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={handleSaveSelected}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition"
            >
              Simpan ke Master Bahan
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
