import { getAccessToken, isConnected, refreshAccessToken } from './auth.js';

const API_URL = 'https://api.zureq.io/mcp';
let requestId = 0;

export const TOOL_COSTS = Object.freeze({
  search_products: 3,
  get_product: 1,
  create_checkout_link: 1,
  get_shop: 1,
  list_shops: 1,
  list_categories: 1,
  list_markets: 0,
  get_usage: 0
});

export const EMPTY_RESULT_COSTS = Object.freeze({
  search_products: 1
});

export function creditCost(name, data) {
  if (name === 'search_products') {
    const products = data?.products || data?.items || [];
    if (products.length === 0) return EMPTY_RESULT_COSTS.search_products;
  }
  return TOOL_COSTS[name] || 0;
}

export function formatCredits(value) {
  if (value == null || value === '') return '—';
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toLocaleString('en-US', { maximumFractionDigits: 0 }) : '—';
}

export function isLowCredits(remaining, included) {
  if (remaining == null || remaining === '' || included == null || included === '') return false;
  const left = Number(remaining);
  const total = Number(included);
  return Number.isFinite(left) && Number.isFinite(total) && total > 0 && left / total < 0.05;
}

export function applyLiveDetails(product, details) {
  const rawPrice = details?.price;
  const price = typeof rawPrice === 'number'
    ? rawPrice
    : typeof rawPrice === 'string' && rawPrice.trim() !== '' ? Number(rawPrice) : Number.NaN;
  if (!Number.isFinite(price)) return { product, previousPrice: null };

  const oldPrice = Number(product?.price);
  return {
    product: {
      ...product,
      price,
      currency: details.currency || product.currency,
      inStock: details.inStock ?? product.inStock,
      ...(Array.isArray(details.flags) ? { flags: details.flags } : {})
    },
    previousPrice: Number.isFinite(oldPrice) && oldPrice !== price ? product.price : null
  };
}

export class ZureqError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ZureqError';
    this.code = code;
    this.details = details;
  }
}

export function isRetryable(error) {
  return error?.code === 'RATE_LIMIT'
    || error?.code === 'UNAVAILABLE'
    || (error?.code === 'API_ERROR' && /temporarily unavailable|did not answer in time|timed out/i.test(error.message));
}

const ERROR_MESSAGES = {
  '-32001': ['BAD_KEY', 'The API key was rejected. Check it in Options.'],
  '-32002': ['RATE_LIMIT', 'Zureq is rate limiting requests. Please try again shortly.'],
  '-32003': ['CREDITS_EXHAUSTED', 'Your monthly Zureq credits are exhausted.'],
  '-32602': ['INVALID_ARGS', 'The request was not accepted. Check the search fields.'],
  '-32603': ['UNAVAILABLE', 'Zureq is temporarily unavailable. Please try again shortly.']
};

export function locationArgs(code) {
  const location = String(code || '').trim().toUpperCase();
  if (!location) return {};
  return location === 'EU' ? { region: 'EU' } : { country: location };
}

export const INPOST_PAY = 'inpost_pay';

export function flagArgs(inpostPayOnly) {
  return inpostPayOnly ? { flags: [INPOST_PAY] } : {};
}

// search_products rows carry no flags, so a filtered search tags its own rows.
export function tagProducts(products, flags) {
  const list = Array.isArray(products) ? products : [];
  if (!Array.isArray(flags) || !flags.length) return list;
  return list.map((product) => Array.isArray(product?.flags) ? product : { ...product, flags });
}

export function hasFlag(item, flag) {
  return Array.isArray(item?.flags) && item.flags.includes(flag);
}

export function parseMaxPrice(raw) {
  if (raw == null || String(raw).trim() === '') return { value: undefined };
  const value = Number(raw);
  return Number.isFinite(value) && value > 0
    ? { value }
    : { error: 'Max price must be greater than 0.' };
}

function samePage(a, b) {
  try {
    const left = new URL(a);
    const right = new URL(b);
    return left.origin === right.origin && left.pathname.replace(/\/$/, '') === right.pathname.replace(/\/$/, '') && left.search === right.search;
  } catch {
    return false;
  }
}

export const PRODUCT_PAGE_NOTE = 'This link opens the product page, not a cart. Add the item to the cart there.';

// create_checkout_link can return the product page instead of a prepared cart
// (cartPrepared: false, or the product's own URL); the buyer still has to add it.
export function checkoutHandoff(data, productUrl) {
  const url = data?.url || data?.checkoutUrl || data?.cartUrl || data?.link || '';
  const cartPrepared = Boolean(url) && data?.cartPrepared !== false && !samePage(url, productUrl);
  return { url, cartPrepared, note: url && !cartPrepared ? PRODUCT_PAGE_NOTE : '' };
}

