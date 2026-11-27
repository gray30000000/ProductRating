/** Normalises a scanned or typed barcode so the same product always gets the same key. */
export function normalizeBarcode(raw: string): string {
  const code = raw.trim().replace(/\s+/g, '');
  // UPC-A (12 digits) is EAN-13 with a leading zero; scanners report either form.
  if (/^\d{12}$/.test(code)) return '0' + code;
  return code;
}

export interface ExternalProductInfo {
  name: string;
  brand: string;
  imageUrl: string | null;
}

/** Looks the barcode up in Open Food Facts (free, open database of food products). */
export async function lookupOpenFoodFacts(barcode: string): Promise<ExternalProductInfo | null> {
  if (!/^\d{8,14}$/.test(barcode)) return null;
  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,brands,image_front_small_url,image_front_url`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!res.ok) return null;
    const json = await res.json();
    const p = json?.product;
    if (json?.status !== 1 || !p) return null;
    const name = String(p.product_name ?? '').trim();
    if (!name) return null;
    return {
      name: name.slice(0, 120),
      brand: String(p.brands ?? '').split(',')[0].trim().slice(0, 80),
      imageUrl: p.image_front_url || p.image_front_small_url || null,
    };
  } catch {
    return null;
  }
}
