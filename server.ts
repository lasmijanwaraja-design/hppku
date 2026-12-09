import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  GenerateContentParameters,
  GenerateContentResponse,
  GoogleGenAI,
  Type,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = 'gemini-3.8-flash';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const RETRY_DELAY_MS = 1500;

const FNB_CATEGORIES = [
  'Kopi & Bubuk Minuman',
  'Susu, Sirup & Pemanis',
  'Es Batu & Air',
  'Bahan Makanan & Bumbu',
  'Kemasan',
] as const;

const MENU_CATEGORIES = [
  'Minuman Kopi',
  'Minuman Non-Kopi',
  'Makanan Berat',
  'Snack/Pastry',
] as const;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di panel Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isBusyOrRateLimitError(error: unknown): boolean {
  const raw = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    raw.includes('503') ||
    raw.includes('429') ||
    raw.includes('unavailable') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('resource_exhausted') ||
    raw.includes('too many requests')
  );
}

async function generateWithFallback(
  ai: GoogleGenAI,
  buildParams: (model: string) => GenerateContentParameters
): Promise<GenerateContentResponse> {
  try {
    return await ai.models.generateContent(buildParams(PRIMARY_MODEL));
  } catch (firstErr) {
    if (!isBusyOrRateLimitError(firstErr)) {
      throw firstErr;
    }

    await sleep(RETRY_DELAY_MS);

    try {
      return await ai.models.generateContent(buildParams(PRIMARY_MODEL));
    } catch (secondErr) {
      if (!isBusyOrRateLimitError(secondErr)) {
        throw secondErr;
      }

      return await ai.models.generateContent(buildParams(FALLBACK_MODEL));
    }
  }
}

function formatAiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();

  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 400, message: raw };
  }
  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      status: 503,
      message: 'Server AI Google sedang sibuk sementara, silakan tekan coba lagi dalam beberapa detik.',
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Batas permintaan AI sementara tercapai. Tunggu beberapa detik lalu tekan coba lagi.',
    };
  }
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      message: 'API key Gemini tidak valid atau belum memiliki izin. Periksa pengaturan di panel Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: 'Terjadi kendala sementara saat menghubungi layanan AI. Silakan tekan coba lagi dalam beberapa detik.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // AI Scan Struk Belanja Kedai (Foto / Gambar atau Teks)
  app.post('/api/ai/scan-receipt', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, receiptText } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        receiptText?: string;
      };

      if (!imageBase64 && (!receiptText || !receiptText.trim())) {
        res.status(400).json({ error: 'Unggah gambar struk atau masukkan teks daftar belanja terlebih dahulu.' });
        return;
      }

      const ai = getAiClient();

      const prompt = `Kamu adalah asisten pembukuan kedai kopi dan usaha kuliner F&B di Indonesia.
Tugasmu mengekstrak daftar bahan baku minuman, makanan, es batu, dan kemasan dari struk belanja atau catatan belanjaan berikut.

Aturan penting:
1. Konversi singkatan struk kasir menjadi nama bahan Indonesia yang rapi (misal: "GRNFLDS UHT 1L" -> "Susu UHT Full Cream", "ES KRISTAL 10KG" -> "Es Batu Kristal", "CUP 14OZ 50P" -> "Cup Plastik 14 oz").
2. Kelompokkan kategori ke salah satu dari 5 pilihan tepat berikut:
   - "Kopi & Bubuk Minuman" (biji kopi, espresso, bubuk cokelat, matcha, teh)
   - "Susu, Sirup & Pemanis" (fresh milk, UHT, krimer, gula aren cair, sirup, susu kental manis)
   - "Es Batu & Air" (es batu kristal/tube, air galon/RO)
   - "Bahan Makanan & Bumbu" (beras, ayam, telur, daging, minyak goreng, tepung, saus, bumbu)
   - "Kemasan" (cup 12/14/16 oz, lid, sedotan, cup sleeve, paper bowl, lunch box, sendok/garpu, kantong plastik)
3. buyPrice adalah harga beli per kemasan dalam Rupiah (angka bulat positif).
4. netContent adalah isi bersih numerik (misal 1000 untuk 1 liter/1 kg, 10000 untuk 10 kg es batu, 50 untuk 50 pcs cup). Konversi kg -> gram x1000, liter -> ml x1000.
5. unit harus tepat salah satu dari: "gram", "ml", "pcs".
6. shrinkagePercent adalah persentase penyusutan (hanya untuk kategori "Es Batu & Air", isi 10 jika es batu, atau 0 untuk air/bahan lain).
7. Abaikan baris pajak, diskon total, kembalian, atau nama kasir.

${receiptText ? `Teks daftar belanjaan:\n${receiptText}` : 'Ekstrak seluruh bahan kedai & kemasan dari foto struk berikut.'}`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (imageBase64) {
        parts.push({
          inlineData: {
            mimeType: mimeType || 'image/jpeg',
            data: imageBase64,
          },
        });
      }
      parts.push({ text: prompt });

      const response = await generateWithFallback(ai, (model) => ({
        model,
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    category: { type: Type.STRING },
                    buyPrice: { type: Type.NUMBER },
                    netContent: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    shrinkagePercent: { type: Type.NUMBER },
                  },
                  required: ['name', 'category', 'buyPrice', 'netContent', 'unit', 'shrinkagePercent'],
                },
              },
            },
            required: ['items'],
          },
        },
      }));

      const parsed = JSON.parse((response.text ?? '{"items":[]}').trim()) as {
        items: Array<{
          name: string;
          category: string;
          buyPrice: number;
          netContent: number;
          unit: string;
          shrinkagePercent?: number;
        }>;
      };

      const allowedCategories = new Set<string>(FNB_CATEGORIES);
      const allowedUnits = new Set(['gram', 'ml', 'pcs']);

      const normalized = (parsed.items || []).map((item) => {
        const cat = allowedCategories.has(item.category) ? item.category : 'Bahan Makanan & Bumbu';
        return {
          name: String(item.name || 'Bahan Tanpa Nama').trim(),
          category: cat,
          buyPrice: Math.max(0, Math.round(Number(item.buyPrice) || 0)),
          netContent: Math.max(1, Number(item.netContent) || 1),
          unit: allowedUnits.has(item.unit) ? item.unit : 'gram',
          shrinkagePercent:
            cat === 'Es Batu & Air'
              ? Math.min(50, Math.max(0, Number(item.shrinkagePercent ?? 10)))
              : 0,
        };
      });

      res.json({ items: normalized });
    } catch (error) {
      const formatted = formatAiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Asisten Resep Kedai
  app.post('/api/ai/suggest-recipe', async (req: Request, res: Response) => {
    try {
      const { productName, portions, existingIngredients } = req.body as {
        productName?: string;
        portions?: number;
        existingIngredients?: Array<{ id: string; name: string; unit: string; category: string }>;
      };

      if (!productName || !productName.trim()) {
        res.status(400).json({ error: 'Masukkan nama menu terlebih dahulu.' });
        return;
      }

      const ai = getAiClient();
      const targetPortions = Math.max(1, Math.round(Number(portions) || 1));

      const masterListText =
        existingIngredients && existingIngredients.length > 0
          ? existingIngredients
              .map((ing) => `- ID="${ing.id}" | Nama="${ing.name}" | Satuan="${ing.unit}" | Kategori="${ing.category}"`)
              .join('\n')
          : '(Belum ada bahan di master)';

      const prompt = `Kamu adalah konsultan F&B dan barista/chef untuk kedai kopi dan makanan UMKM di Indonesia.

Pengguna ingin menyusun resep, takaran es batu (jika minuman dingin), kemasan takeaway, dan HPP untuk menu:
Nama Menu: "${productName.trim()}"
Target Porsi per Batch: ${targetPortions}

Daftar Master Bahan, Es & Kemasan yang SUDAH ADA:
${masterListText}

Tugasmu:
1. Tentukan kategori menu TEPAT salah satu dari: "Minuman Kopi", "Minuman Non-Kopi", "Makanan Berat", "Snack/Pastry".
2. Susun daftar bahan baku (termasuk Es Batu jika menu minuman dingin) DAN item Kemasan Takeaway (misal Cup + Lid + Sedotan atau Paper Bowl + Tutup + Sendok) untuk TOTAL ${targetPortions} porsi.
3. Jika bahan sudah ada di daftar Master di atas (atau sangat mirip), WAJIB isi matchedIngredientId dengan ID Master tersebut dan samakan satuannya.
4. Jika belum ada di Master, kosongkan matchedIngredientId (""), lalu beri estimasi harga beli pasar Indonesia (estimatedBuyPrice dalam Rupiah per kemasan beli, estimatedNetContent, unit: "gram" | "ml" | "pcs"), dan pilih category TEPAT salah satu dari: "Kopi & Bubuk Minuman", "Susu, Sirup & Pemanis", "Es Batu & Air", "Bahan Makanan & Bumbu", "Kemasan".
5. Jika kategori "Es Batu & Air" dan berupa es batu, isi shrinkagePercent: 10 (default penyusutan mencair 10%); untuk lainnya isi 0.
6. usageAmount adalah total takaran yang dipakai untuk ${targetPortions} porsi.
7. Berikan overheadPerPortion (estimasi biaya listrik, gas, air, tenaga kerja per 1 porsi dalam Rp, biasanya 1000-2500).
8. Berikan suggestedOfflinePrice (harga jual offline yang wajar di kedai kopi/makanan Indonesia dengan Food Cost sehat sekitar 25%-33%).`;

      const response = await generateWithFallback(ai, (model) => ({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: { type: Type.STRING },
              portions: { type: Type.INTEGER },
              overheadPerPortion: { type: Type.NUMBER },
              suggestedOfflinePrice: { type: Type.NUMBER },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    matchedIngredientId: { type: Type.STRING },
                    ingredientName: { type: Type.STRING },
                    category: { type: Type.STRING },
                    estimatedBuyPrice: { type: Type.NUMBER },
                    estimatedNetContent: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    shrinkagePercent: { type: Type.NUMBER },
                    usageAmount: { type: Type.NUMBER },
                  },
                  required: [
                    'matchedIngredientId',
                    'ingredientName',
                    'category',
                    'estimatedBuyPrice',
                    'estimatedNetContent',
                    'unit',
                    'shrinkagePercent',
                    'usageAmount',
                  ],
                },
              },
            },
            required: ['category', 'portions', 'overheadPerPortion', 'suggestedOfflinePrice', 'items'],
          },
        },
      }));

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        category?: string;
        portions?: number;
        overheadPerPortion?: number;
        suggestedOfflinePrice?: number;
        items?: Array<{
          matchedIngredientId?: string;
          ingredientName: string;
          category: string;
          estimatedBuyPrice: number;
          estimatedNetContent: number;
          unit: string;
          shrinkagePercent?: number;
          usageAmount: number;
        }>;
      };

      const allowedIngCategories = new Set<string>(FNB_CATEGORIES);
      const allowedMenuCategories = new Set<string>(MENU_CATEGORIES);
      const allowedUnits = new Set(['gram', 'ml', 'pcs']);
      const validIds = new Set((existingIngredients || []).map((i) => i.id));

      res.json({
        category: parsed.category && allowedMenuCategories.has(parsed.category) ? parsed.category : 'Minuman Kopi',
        portions: targetPortions,
        overheadPerPortion: Math.max(0, Math.round(Number(parsed.overheadPerPortion) || 1200)),
        suggestedOfflinePrice: Math.max(1000, Math.round(Number(parsed.suggestedOfflinePrice) || 18000)),
        items: (parsed.items || []).map((item) => {
          const cat = allowedIngCategories.has(item.category)
            ? item.category
            : 'Bahan Makanan & Bumbu';
          return {
            matchedIngredientId:
              item.matchedIngredientId && validIds.has(item.matchedIngredientId)
                ? item.matchedIngredientId
                : '',
            ingredientName: String(item.ingredientName || 'Bahan').trim(),
            category: cat,
            estimatedBuyPrice: Math.max(100, Math.round(Number(item.estimatedBuyPrice) || 10000)),
            estimatedNetContent: Math.max(1, Number(item.estimatedNetContent) || 100),
            unit: allowedUnits.has(item.unit) ? item.unit : 'gram',
            shrinkagePercent:
              cat === 'Es Batu & Air'
                ? Math.min(50, Math.max(0, Number(item.shrinkagePercent ?? 10)))
                : 0,
            usageAmount: Math.max(0.1, Number(item.usageAmount) || 1),
          };
        }),
      });
    } catch (error) {
      const formatted = formatAiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