export function checkoutSku(pick) {
  return pick?.variantSku || pick?.sku;
}

export function normalizeMarkets(data) {
  const list = data?.markets || data?.countries || data?.items || (Array.isArray(data) ? data : []);
  return list.map((item) => {
    const code = typeof item === 'string' ? item : item.code || item.isoCode || item.country || item.market || item.id;
    if (!code) return null;
    const normalizedCode = String(code).toUpperCase();
    let label = typeof item === 'string' ? '' : item.name || item.label;
    if (!label) {
      try {
        label = new Intl.DisplayNames(['en'], { type: 'region' }).of(normalizedCode);
      } catch {}
    }
    return {
      code: normalizedCode,
      label: label || normalizedCode,
      count: typeof item === 'string' ? undefined : item.count ?? item.shops
    };
  }).filter(Boolean);
}

export function stockLabel(details) {
  if (!details?.inStock) return 'Out of stock';
  if (details.stockQty == null || Number(details.stockQty) === 99) return 'Available';
  return `${details.stockQty} in stock`;
}

export function freshnessLabel(details, now = Date.now()) {
  if (details?.live) return 'Live from shop';
  if (!details?.syncedAt) return '';
  const syncedAt = new Date(details.syncedAt).getTime();
  const elapsed = Number(now) - syncedAt;
  if (!Number.isFinite(elapsed)) return '';
  const age = Math.max(0, elapsed);
  if (age < 60000) return 'Updated just now';
  const minutes = Math.floor(age / 60000);
  if (minutes < 60) return `Updated ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours} h ago`;
  return `Updated ${Math.floor(hours / 24)} d ago`;
}

export function chunkLines(lines, max) {
  const limit = Number(max);
  const size = max == null || !Number.isFinite(limit) || limit <= 0 ? 20 : Math.max(1, Math.floor(limit));
  const values = Array.isArray(lines) ? lines : [];
  const chunks = [];
  for (let index = 0; index < values.length; index += size) chunks.push(values.slice(index, index + size));
  return chunks;
}

export function mapApiError(error) {
  const code = String(error?.code ?? 'UNKNOWN');
  const [friendlyCode, message] = ERROR_MESSAGES[code] || ['API_ERROR', error?.message || 'Zureq returned an unexpected error.'];
  return new ZureqError(friendlyCode, message, { apiCode: error?.code, data: error?.data });
}

export function parseToolResponse(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new ZureqError('PARSE_ERROR', 'Zureq returned an empty response.');
  }
  if (payload.error) throw mapApiError(payload.error);
  const result = payload.result;
  if (!result) throw new ZureqError('PARSE_ERROR', 'Zureq returned no result.');
  const structuredContent = result.structuredContent;
  const text = result.content?.find((item) => item.type === 'text')?.text;
  if (text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      if (result.isError) throw new ZureqError('API_ERROR', text);
      return structuredContent !== undefined ? structuredContent : text;
    }
    if (result.isError || parsed?.error) {
      const error = parsed?.error;
      const message = error && typeof error === 'object' ? error.message || text : error || text;
      throw new ZureqError('API_ERROR', message);
    }
    return structuredContent !== undefined ? structuredContent : parsed;
  }
  if (result.isError) throw new ZureqError('API_ERROR', 'Zureq returned an error.');
  if (structuredContent !== undefined) return structuredContent;
  return result;
}

