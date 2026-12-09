import {
  GenerateContentParameters,
  GenerateContentResponse,
  GoogleGenAI,
  Type,
} from '@google/genai';
import {
  INGREDIENT_CATEGORIES,
  IngredientCategory,
  IngredientUnit,
  MENU_CATEGORIES,
  MenuCategory,
} from '../types';

const PRIMARY_MODEL = 'gemini-3.8-flash';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const RETRY_DELAY_MS = 1500;

export const USER_GEMINI_KEY_STORAGE = 'user_gemini_api_key';

declare const process: {
  env: {
    GEMINI_API_KEY?: string;
  };
};

export class MissingApiKeyError extends Error {
  constructor(
    message = 'API Key belum diatur. Silakan masukkan Gemini API Key gratis kamu di tab Pengaturan.'
  ) {
    super(message);
    this.name = 'MissingApiKeyError';
  }
}

class ServerResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServerResponseError';
  }
}

export function getSavedUserApiKey(): string {
  try {
    return (localStorage.getItem(USER_GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function getBuildTimeApiKey(): string {
  let buildEnvKey = '';
  try {
    buildEnvKey = (process.env.GEMINI_API_KEY || '').trim();
  } catch {
    buildEnvKey = '';
  }

  if (buildEnvKey && buildEnvKey !== 'MY_GEMINI_API_KEY') {
    return buildEnvKey;
  }

  const viteEnvKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? ((import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || '').trim()
      : '';
  if (viteEnvKey && viteEnvKey !== 'MY_GEMINI_API_KEY') {
    return viteEnvKey;
  }

  return '';
}

export function getApiKeyStatus(): {
  hasUserKey: boolean;
  hasBuildKey: boolean;
  hasAnyKey: boolean;
  source: 'user' | 'build' | 'none';
} {
  const hasUserKey = Boolean(getSavedUserApiKey());
  const hasBuildKey = Boolean(getBuildTimeApiKey());
  const source: 'user' | 'build' | 'none' = hasUserKey
    ? 'user'
    : hasBuildKey
      ? 'build'
      : 'none';

  return {
    hasUserKey,
    hasBuildKey,
    hasAnyKey: hasUserKey || hasBuildKey,
    source,
  };
}

export function saveUserApiKey(key: string): void {
  try {
    const clean = key.trim();
    if (clean) {
      localStorage.setItem(USER_GEMINI_KEY_STORAGE, clean);
    } else {
      localStorage.removeItem(USER_GEMINI_KEY_STORAGE);
    }
  } catch {
    // Ignore storage error
  }
}

export function clearUserApiKey(): void {
  try {
    localStorage.removeItem(USER_GEMINI_KEY_STORAGE);
  } catch {
    // Ignore storage error
  }
}

/**
 * Prioritas API Key:
 * 1) localStorage.getItem('user_gemini_api_key')
 * 2) Kunci bawaan build (process.env.GEMINI_API_KEY / import.meta.env.VITE_GEMINI_API_KEY)
 */
export function resolveClientApiKey(): string {
  const userKey = getSavedUserApiKey();
  if (userKey) return userKey;

  return getBuildTimeApiKey();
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

async function generateContentWithRetryAndFallback(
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

function formatGeminiClientError(error: unknown): Error {
  if (error instanceof MissingApiKeyError) return error;
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();

  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return new Error(
      'Server AI Google sedang sibuk sementara, silakan tekan coba lagi dalam beberapa detik.'
    );
  }
  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('too many requests') ||
    lower.includes('quota')
  ) {
    return new Error(
      'Batas permintaan AI sementara tercapai. Tunggu beberapa detik lalu tekan coba lagi.'
    );
  }
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid argument') ||
    lower.includes('400')
  ) {
    return new Error('API Key Gemini tidak valid. Periksa kembali key kamu di tab Pengaturan.');
  }
  if (lower.includes('403') || lower.includes('permission_denied')) {
    return new Error(
      'Akses API Key ditolak. Pastikan Gemini API Key kamu aktif dan memiliki izin akses.'
    );
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return new Error(
      'Layanan model AI sedang tidak tersedia. Silakan coba lagi beberapa saat lagi.'
    );
  }
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('err_internet')) {
    return new Error(
      'Koneksi internet terganggu. Pastikan perangkat terhubung ke internet lalu coba lagi.'
    );
  }

  return new Error(
    'Terjadi kendala sementara saat menghubungi layanan AI. Silakan tekan coba lagi dalam beberapa detik.'
  );
}

export async function testGeminiConnection(candidateKey?: string): Promise<string> {
  const apiKey = (candidateKey ?? '').trim() || resolveClientApiKey();

  if (!apiKey) {
    throw new MissingApiKeyError(
      'API Key belum diisi. Tempel Gemini API Key kamu terlebih dahulu untuk mengetes koneksi.'
    );
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await generateContentWithRetryAndFallback(ai, (model) => ({
      model,
      contents: 'Balas dengan satu kata saja: OK',
    }));
    const text = (response.text || '').trim();
    if (!text) {
      throw new Error('Model tidak mengembalikan respons.');
    }
    return text;
  } catch (err) {
    throw formatGeminiClientError(err);
  }
}

export interface ScannedItemResult {
  name: string;
  category: IngredientCategory;
  buyPrice: number;
  netContent: number;
  unit: IngredientUnit;
  shrinkagePercent: number;
}

export async function scanReceiptWithAi(params: {
  imageBase64?: string;
  mimeType?: string;
  receiptText?: string;
}): Promise<ScannedItemResult[]> {
  const { imageBase64, mimeType, receiptText } = params;
  const clientKey = resolveClientApiKey();

  // Jika tidak ada client key (user/VITE_), coba endpoint backend jika app berjalan di full-stack server
  if (!clientKey) {
    try {
      const response = await fetch('/api/ai/scan-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64, mimeType, receiptText }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        // Static hosting (GitHub Pages) mengembalikan HTML 404
        throw new MissingApiKeyError();
      }

      const data = (await response.json()) as {
        items?: ScannedItemResult[];
        error?: string;
      };

      if (!response.ok) {
        if (response.status === 400 && (data.error || '').includes('GEMINI_API_KEY')) {
          throw new MissingApiKeyError();
        }
        throw new ServerResponseError(
          data.error || 'Terjadi kendala sementara saat membaca struk belanja. Silakan coba lagi.'
        );
      }

      return data.items || [];
    } catch (err) {
      if (err instanceof MissingApiKeyError || err instanceof ServerResponseError) {
        throw err;
      }
      // Network/404 fallback on static hosting -> prompt user to enter key in Settings
      throw new MissingApiKeyError();
    }
  }

  // Panggil Gemini langsung dari browser menggunakan clientKey (mendukung GitHub Pages / static hosting)
  try {
    const ai = new GoogleGenAI({ apiKey: clientKey });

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

    const response = await generateContentWithRetryAndFallback(ai, (model) => ({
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
      items?: Array<{
        name: string;
        category: string;
        buyPrice: number;
        netContent: number;
        unit: string;
        shrinkagePercent?: number;
      }>;
    };

    const allowedCategories = new Set<string>(INGREDIENT_CATEGORIES);
    const allowedUnits = new Set(['gram', 'ml', 'pcs']);

    return (parsed.items || []).map((item) => {
      const cat = (
        allowedCategories.has(item.category) ? item.category : 'Bahan Makanan & Bumbu'
      ) as IngredientCategory;
      return {
        name: String(item.name || 'Bahan Tanpa Nama').trim(),
        category: cat,
        buyPrice: Math.max(0, Math.round(Number(item.buyPrice) || 0)),
        netContent: Math.max(1, Number(item.netContent) || 1),
        unit: (allowedUnits.has(item.unit) ? item.unit : 'gram') as IngredientUnit,
        shrinkagePercent:
          cat === 'Es Batu & Air'
            ? Math.min(50, Math.max(0, Number(item.shrinkagePercent ?? 10)))
            : 0,
      };
    });
  } catch (err) {
    throw formatGeminiClientError(err);
  }
}

export interface SuggestedRecipeResult {
  category: MenuCategory;
  portions: number;
  overheadPerPortion: number;
  suggestedOfflinePrice: number;
  items: Array<{
    matchedIngredientId: string;
    ingredientName: string;
    category: IngredientCategory;
    estimatedBuyPrice: number;
    estimatedNetContent: number;
    unit: IngredientUnit;
    shrinkagePercent: number;
    usageAmount: number;
  }>;
}

export async function suggestRecipeWithAi(params: {
  productName: string;
  portions: number;
  existingIngredients: Array<{ id: string; name: string; unit: string; category: string }>;
}): Promise<SuggestedRecipeResult> {
  const { productName, portions, existingIngredients } = params;
  const targetPortions = Math.max(1, Math.round(Number(portions) || 1));
  const clientKey = resolveClientApiKey();

  // Jika tidak ada client key (user/VITE_), coba endpoint backend jika tersedia
  if (!clientKey) {
    try {
      const response = await fetch('/api/ai/suggest-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName,
          portions: targetPortions,
          existingIngredients,
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new MissingApiKeyError();
      }

      const data = (await response.json()) as Partial<SuggestedRecipeResult> & { error?: string };

      if (!response.ok) {
        if (response.status === 400 && (data.error || '').includes('GEMINI_API_KEY')) {
          throw new MissingApiKeyError();
        }
        throw new ServerResponseError(
          data.error || 'Terjadi kendala sementara saat menyusun resep. Silakan coba lagi.'
        );
      }

      return {
        category: data.category || 'Minuman Kopi',
        portions: data.portions || targetPortions,
        overheadPerPortion: data.overheadPerPortion ?? 1200,
        suggestedOfflinePrice: data.suggestedOfflinePrice ?? 18000,
        items: data.items || [],
      };
    } catch (err) {
      if (err instanceof MissingApiKeyError || err instanceof ServerResponseError) {
        throw err;
      }
      throw new MissingApiKeyError();
    }
  }

  // Panggil Gemini langsung dari browser menggunakan clientKey (mendukung GitHub Pages / static hosting)
  try {
    const ai = new GoogleGenAI({ apiKey: clientKey });

    const masterListText =
      existingIngredients.length > 0
        ? existingIngredients
            .map(
              (ing) =>
                `- ID="${ing.id}" | Nama="${ing.name}" | Satuan="${ing.unit}" | Kategori="${ing.category}"`
            )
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

    const response = await generateContentWithRetryAndFallback(ai, (model) => ({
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

    const allowedIngCategories = new Set<string>(INGREDIENT_CATEGORIES);
    const allowedMenuCategories = new Set<string>(MENU_CATEGORIES);
    const allowedUnits = new Set(['gram', 'ml', 'pcs']);
    const validIds = new Set(existingIngredients.map((i) => i.id));

    return {
      category: (
        parsed.category && allowedMenuCategories.has(parsed.category)
          ? parsed.category
          : 'Minuman Kopi'
      ) as MenuCategory,
      portions: targetPortions,
      overheadPerPortion: Math.max(0, Math.round(Number(parsed.overheadPerPortion) || 1200)),
      suggestedOfflinePrice: Math.max(
        1000,
        Math.round(Number(parsed.suggestedOfflinePrice) || 18000)
      ),
      items: (parsed.items || []).map((item) => {
        const cat = (
          allowedIngCategories.has(item.category) ? item.category : 'Bahan Makanan & Bumbu'
        ) as IngredientCategory;
        return {
          matchedIngredientId:
            item.matchedIngredientId && validIds.has(item.matchedIngredientId)
              ? item.matchedIngredientId
              : '',
          ingredientName: String(item.ingredientName || 'Bahan').trim(),
          category: cat,
          estimatedBuyPrice: Math.max(100, Math.round(Number(item.estimatedBuyPrice) || 10000)),
          estimatedNetContent: Math.max(1, Number(item.estimatedNetContent) || 100),
          unit: (allowedUnits.has(item.unit) ? item.unit : 'gram') as IngredientUnit,
          shrinkagePercent:
            cat === 'Es Batu & Air'
              ? Math.min(50, Math.max(0, Number(item.shrinkagePercent ?? 10)))
              : 0,
          usageAmount: Math.max(0.1, Number(item.usageAmount) || 1),
        };
      }),
    };
  } catch (err) {
    throw formatGeminiClientError(err);
  }
}
