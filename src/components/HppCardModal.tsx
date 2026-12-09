import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import html2canvas from 'html2canvas';
import {
  CheckCircle2,
  Download,
  Loader2,
  MessageCircle,
  Printer,
  X,
} from 'lucide-react';
import { Ingredient, Product } from '../types';
import {
  calculateProductMetrics,
  formatNumberId,
  formatRupiah,
} from '../utils/calculations';

interface HppCardModalProps {
  isOpen: boolean;
  product: Product | null;
  ingredientsMap: Map<string, Ingredient>;
  onClose: () => void;
}

function getPlatformShortName(
  preset: Product['platformPreset'],
  commissionPercent: number,
  fixedFee: number
): string {
  if (preset === 'grabfood') return `GrabFood (${commissionPercent}%)`;
  if (preset === 'gofood') {
    return `GoFood (${commissionPercent}%${fixedFee > 0 ? ` + ${formatRupiah(fixedFee)}` : ''})`;
  }
  if (preset === 'shopeefood') return `ShopeeFood (${commissionPercent}%)`;
  return `Aplikasi Online (${commissionPercent}%)`;
}

function buildSafeFileName(name: string): string {
  const cleaned = (name || 'Menu-Kedai')
    .trim()
    .replace(/[^a-zA-Z0-9\s-_]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `Kartu-HPP-${cleaned || 'Menu-Kedai'}.png`;
}

function formatCreatedDate(date: Date): string {
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatAmountDisplay(amount: number, unit: string): string {
  const formatted = Number.isInteger(amount)
    ? formatNumberId(amount, 0)
    : formatNumberId(amount, 1);
  return `${formatted} ${unit}`;
}

export const HppCardModal: React.FC<HppCardModalProps> = ({
  isOpen,
  product,
  ingredientsMap,
  onClose,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [busyAction, setBusyAction] = useState<'png' | 'whatsapp' | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const metrics = useMemo(() => {
    if (!product) return null;
    return calculateProductMetrics(product, ingredientsMap);
  }, [product, ingredientsMap]);

  if (!isOpen || !product || !metrics) return null;

  const menuTitle = product.name.trim() || 'Menu Tanpa Nama';
  const createdDateStr = formatCreatedDate(new Date());
  const platformLabel = getPlatformShortName(
    product.platformPreset,
    product.platformCommissionPercent,
    product.platformFixedFee
  );
  const portions = Math.max(1, product.portions || 1);

  const rawItems = metrics.itemDetails.filter((d) => d.category !== 'Kemasan');
  const pkgItems = [
    ...metrics.packagingDetails,
    ...metrics.itemDetails.filter((d) => d.category === 'Kemasan'),
  ];

  const fileName = buildSafeFileName(menuTitle);

  const captureCardBlob = async (): Promise<Blob> => {
    if (!cardRef.current) {
      throw new Error('Elemen Kartu HPP belum siap.');
    }

    const canvas = await html2canvas(cardRef.current, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });

    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Gagal membuat file gambar PNG.'));
          }
        },
        'image/png',
        1
      );
    });
  };

  const triggerBlobDownload = (blob: Blob, downloadName: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = downloadName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const openWhatsAppTextLink = (text: string) => {
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const buildWhatsAppSummaryText = (): string => {
    return [
      `*KARTU RINCIAN HPP & HARGA JUAL*`,
      `Menu: *${menuTitle}* (${product.category})`,
      `Porsi/Batch: ${portions} porsi`,
      ``,
      `• Bahan & Es/porsi: ${formatRupiah(metrics.ingredientsOnlyPerPortion)}`,
      `• Kemasan/porsi: ${formatRupiah(metrics.packagingPerPortion)}`,
      `• Overhead/porsi: ${formatRupiah(metrics.overheadPerPortion)}`,
      ``,
      `*HPP Dine-in:* ${formatRupiah(metrics.hppDineIn)}`,
      `*HPP Takeaway:* ${formatRupiah(metrics.hppTakeaway)}`,
      `*Harga Jual Offline:* ${formatRupiah(product.sellingPrice)} (Food Cost ${formatNumberId(metrics.foodCostDineInPercent, 1)}%)`,
      `*Profit Bersih Offline:* ${formatRupiah(metrics.profitOffline)} (${formatNumberId(metrics.marginOfflinePercent, 1)}%)`,
      `*Rekomendasi ${platformLabel}:* ${formatRupiah(metrics.recommendedOnlinePrice)}`,
    ].join('\n');
  };

  const handleDownloadPng = async () => {
    setBusyAction('png');
    setFeedback(null);
    try {
      const blob = await captureCardBlob();
      triggerBlobDownload(blob, fileName);
      setFeedback({
        type: 'success',
        message: `Gambar ${fileName} berhasil disimpan.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'Gagal mengunduh gambar Kartu HPP. Silakan coba lagi.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareWhatsApp = async () => {
    setBusyAction('whatsapp');
    setFeedback(null);
    const summaryText = buildWhatsAppSummaryText();

    try {
      const blob = await captureCardBlob();
      const imageFile = new File([blob], fileName, { type: 'image/png' });

      const navWithShare = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };

      if (
        typeof navWithShare.share === 'function' &&
        typeof navWithShare.canShare === 'function' &&
        navWithShare.canShare({ files: [imageFile] })
      ) {
        try {
          await navWithShare.share({
            files: [imageFile],
            title: `Kartu HPP - ${menuTitle}`,
            text: summaryText,
          });
          setFeedback({
            type: 'success',
            message: 'Kartu HPP siap dikirim lewat menu berbagi perangkat.',
          });
          return;
        } catch (shareErr) {
          if (shareErr instanceof Error && shareErr.name === 'AbortError') {
            return;
          }
          // Fall through to desktop PNG download + WhatsApp text link
        }
      }

      triggerBlobDownload(blob, fileName);
      openWhatsAppTextLink(summaryText);
      setFeedback({
        type: 'success',
        message:
          'Gambar PNG diunduh & WhatsApp dibuka dengan ringkasan HPP. Lampirkan gambar tersebut di chat WhatsApp.',
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'Gagal menyiapkan Kartu HPP untuk WhatsApp. Silakan coba lagi.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrintPdf = () => {
    setFeedback(null);
    document.body.classList.add('printing-hpp-card');
    const cleanup = () => {
      document.body.classList.remove('printing-hpp-card');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1500);
    }, 50);
  };

  const modalContent = (
    <div
      id="hpp-print-portal"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="hpp-print-dialog bg-slate-100 w-full sm:max-w-lg max-h-[94vh] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden border border-slate-200 shadow-2xl">
        {/* Top Modal Header (hidden on print) */}
        <div className="hpp-no-print px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 truncate">
              Preview Kartu Rincian HPP
            </h2>
            <p className="text-xs text-slate-500 truncate">
              Simpan sebagai PNG, PDF, atau kirim langsung ke WhatsApp
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Preview Kartu HPP"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Preview Area */}
        <div className="hpp-print-scroll flex-1 overflow-y-auto overflow-x-auto p-4 sm:p-6 flex justify-center items-start">
          {/* FIXED 400px RECEIPT / CARD TARGET FOR HTML2CANVAS & PRINT (strict hex colors only for html2canvas compatibility) */}
          <div
            id="hpp-receipt-card"
            ref={cardRef}
            style={{
              width: '400px',
              minWidth: '400px',
              backgroundColor: '#FFFFFF',
              color: '#0F172A',
              border: '1px solid #E2E8F0',
              borderRadius: '16px',
              overflow: 'hidden',
              boxShadow: '0 10px 25px rgba(15, 23, 42, 0.08)',
              fontFamily: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
            }}
          >
            {/* Card Header - Espresso Brown */}
            <div
              style={{
                backgroundColor: '#3B2314',
                color: '#FFFFFF',
                padding: '18px 20px',
                borderBottom: '3px solid #059669',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    color: '#6EE7B7',
                    textTransform: 'uppercase',
                  }}
                >
                  KARTU RINCIAN HPP &amp; HARGA JUAL
                </span>
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 600,
                    color: '#FDE68A',
                    fontFamily: '"JetBrains Mono", monospace',
                  }}
                >
                  {createdDateStr}
                </span>
              </div>

              <h3
                style={{
                  fontSize: '18px',
                  fontWeight: 800,
                  lineHeight: 1.25,
                  color: '#FFFFFF',
                  marginTop: '6px',
                  wordBreak: 'break-word',
                }}
              >
                {menuTitle}
              </h3>

              <div
                className="flex flex-wrap items-center gap-2"
                style={{ marginTop: '8px', fontSize: '11px', color: '#FDE68A' }}
              >
                <span
                  style={{
                    backgroundColor: '#5C3A21',
                    color: '#FEF3C7',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    fontWeight: 600,
                  }}
                >
                  {product.category}
                </span>
                <span>·</span>
                <span
                  style={{
                    fontFamily: '"JetBrains Mono", monospace',
                    fontWeight: 600,
                    color: '#FFFFFF',
                  }}
                >
                  Batch: {portions} porsi
                </span>
              </div>
            </div>

            {/* Body */}
            <div style={{ padding: '16px 20px', backgroundColor: '#FFFFFF' }}>
              {/* 1. Tabel Rincian Bahan Baku & Es Batu */}
              <div>
                <div
                  className="flex items-center justify-between"
                  style={{
                    marginBottom: '8px',
                    paddingBottom: '4px',
                    borderBottom: '1px dashed #CBD5E1',
                  }}
                >
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      color: '#3B2314',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    Rincian Bahan Baku &amp; Es Batu
                  </span>
                  <span style={{ fontSize: '10px', color: '#64748B' }}>
                    {portions > 1 ? `Per Batch (${portions} porsi)` : 'Per Porsi'}
                  </span>
                </div>

                {rawItems.length === 0 ? (
                  <p style={{ fontSize: '11px', color: '#64748B', padding: '6px 0' }}>
                    Belum ada bahan baku tercatat.
                  </p>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr style={{ color: '#64748B', borderBottom: '1px solid #F1F5F9' }}>
                        <th style={{ textAlign: 'left', padding: '4px 0', fontWeight: 600 }}>
                          Bahan
                        </th>
                        <th style={{ textAlign: 'right', padding: '4px 6px', fontWeight: 600 }}>
                          Takaran
                        </th>
                        <th style={{ textAlign: 'right', padding: '4px 0', fontWeight: 600 }}>
                          Biaya
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rawItems.map((item, idx) => (
                        <tr
                          key={`${item.ingredientId}-${idx}`}
                          style={{ borderBottom: '1px solid #F8FAFC' }}
                        >
                          <td
                            style={{
                              padding: '5px 4px 5px 0',
                              color: '#0F172A',
                              fontWeight: 500,
                            }}
                          >
                            {item.ingredientName}
                          </td>
                          <td
                            style={{
                              padding: '5px 6px',
                              textAlign: 'right',
                              color: '#475569',
                              fontFamily: '"JetBrains Mono", monospace',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {formatAmountDisplay(item.amount, item.unit)}
                          </td>
                          <td
                            style={{
                              padding: '5px 0',
                              textAlign: 'right',
                              color: '#0F172A',
                              fontWeight: 600,
                              fontFamily: '"JetBrains Mono", monospace',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {formatRupiah(
                              portions > 1 ? item.subtotalBatch : item.subtotalPerPortion
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                <div
                  className="flex items-center justify-between"
                  style={{
                    marginTop: '6px',
                    paddingTop: '6px',
                    borderTop: '1px dashed #CBD5E1',
                    fontSize: '11px',
                  }}
                >
                  <span style={{ fontWeight: 700, color: '#334155' }}>
                    Total Biaya Bahan / Porsi
                  </span>
                  <span
                    style={{
                      fontWeight: 800,
                      color: '#0F172A',
                      fontFamily: '"JetBrains Mono", monospace',
                    }}
                  >
                    {formatRupiah(metrics.ingredientsOnlyPerPortion)}
                  </span>
                </div>
              </div>

              {/* 2. Rincian Kemasan & Overhead */}
              <div
                style={{
                  marginTop: '14px',
                  padding: '10px 12px',
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '10px',
                }}
              >
                <div
                  className="flex items-center justify-between"
                  style={{ marginBottom: '6px' }}
                >
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      color: '#3B2314',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    Kemasan &amp; Overhead / Porsi
                  </span>
                </div>

                {pkgItems.length === 0 ? (
                  <div
                    className="flex items-center justify-between"
                    style={{ fontSize: '11px', color: '#64748B', padding: '2px 0' }}
                  >
                    <span>Kemasan Takeaway</span>
                    <span style={{ fontFamily: '"JetBrains Mono", monospace' }}>Rp0</span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {pkgItems.map((pkg, idx) => (
                      <div
                        key={`pkg-${pkg.ingredientId}-${idx}`}
                        className="flex items-center justify-between"
                        style={{ fontSize: '11px', padding: '2px 0', color: '#334155' }}
                      >
                        <span>
                          {pkg.ingredientName} (
                          {formatAmountDisplay(pkg.amount / portions, pkg.unit)})
                        </span>
                        <span
                          style={{
                            fontFamily: '"JetBrains Mono", monospace',
                            fontWeight: 600,
                            color: '#0F172A',
                          }}
                        >
                          {formatRupiah(pkg.subtotalPerPortion)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  className="flex items-center justify-between"
                  style={{
                    fontSize: '11px',
                    paddingTop: '4px',
                    marginTop: '4px',
                    borderTop: '1px solid #E2E8F0',
                    color: '#334155',
                  }}
                >
                  <span style={{ fontWeight: 600 }}>Total Biaya Kemasan / Porsi</span>
                  <span
                    style={{
                      fontFamily: '"JetBrains Mono", monospace',
                      fontWeight: 700,
                      color: '#0F172A',
                    }}
                  >
                    {formatRupiah(metrics.packagingPerPortion)}
                  </span>
                </div>

                <div
                  className="flex items-center justify-between"
                  style={{
                    fontSize: '11px',
                    paddingTop: '4px',
                    color: '#334155',
                  }}
                >
                  <span style={{ fontWeight: 600 }}>
                    Biaya Operasional / Overhead
                    {product.overheadType === 'percent' ? ` (${product.overheadValue}%)` : ''}
                  </span>
                  <span
                    style={{
                      fontFamily: '"JetBrains Mono", monospace',
                      fontWeight: 700,
                      color: '#0F172A',
                    }}
                  >
                    {formatRupiah(metrics.overheadPerPortion)}
                  </span>
                </div>
              </div>

              {/* 3. Kotak Ringkasan Modal (2 Kolom) */}
              <div
                className="grid grid-cols-2 gap-2.5"
                style={{ marginTop: '14px' }}
              >
                <div
                  style={{
                    backgroundColor: '#FDF8F4',
                    border: '1px solid #E7D8CB',
                    borderRadius: '10px',
                    padding: '10px 12px',
                  }}
                >
                  <span
                    style={{
                      display: 'block',
                      fontSize: '10px',
                      fontWeight: 700,
                      color: '#5C3A21',
                    }}
                  >
                    HPP Dine-in
                  </span>
                  <span
                    style={{
                      display: 'block',
                      fontSize: '16px',
                      fontWeight: 800,
                      color: '#3B2314',
                      fontFamily: '"JetBrains Mono", monospace',
                      marginTop: '2px',
                    }}
                  >
                    {formatRupiah(metrics.hppDineIn)}
                  </span>
                </div>

                <div
                  style={{
                    backgroundColor: '#ECFDF5',
                    border: '1px solid #A7F3D0',
                    borderRadius: '10px',
                    padding: '10px 12px',
                  }}
                >
                  <span
                    style={{
                      display: 'block',
                      fontSize: '10px',
                      fontWeight: 700,
                      color: '#065F46',
                    }}
                  >
                    HPP Takeaway / Online
                  </span>
                  <span
                    style={{
                      display: 'block',
                      fontSize: '16px',
                      fontWeight: 800,
                      color: '#059669',
                      fontFamily: '"JetBrains Mono", monospace',
                      marginTop: '2px',
                    }}
                  >
                    {formatRupiah(metrics.hppTakeaway)}
                  </span>
                </div>
              </div>

              {/* 4. Kotak Harga Jual & Margin */}
              <div
                style={{
                  marginTop: '12px',
                  border: '1.5px solid #059669',
                  borderRadius: '12px',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    backgroundColor: '#065F46',
                    color: '#FFFFFF',
                    padding: '8px 12px',
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                  }}
                >
                  Harga Jual &amp; Proyeksi Keuntungan
                </div>

                <div style={{ padding: '10px 12px', backgroundColor: '#FFFFFF' }}>
                  <div className="grid grid-cols-3 gap-2" style={{ paddingBottom: '8px' }}>
                    <div>
                      <span style={{ display: 'block', fontSize: '10px', color: '#64748B' }}>
                        Harga Offline
                      </span>
                      <span
                        style={{
                          display: 'block',
                          fontSize: '13px',
                          fontWeight: 800,
                          color: '#0F172A',
                          fontFamily: '"JetBrains Mono", monospace',
                          marginTop: '2px',
                        }}
                      >
                        {formatRupiah(product.sellingPrice)}
                      </span>
                    </div>

                    <div>
                      <span style={{ display: 'block', fontSize: '10px', color: '#64748B' }}>
                        Food Cost
                      </span>
                      <span
                        style={{
                          display: 'block',
                          fontSize: '13px',
                          fontWeight: 800,
                          color: metrics.isHighFoodCost ? '#BE123C' : '#0F172A',
                          fontFamily: '"JetBrains Mono", monospace',
                          marginTop: '2px',
                        }}
                      >
                        {formatNumberId(metrics.foodCostDineInPercent, 1)}%
                      </span>
                    </div>

                    <div>
                      <span style={{ display: 'block', fontSize: '10px', color: '#64748B' }}>
                        Profit Bersih
                      </span>
                      <span
                        style={{
                          display: 'block',
                          fontSize: '13px',
                          fontWeight: 800,
                          color: metrics.isLoss ? '#BE123C' : '#059669',
                          fontFamily: '"JetBrains Mono", monospace',
                          marginTop: '2px',
                        }}
                      >
                        {formatRupiah(metrics.profitOffline)}
                      </span>
                      <span
                        style={{
                          display: 'block',
                          fontSize: '10px',
                          fontWeight: 700,
                          color: metrics.isLoss ? '#BE123C' : '#065F46',
                          fontFamily: '"JetBrains Mono", monospace',
                        }}
                      >
                        ({formatNumberId(metrics.marginOfflinePercent, 1)}%)
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      paddingTop: '8px',
                      borderTop: '1px dashed #CBD5E1',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div>
                      <span
                        style={{
                          display: 'block',
                          fontSize: '11px',
                          fontWeight: 700,
                          color: '#065F46',
                        }}
                      >
                        Rekomendasi Harga {platformLabel}
                      </span>
                      <span style={{ display: 'block', fontSize: '10px', color: '#475569' }}>
                        Agar profit bersih tetap utuh ({formatRupiah(metrics.profitOffline)})
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: '16px',
                        fontWeight: 800,
                        color: '#059669',
                        fontFamily: '"JetBrains Mono", monospace',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatRupiah(metrics.recommendedOnlinePrice)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div
                className="flex items-center justify-between"
                style={{
                  marginTop: '12px',
                  paddingTop: '8px',
                  borderTop: '1px solid #F1F5F9',
                  fontSize: '10px',
                  color: '#64748B',
                }}
              >
                <span>Kalkulator HPP Kedai Kopi &amp; Makanan</span>
                <span style={{ fontFamily: '"JetBrains Mono", monospace' }}>
                  {createdDateStr}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons Footer (hidden on print) */}
        <div className="hpp-no-print px-5 py-4 bg-white border-t border-slate-200 space-y-3 shrink-0">
          {feedback && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback.message}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleDownloadPng}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#5C3A21] text-white text-xs sm:text-sm font-semibold hover:bg-[#4A2C1D] disabled:opacity-60 transition inline-flex items-center justify-center gap-2"
            >
              {busyAction === 'png' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Simpan Gambar (PNG)</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleShareWhatsApp}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition inline-flex items-center justify-center gap-2"
            >
              {busyAction === 'whatsapp' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <MessageCircle className="w-4 h-4" />
              )}
              <span>Bagikan ke WhatsApp</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handlePrintPdf}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 transition inline-flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4 text-slate-600" />
              <span>Simpan PDF / Cetak</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