async function getApiKey() {
  const values = await chrome.storage.sync.get({ zureqApiKey: '' });
  return String(values.zureqApiKey || '').trim();
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function callTool(name, args = {}, options = {}) {
  let credential;
  let oauth = false;
  if (options.apiKey !== undefined) {
    credential = String(options.apiKey || '').trim();
  } else if (await isConnected()) {
    credential = await getAccessToken();
    oauth = true;
  } else {
    credential = await getApiKey();
  }
  if (!credential) {
    throw new ZureqError('NO_KEY', 'Connect with ZUREQ or add an API key in Options to get started.');
  }

  const maxAttempts = options.retryRateLimit === false ? 1 : 2;
  let rateAttempt = 0;
  let oauthRetried = false;
  let bearer = credential;
  let body;
  while (rateAttempt < maxAttempts) {
    rateAttempt += 1;
    body ||= JSON.stringify({
      jsonrpc: '2.0',
      id: ++requestId,
      method: 'tools/call',
      params: { name, arguments: args }
    });
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bearer}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream'
      },
      body
    });
    if (oauth && response.status === 401) {
      if (oauthRetried) {
        await chrome.storage.local.remove('zureqAuth');
        throw new ZureqError('NO_KEY', 'Your ZUREQ sign-in has ended. Connect again to continue.');
      }
      oauthRetried = true;
      bearer = await refreshAccessToken(bearer);
      rateAttempt -= 1;
      continue;
    }
    body = null;

    let payload;
    let responseError;
    try {
      payload = await response.json();
    } catch {
      responseError = [502, 503, 504].includes(response.status)
        ? new ZureqError('UNAVAILABLE', ERROR_MESSAGES['-32603'][1])
        : new ZureqError('NETWORK_ERROR', 'Zureq returned an unreadable response.');
    }
    try {
      if (responseError) throw responseError;
      return parseToolResponse(payload);
    } catch (error) {
      if (isRetryable(error) && rateAttempt < maxAttempts) {
        await delay(2000);
        continue;
      }
      throw error;
    }
  }
  throw new ZureqError('RATE_LIMIT', 'Zureq is rate limiting requests. Please try again shortly.');
}

const SAMPLE_QUERIES = {
  PL: ['kawa ziarnista', 'klawiatura mechaniczna', 'lampka biurkowa', 'hub USB-C'],
  AT: ['Kaffeebohnen', 'Schreibtischlampe', 'USB-C Hub', 'mechanische Tastatur'],
  default: ['USB-C hub', 'desk lamp', 'coffee beans', 'mechanical keyboard']
};

export function sampleQueriesFor(country) {
  const code = String(country || '').trim().toUpperCase();
  return [...(SAMPLE_QUERIES[code] || SAMPLE_QUERIES.default)];
}

export async function addSearchHistory(query) {
  const clean = String(query || '').trim();
  if (!clean) return [];
  const { zureqHistory = [] } = await chrome.storage.local.get({ zureqHistory: [] });
  const history = [clean, ...zureqHistory.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 20);
  await chrome.storage.local.set({ zureqHistory: history });
  return history;
}

export function imageCandidates(item) {
  return [
    item?.imageUrl, item?.image_url, item?.image, item?.thumbnailUrl,
    item?.thumbnail_url, item?.thumbnail, Array.isArray(item?.images) ? item.images[0] : null
  ];
}

export function imageUrl(item) {
  for (const candidate of imageCandidates(item)) {
    if (typeof candidate !== 'string' || !candidate.trim()) continue;
    try {
      const url = new URL(candidate.trim());
      if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
    } catch {}
  }
  return '';
}

const MISSING_PRODUCTS_LIMIT = 500;
// A shop or the index can bring a product back, so a miss is only trusted for a week.
export const MISSING_PRODUCTS_LIFETIME = 7 * 24 * 60 * 60 * 1000;
const missingKey = (product) => `${product.shopId}::${product.sku}`;

// get_product answers "<shop> has no product with sku <sku>" for search rows the shop no longer has.
export function isMissingProductError(error) {
  return error?.code === 'API_ERROR' && String(error.message || '').toLowerCase().includes('no product with sku');
}

// Stored as { "shopId::sku": time of the miss }.
async function readMissingProducts(now) {
  const { zureqMissingProducts } = await chrome.storage.local.get({ zureqMissingProducts: {} });
  const stored = zureqMissingProducts && typeof zureqMissingProducts === 'object' && !Array.isArray(zureqMissingProducts)
    ? zureqMissingProducts : {};
  return Object.entries(stored)
    .filter(([, missedAt]) => Number.isFinite(missedAt) && now - missedAt < MISSING_PRODUCTS_LIFETIME);
}

export async function getMissingProducts(now = Date.now()) {
  return (await readMissingProducts(now)).map(([key]) => key);
}

export async function rememberMissingProduct(product, now = Date.now()) {
  const key = missingKey(product);
  const entries = [...(await readMissingProducts(now)).filter(([entryKey]) => entryKey !== key), [key, now]]
    .sort(([, left], [, right]) => left - right)
    .slice(-MISSING_PRODUCTS_LIMIT);
  await chrome.storage.local.set({ zureqMissingProducts: Object.fromEntries(entries) });
  return entries.map(([entryKey]) => entryKey);
}

export function withoutMissing(products, missing = []) {
  const hidden = new Set(missing);
  return products.filter((product) => !hidden.has(missingKey(product)));
}

