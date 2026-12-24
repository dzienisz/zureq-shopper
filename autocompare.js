export const AUTO_COMPARE_TTL = 6 * 60 * 60 * 1000;

export function marketForSite(site, defaultCountry = '') {
  const host = String(site || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split(/[/:?#]/, 1)[0]
    .replace(/^www\./, '');
  if ([
    'allegro.pl', 'ceneo.pl', 'x-kom.pl', 'mediaexpert.pl', 'amazon.pl', 'ebay.pl',
    'empik.com', 'morele.net', 'euro.com.pl', 'mediamarkt.pl', 'decathlon.pl'
  ].includes(host)) return 'PL';
  if (['amazon.com', 'ebay.com'].includes(host)) return 'US';
  if (['amazon.de', 'ebay.de'].includes(host)) return 'EU';
  return String(defaultCountry || '').trim().toUpperCase();
}

export function cacheKey(country, query) {
  return `v2:${country || ''}|${String(query || '').toLowerCase()}`;
}

export function getCached(cache, key, now = Date.now()) {
  const entry = cache?.[key];
  if (!entry || now - Number(entry.savedAt) >= AUTO_COMPARE_TTL) return null;
  if (!Array.isArray(entry.products)) return null;
  return { products: entry.products };
}

export function putCached(cache, key, products, now = Date.now()) {
  const target = cache && typeof cache === 'object' ? cache : {};
  const fields = ['name', 'price', 'currency', 'shopName', 'shopId', 'sku'];
  const normalized = (Array.isArray(products) ? products : []).slice(0, 5).map((product) => Object.fromEntries(
    fields.filter((field) => product?.[field] !== undefined).map((field) => [field, product[field]])
  ));
  target[key] = { products: normalized, savedAt: now };
  const entries = Object.entries(target)
    .sort(([, left], [, right]) => Number(left.savedAt) - Number(right.savedAt));
  entries.slice(0, -100).forEach(([entryKey]) => delete target[entryKey]);
  return target;
}

function price(candidate) {
  const value = Number(candidate?.price);
  return Number.isFinite(value) ? value : null;
}

export function pickBest(products, source = {}) {
  const sourceCurrency = source.currency ? String(source.currency).toUpperCase() : null;
  const usable = (Array.isArray(products) ? products : []).filter((product) => {
    const value = price(product);
    return value != null && (!sourceCurrency || String(product.currency || '').toUpperCase() === sourceCurrency);
  });
  const best = usable.reduce((current, product) => (
    !current || price(product) < price(current) ? product : current
  ), null);
  const sourcePrice = Number(source.price);
  const bestPrice = best ? price(best) : null;
  const cheaper = Boolean(best && Number.isFinite(sourcePrice) && sourcePrice > 0 && bestPrice < sourcePrice);
  const savings = cheaper ? Math.round((sourcePrice - bestPrice) * 100) / 100 : null;
  const savingsPercent = cheaper ? Math.round(((sourcePrice - bestPrice) / sourcePrice) * 100) : null;
  return { best, cheaper, savings, savingsPercent };
}