// Search rows worth showing: they have a picture and get_product has not reported them missing.
export function shownProducts(products, missing = []) {
  return withoutMissing(products, missing).filter((product) => imageUrl(product));
}

export async function getSearchHistory() {
  const { zureqHistory = [] } = await chrome.storage.local.get({ zureqHistory: [] });
  return Array.isArray(zureqHistory) ? zureqHistory.slice(0, 20) : [];
}

export async function getCachedMarkets() {
  const { zureqMarketsCache } = await chrome.storage.local.get({ zureqMarketsCache: null });
  if (!zureqMarketsCache || Date.now() - zureqMarketsCache.savedAt > 86400000) return null;
  return zureqMarketsCache.data;
}

export async function cacheMarkets(data) {
  await chrome.storage.local.set({ zureqMarketsCache: { savedAt: Date.now(), data } });
}

const SHOP_CACHE_TTL = 24 * 60 * 60 * 1000;

async function getShopCache() {
  const { zureqShops = {} } = await chrome.storage.local.get({ zureqShops: {} });
  return zureqShops && typeof zureqShops === 'object' && !Array.isArray(zureqShops) ? zureqShops : {};
}

function freshShopInfo(entry, now = Date.now()) {
  return entry?.info && now - Number(entry.at) < SHOP_CACHE_TTL ? entry.info : null;
}

export async function getCachedShopInfo(shopId) {
  const cache = await getShopCache();
  return freshShopInfo(cache[String(shopId)]);
}

export async function getShopInfo(callTool, shopId) {
  const id = String(shopId);
  const cache = await getShopCache();
  const cachedInfo = freshShopInfo(cache[id]);
  if (cachedInfo) return { info: cachedInfo, cached: true };

  const data = await callTool('get_shop', { shopId: id });
  const info = {
    checkoutLinkSupported: data?.checkoutLinkSupported,
    checkoutLinkMaxLines: data?.checkoutLinkMaxLines,
    live: data?.live,
    website: data?.website,
    name: data?.name
  };
  await chrome.storage.local.set({
    zureqShops: { ...cache, [id]: { info, at: Date.now() } }
  });
  return { info, cached: false };
}

export function formatResultsSummary(products, durationMs = null) {
  const list = Array.isArray(products) ? products : [];
  const count = list.length;
  const parts = [`${count} result${count === 1 ? '' : 's'}`];
  if (Number.isFinite(durationMs) && durationMs >= 0) {
    parts.push(`${(durationMs / 1000).toFixed(1)} s`);
  }
  const priced = list
    .filter((product) => product?.price != null && String(product.price).trim() !== '')
    .map((product) => ({ price: Number(product.price), currency: String(product?.currency || '').trim().toUpperCase() }))
    .filter((item) => Number.isFinite(item.price) && item.price > 0 && item.currency);
  if (priced.length) {
    const currencies = new Set(priced.map((item) => item.currency));
    if (currencies.size === 1) {
      const min = Math.min(...priced.map((item) => item.price));
      parts.push(`from ${min} ${priced[0].currency}`);
    }
  }
  return parts.join(' · ');
}

export function savingsBadge(product, source) {
  if (source?.price == null || String(source.price).trim() === '') return null;
  if (product?.price == null || String(product.price).trim() === '') return null;
  const sourcePrice = Number(source.price);
  const productPrice = Number(product.price);
  const sourceCurrency = String(source?.currency || '').trim().toUpperCase();
  const productCurrency = String(product?.currency || '').trim().toUpperCase();
  if (!Number.isFinite(sourcePrice) || sourcePrice <= 0 || !Number.isFinite(productPrice) || productPrice <= 0) return null;
  if (!sourceCurrency || sourceCurrency !== productCurrency) return null;
  if (productPrice >= sourcePrice) return null;
  const amount = Math.round((sourcePrice - productPrice) * 100) / 100;
  if (amount <= 0) return null;
  const percent = Math.round((amount * 100) / sourcePrice + 1e-9);
  const formatted = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  const label = percent >= 1 ? `-${formatted} ${productCurrency} (-${percent}%)` : `-${formatted} ${productCurrency}`;
  return { amount, percent, currency: productCurrency, label };
}

export const THEMES = ['auto', 'dark', 'light'];

export function normalizeTheme(value) {
  const mode = String(value || '').trim().toLowerCase();
  return THEMES.includes(mode) ? mode : 'auto';
}

export function nextTheme(current) {
  const normalized = normalizeTheme(current);
  return THEMES[(THEMES.indexOf(normalized) + 1) % THEMES.length];
}

export { API_URL };
