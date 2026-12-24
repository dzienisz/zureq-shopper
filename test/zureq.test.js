import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addSearchHistory, applyLiveDetails, callTool, checkoutHandoff, checkoutSku, PRODUCT_PAGE_NOTE, chunkLines, creditCost, EMPTY_RESULT_COSTS, flagArgs, formatCredits, formatResultsSummary, hasFlag, INPOST_PAY, tagProducts, freshnessLabel, getCachedShopInfo,
  getShopInfo, isRetryable, locationArgs, mapApiError, nextTheme, normalizeMarkets, normalizeTheme, parseMaxPrice, parseToolResponse,
  isLowCredits, sampleQueriesFor, savingsBadge, stockLabel, ZureqError,
  getMissingProducts, isMissingProductError, rememberMissingProduct, shownProducts, withoutMissing
} from '../zureq.js';

const originalChrome = globalThis.chrome;
const originalFetch = globalThis.fetch;

test('uses the documented lower credit cost for empty search results', () => {
  assert.deepEqual(EMPTY_RESULT_COSTS, { search_products: 1 });
  assert.equal(creditCost('search_products', { products: [{ sku: 'one' }] }), 3);
  assert.equal(creditCost('search_products', { products: [] }), 1);
  assert.equal(creditCost('search_products', { items: [{ sku: 'one' }] }), 3);
  assert.equal(creditCost('search_products', { items: [] }), 1);
  assert.equal(creditCost('missing_tool', {}), 0);
  assert.equal(creditCost('get_usage', {}), 0);
  assert.equal(creditCost('list_markets', {}), 0);
});

test('formats credit counts with English thousands separators', () => {
  assert.equal(formatCredits(14893), '14,893');
  assert.equal(formatCredits('1000'), '1,000');
  assert.equal(formatCredits(null), '—');
  assert.equal(formatCredits(Number.NaN), '—');
});

test('applies a changed live price without mutating the search product', () => {
  const product = { price: 18.5, currency: 'PLN', inStock: false, name: 'Lamp' };
  const original = { ...product };
  const result = applyLiveDetails(product, { price: '21.25', currency: 'EUR', inStock: true });

  assert.deepEqual(result, {
    product: { ...product, price: 21.25, currency: 'EUR', inStock: true },
    previousPrice: 18.5
  });
  assert.deepEqual(product, original);
});

test('does not report a previous price when the live price is unchanged', () => {
  const product = { price: 18.5, currency: 'PLN', inStock: true };
  assert.deepEqual(applyLiveDetails(product, { price: '18.50' }), {
    product: { ...product, price: 18.5 },
    previousPrice: null
  });
});

test('leaves a search product unchanged when the live price is missing or nonnumeric', () => {
  const product = { price: 18.5, currency: 'PLN' };
  for (const details of [{}, { price: 'retail' }, { price: '' }, { price: null }]) {
    const result = applyLiveDetails(product, details);
    assert.equal(result.product, product);
    assert.equal(result.previousPrice, null);
  }
});

test('preserves currency when live details omit it and updates stock', () => {
  const product = { price: 18.5, currency: 'PLN', inStock: false };
  const result = applyLiveDetails(product, { price: 19, inStock: true });
  assert.equal(result.product.currency, 'PLN');
  assert.equal(result.product.inStock, true);
});

test('flags balances below five percent of included credits', () => {
  assert.equal(isLowCredits(24, 500), true);
  assert.equal(isLowCredits(25, 500), false);
  assert.equal(isLowCredits(0, 0), false);
  assert.equal(isLowCredits(null, 500), false);
});

test('maps country codes and regions to search location arguments', () => {
  assert.deepEqual(locationArgs(''), {});
  assert.deepEqual(locationArgs('EU'), { region: 'EU' });
  assert.deepEqual(locationArgs('eu'), { region: 'EU' });
  assert.deepEqual(locationArgs('pl'), { country: 'PL' });
});

test('parses max price as empty, positive finite, or invalid', () => {
  assert.deepEqual(parseMaxPrice(''), { value: undefined });
  assert.deepEqual(parseMaxPrice('  '), { value: undefined });
  assert.deepEqual(parseMaxPrice('12.5'), { value: 12.5 });
  for (const raw of ['0', '-1', 'NaN', 'Infinity']) {
    assert.deepEqual(parseMaxPrice(raw), { error: 'Max price must be greater than 0.' });
  }
});

test('uses the selected variant SKU for checkout', () => {
  assert.equal(checkoutSku({ sku: 'parent', variantSku: 'child' }), 'child');
  assert.equal(checkoutSku({ sku: 'parent' }), 'parent');
});

test('prefers API-provided market labels', () => {
  assert.deepEqual(
    normalizeMarkets({ countries: [
      { country: 'PL', name: 'Poland API name', label: 'Poland API label', shops: 2648 },
      { country: 'DE', label: 'Germany API label', shops: 42 }
    ] }),
    [
      { code: 'PL', label: 'Poland API name', count: 2648 },
      { code: 'DE', label: 'Germany API label', count: 42 }
    ]
  );
});

test('maps known API errors to friendly codes and messages', () => {
  const error = mapApiError({ code: -32003, message: 'credits' });
  assert.equal(error.code, 'CREDITS_EXHAUSTED');
  assert.match(error.message, /credits/i);
  assert(error instanceof ZureqError);
});

test('maps missing product SKU tool errors to API_ERROR', () => {
  assert.throws(
    () => parseToolResponse({
      result: {
        isError: true,
        content: [{ type: 'text', text: 'Shop fera-pl has no product with sku 82942' }]
      }
    }),
    (error) => error instanceof ZureqError && error.code === 'API_ERROR'
  );
});

test('maps invalid arguments', () => {
  assert.equal(mapApiError({ code: -32602 }).code, 'INVALID_ARGS');
});

test('identifies retryable Zureq errors', () => {
  for (const error of [
    new ZureqError('RATE_LIMIT', 'rate limited'),
    new ZureqError('UNAVAILABLE', 'unavailable'),
    new ZureqError('API_ERROR', 'Shop did not answer in time'),
    new ZureqError('API_ERROR', 'Search timed out.'),
    new ZureqError('API_ERROR', 'temporarily unavailable')
  ]) assert.equal(isRetryable(error), true);
  for (const error of [
    new ZureqError('API_ERROR', 'No active shop with id "x"'),
    new ZureqError('NETWORK_ERROR', 'unreadable response')
  ]) assert.equal(isRetryable(error), false);
});

test('parses structured content', () => {
  const data = { products: [{ name: 'Lamp' }] };
  assert.deepEqual(parseToolResponse({ result: { structuredContent: data } }), data);
});

test('parses JSON text fallback', () => {
  assert.deepEqual(parseToolResponse({ result: { content: [{ type: 'text', text: '{"count":2}' }] } }), { count: 2 });
});

test('returns non-JSON text fallback', () => {
  assert.equal(parseToolResponse({ result: { content: [{ type: 'text', text: 'done' }] } }), 'done');
});

test('calls the MCP endpoint with a key from fake Chrome storage', async () => {
  globalThis.chrome = { storage: { sync: { get: async () => ({ zureqApiKey: 'test-key' }) } } };
  let request;
  globalThis.fetch = async (_url, options) => {
    request = JSON.parse(options.body);
    return { json: async () => ({ result: { structuredContent: { remaining: 4 } } }) };
  };
  assert.deepEqual(await callTool('get_usage', {}), { remaining: 4 });
  assert.equal(request.params.name, 'get_usage');
  assert.equal(request.params.arguments.constructor, Object);
  delete globalThis.chrome;
  delete globalThis.fetch;
});

test('retries a temporarily unavailable API error once', async () => {
  globalThis.chrome = { storage: { sync: { get: async () => ({ zureqApiKey: 'test-key' }) } } };
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return {
      json: async () => (calls === 1
        ? { result: { isError: true, content: [{ type: 'text', text: 'Search is temporarily unavailable. Please retry.' }] } }
        : { result: { structuredContent: { products: [] } } })
    };
  };

  assert.deepEqual(await callTool('search_products', {}), { products: [] });
  assert.equal(calls, 2);
});

test('stops after two temporarily unavailable API errors', async () => {
  globalThis.chrome = { storage: { sync: { get: async () => ({ zureqApiKey: 'test-key' }) } } };
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return {
      json: async () => ({
        result: { isError: true, content: [{ type: 'text', text: 'Search is temporarily unavailable. Please retry.' }] }
      })
    };
  };

  await assert.rejects(
    callTool('search_products', {}),
    (error) => error.code === 'API_ERROR' && /temporarily unavailable/i.test(error.message)
  );
  assert.equal(calls, 2);
});

test('retries a get_product shop timeout once', async () => {
  globalThis.chrome = { storage: { sync: { get: async () => ({ zureqApiKey: 'test-key' }) } } };
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return {
      json: async () => (calls === 1
        ? { result: { isError: true, content: [{ type: 'text', text: 'Shop "x" did not answer in time (deadline). Try again.' }] } }
        : { result: { structuredContent: { price: 10 } } })
    };
  };

  assert.deepEqual(await callTool('get_product', { shopId: 'x', sku: 'sku' }), { price: 10 });
  assert.equal(calls, 2);
});

test('retries a timed-out search once', async () => {
  globalThis.chrome = { storage: { sync: { get: async () => ({ zureqApiKey: 'test-key' }) } } };
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return {
      json: async () => (calls === 1
        ? { result: { isError: true, content: [{ type: 'text', text: 'Search timed out.' }] } }
        : { result: { structuredContent: { products: [] } } })
    };
  };

  assert.deepEqual(await callTool('search_products', { query: 'coffee' }), { products: [] });
  assert.equal(calls, 2);
});

test('retries JSON-RPC unavailable errors once and preserves UNAVAILABLE', async () => {
  globalThis.chrome = { storage: { sync: { get: async () => ({ zureqApiKey: 'test-key' }) } } };
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return { json: async () => ({ error: { code: -32603, message: 'Service unavailable' } }) };
  };

  await assert.rejects(callTool('get_product', {}), (error) => error.code === 'UNAVAILABLE');
  assert.equal(calls, 2);
});

test('retries an unreadable HTTP 503 response once', async () => {
  globalThis.chrome = { storage: { sync: { get: async () => ({ zureqApiKey: 'test-key' }) } } };
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return calls === 1
      ? { status: 503, json: async () => { throw new Error('not JSON'); } }
      : { json: async () => ({ result: { structuredContent: { products: [] } } }) };
  };

  assert.deepEqual(await callTool('search_products', {}), { products: [] });
  assert.equal(calls, 2);
});

test('does not retry inactive-shop errors', async () => {
  globalThis.chrome = { storage: { sync: { get: async () => ({ zureqApiKey: 'test-key' }) } } };
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return {
      json: async () => ({
        result: { isError: true, content: [{ type: 'text', text: 'No active shop with id "x"' }] }
      })
    };
  };

  await assert.rejects(callTool('get_shop', {}), (error) => error.code === 'API_ERROR');
  assert.equal(calls, 1);
});

test('retryRateLimit false disables every retry', async () => {
  globalThis.chrome = { storage: { sync: { get: async () => ({ zureqApiKey: 'test-key' }) } } };
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return {
      json: async () => ({
        result: { isError: true, content: [{ type: 'text', text: 'Search is temporarily unavailable.' }] }
      })
    };
  };

  await assert.rejects(callTool('search_products', {}, { retryRateLimit: false }), (error) => error.code === 'API_ERROR');
  assert.equal(calls, 1);
});

test('uses an API-key override without reading Chrome storage', async () => {
  let storageCalls = 0;
  let authorization;
  globalThis.chrome = {
    storage: {
      sync: {
        get: async () => { storageCalls += 1; },
        set: async () => { storageCalls += 1; }
      }
    }
  };
  globalThis.fetch = async (_url, options) => {
    authorization = options.headers.Authorization;
    return { json: async () => ({ result: { structuredContent: { remaining: 4 } } }) };
  };

  assert.deepEqual(await callTool('get_usage', {}, { apiKey: 'typed-test-key' }), { remaining: 4 });
  assert.equal(authorization, 'Bearer typed-test-key');
  assert.equal(storageCalls, 0);
});

test('surfaces error responses returned as tool text', () => {
  assert.throws(
    () => parseToolResponse({ result: { isError: true, content: [{ type: 'text', text: '{"error":"timed out"}' }] } }),
    (error) => error.code === 'API_ERROR' && error.message === 'timed out'
  );
});

test('surfaces object-valued API error messages', () => {
  const text = '{"error":{"message":"invalid market","code":-32602}}';
  assert.throws(
    () => parseToolResponse({ result: { isError: true, content: [{ type: 'text', text }] } }),
    (error) => error.code === 'API_ERROR' && error.message === 'invalid market'
  );
  const missingMessage = '{"error":{"code":-32602}}';
  assert.throws(
    () => parseToolResponse({ result: { isError: true, content: [{ type: 'text', text: missingMessage }] } }),
    (error) => error.code === 'API_ERROR' && error.message === missingMessage
  );
});

test('surfaces non-JSON error responses returned as tool text', () => {
  assert.throws(
    () => parseToolResponse({ result: { isError: true, content: [{ type: 'text', text: 'Service unavailable' }] } }),
    (error) => error.code === 'API_ERROR' && error.message === 'Service unavailable'
  );
});

test('persists the newest search history rather than the old array', async () => {
  let saved;
  globalThis.chrome = {
    storage: {
      local: {
        get: async () => ({ zureqHistory: ['old search', 'another search'] }),
        set: async (values) => { saved = values; }
      }
    }
  };
  assert.deepEqual(await addSearchHistory('new search'), ['new search', 'old search', 'another search']);
  assert.deepEqual(saved, { zureqHistory: ['new search', 'old search', 'another search'] });
  delete globalThis.chrome;
});

test('leaves out search rows without a usable picture', () => {
  const rows = [
    { shopId: 'a', sku: '1', imageUrl: 'https://a.pl/1.jpg' },
    { shopId: 'a', sku: '2' },
    { shopId: 'a', sku: '3', imageUrl: '' },
    { shopId: 'a', sku: '4', imageUrl: 'javascript:alert(1)' },
    { shopId: 'a', sku: '5', images: ['https://a.pl/5.jpg'] }
  ];
  assert.deepEqual(shownProducts(rows).map((row) => row.sku), ['1', '5']);
});

test('remembers products get_product could not find and leaves them out of later results', async () => {
  let stored = {};
  globalThis.chrome = {
    storage: { local: {
      get: async (defaults) => ({ ...defaults, ...stored }),
      set: async (values) => { stored = { ...stored, ...values }; }
    } }
  };
  const rows = [
    { shopId: 'a', sku: '1', imageUrl: 'https://a.pl/1.jpg' },
    { shopId: 'a', sku: '2', imageUrl: 'https://a.pl/2.jpg' }
  ];
  const day = 24 * 60 * 60 * 1000;
  await rememberMissingProduct(rows[1], 0);
  assert.deepEqual(await getMissingProducts(6 * day), ['a::2']);
  // A miss is trusted for a week, then the row is shown again.
  assert.deepEqual(await getMissingProducts(7 * day), []);
  await rememberMissingProduct(rows[0], 8 * day);
  assert.deepEqual(stored.zureqMissingProducts, { 'a::1': 8 * day });
  stored = {};
  await rememberMissingProduct(rows[1]);
  await rememberMissingProduct(rows[1]);
  assert.deepEqual(await getMissingProducts(), ['a::2']);
  assert.deepEqual(shownProducts(rows, await getMissingProducts()).map((row) => row.sku), ['1']);
  // Auto-compare cache entries keep no image fields.
  assert.deepEqual(withoutMissing([{ shopId: 'a', sku: '1' }, { shopId: 'a', sku: '2' }], await getMissingProducts()).map((row) => row.sku), ['1']);
  delete globalThis.chrome;
});

test('only "no product with sku" counts as a missing product', () => {
  assert.equal(isMissingProductError(new ZureqError('API_ERROR', 'Shop "a" has no product with sku "7".')), true);
  assert.equal(isMissingProductError(new ZureqError('API_ERROR', 'The shop did not answer in time.')), false);
  assert.equal(isMissingProductError(new ZureqError('NETWORK_ERROR', 'has no product with sku')), false);
});

test('formats product stock labels', () => {
  assert.equal(stockLabel({ inStock: false, stockQty: 4 }), 'Out of stock');
  assert.equal(stockLabel({ inStock: true, stockQty: 99 }), 'Available');
  assert.equal(stockLabel({ inStock: true }), 'Available');
  assert.equal(stockLabel({ inStock: true, stockQty: 4 }), '4 in stock');
});

test('formats product freshness labels', () => {
  const syncedAt = '2026-01-01T00:00:00.000Z';
  const timestamp = Date.parse(syncedAt);
  assert.equal(freshnessLabel({ live: true, syncedAt }, timestamp), 'Live from shop');
  assert.equal(freshnessLabel({ live: false }, timestamp), '');
  assert.equal(freshnessLabel({ syncedAt }, timestamp + 59999), 'Updated just now');
  assert.equal(freshnessLabel({ syncedAt }, timestamp + 2 * 60000), 'Updated 2 min ago');
  assert.equal(freshnessLabel({ syncedAt }, timestamp + 4 * 60 * 60 * 1000), 'Updated 4 h ago');
  assert.equal(freshnessLabel({ syncedAt }, timestamp + 2 * 24 * 60 * 60 * 1000), 'Updated 2 d ago');
  assert.equal(freshnessLabel({ syncedAt: 'not-a-date' }, timestamp), '');
});

test('chunks lines by the requested maximum and defaults invalid limits to 20', () => {
  const lines = Array.from({ length: 21 }, (_, index) => index);
  assert.deepEqual(chunkLines(lines.slice(0, 5), 2), [[0, 1], [2, 3], [4]]);
  assert.deepEqual(chunkLines(lines, null).map((chunk) => chunk.length), [20, 1]);
  assert.deepEqual(chunkLines(lines, 'invalid').map((chunk) => chunk.length), [20, 1]);
  assert.deepEqual(chunkLines([], 2), []);
});

test('getShopInfo caches shop data and avoids a second tool call on a cache hit', async () => {
  let store = { zureqShops: {} };
  globalThis.chrome = {
    storage: {
      local: {
        get: async (defaults) => ({ ...defaults, ...store }),
        set: async (values) => { store = { ...store, ...values }; }
      }
    }
  };
  const info = {
    checkoutLinkSupported: true,
    checkoutLinkMaxLines: 20,
    live: true,
    website: 'https://shop.example',
    name: 'Example Shop'
  };
  let calls = 0;
  const callTool = async (name, args) => {
    calls += 1;
    assert.equal(name, 'get_shop');
    assert.deepEqual(args, { shopId: 'bizzle-pl' });
    return info;
  };

  const first = await getShopInfo(callTool, 'bizzle-pl');
  assert.deepEqual(first, { info, cached: false });
  assert.deepEqual(store.zureqShops['bizzle-pl'].info, info);
  assert.ok(Number.isFinite(store.zureqShops['bizzle-pl'].at));
  assert.deepEqual(await getCachedShopInfo('bizzle-pl'), info);

  const second = await getShopInfo(callTool, 'bizzle-pl');
  assert.deepEqual(second, { info, cached: true });
  assert.equal(calls, 1);
});

test('getShopInfo refreshes shop data after the 24-hour cache expires', async () => {
  const oldInfo = { name: 'Old shop info' };
  let store = {
    zureqShops: {
      'shop-a': { info: oldInfo, at: Date.now() - 24 * 60 * 60 * 1000 }
    }
  };
  globalThis.chrome = {
    storage: {
      local: {
        get: async (defaults) => ({ ...defaults, ...store }),
        set: async (values) => { store = { ...store, ...values }; }
      }
    }
  };
  const info = {
    checkoutLinkSupported: false,
    checkoutLinkMaxLines: null,
    live: false,
    website: 'https://new.example',
    name: 'New shop info'
  };
  let calls = 0;
  const result = await getShopInfo(async () => {
    calls += 1;
    return info;
  }, 'shop-a');
  assert.deepEqual(result, { info, cached: false });
  assert.equal(calls, 1);
  assert.deepEqual(store.zureqShops['shop-a'].info, info);
});

test.afterEach(() => {
  if (originalChrome === undefined) delete globalThis.chrome;
  else globalThis.chrome = originalChrome;
  if (originalFetch === undefined) delete globalThis.fetch;
  else globalThis.fetch = originalFetch;
});

test('sends the InPost Pay flag only when the filter is on', () => {
  assert.deepEqual(flagArgs(true), { flags: ['inpost_pay'] });
  assert.deepEqual(flagArgs(false), {});
});

test('tags rows of a flag-filtered search, since search rows carry no flags', () => {
  const rows = [{ sku: 'a' }, { sku: 'b', flags: [] }];
  assert.deepEqual(tagProducts(rows, ['inpost_pay']), [{ sku: 'a', flags: ['inpost_pay'] }, { sku: 'b', flags: [] }]);
  assert.equal(tagProducts(rows, undefined), rows);
  assert.deepEqual(tagProducts(null, ['inpost_pay']), []);
  assert.equal(hasFlag(tagProducts(rows, ['inpost_pay'])[0], INPOST_PAY), true);
  assert.equal(hasFlag(rows[0], INPOST_PAY), false);
});

test('live details replace a product\'s flags when the shop reports them', () => {
  const product = { sku: 'a', price: 10, currency: 'PLN' };
  assert.deepEqual(applyLiveDetails(product, { price: 10, flags: ['inpost_pay'] }).product.flags, ['inpost_pay']);
  assert.equal('flags' in applyLiveDetails(product, { price: 10 }).product, false);
  assert.deepEqual(applyLiveDetails({ ...product, flags: ['inpost_pay'] }, { price: 10, flags: [] }).product.flags, []);
});

test('a checkout link that is the product page is not presented as a prepared cart', () => {
  const productUrl = 'https://shop.example/pl/p/Kubek/51473';
  assert.deepEqual(checkoutHandoff({ checkoutUrl: productUrl + '/' }, productUrl), { url: productUrl + '/', cartPrepared: false, note: PRODUCT_PAGE_NOTE });
  assert.deepEqual(checkoutHandoff({ checkoutUrl: 'https://shop.example/cart/1:1', cartPrepared: false }, productUrl).note, PRODUCT_PAGE_NOTE);
  assert.deepEqual(checkoutHandoff({ checkoutUrl: 'https://shop.example/cart/1:1' }, productUrl), { url: 'https://shop.example/cart/1:1', cartPrepared: true, note: '' });
  assert.deepEqual(checkoutHandoff({ url: 'https://shop.example/?add-to-cart=7' }, 'https://shop.example/'), { url: 'https://shop.example/?add-to-cart=7', cartPrepared: true, note: '' });
  assert.deepEqual(checkoutHandoff({ checkoutUrl: 'https://shop.example/cart/1:1' }, undefined).cartPrepared, true);
  assert.deepEqual(checkoutHandoff({}, productUrl), { url: '', cartPrepared: false, note: '' });
});

test('picks country-matched sample queries and returns a fresh copy', () => {
  const pl = sampleQueriesFor('pl');
  assert.deepEqual(pl, ['kawa ziarnista', 'klawiatura mechaniczna', 'lampka biurkowa', 'hub USB-C']);
  assert.deepEqual(sampleQueriesFor('AT'), ['Kaffeebohnen', 'Schreibtischlampe', 'USB-C Hub', 'mechanische Tastatur']);
  assert.deepEqual(sampleQueriesFor(''), ['USB-C hub', 'desk lamp', 'coffee beans', 'mechanical keyboard']);
  assert.deepEqual(sampleQueriesFor('US'), sampleQueriesFor('EU'));
  pl.push('mutated');
  assert.equal(sampleQueriesFor('PL').length, 4);
});

test('formats results summary with count, duration, and single-currency lowest price', () => {
  assert.equal(
    formatResultsSummary([{ price: 199, currency: 'PLN' }, { price: 129, currency: 'pln' }], 840),
    '2 results · 0.8 s · from 129 PLN'
  );
  assert.equal(formatResultsSummary([{ price: 50, currency: 'USD' }], 1250), '1 result · 1.3 s · from 50 USD');
  assert.equal(
    formatResultsSummary([{ price: 50, currency: 'USD' }, { price: 199, currency: 'PLN' }], 500),
    '2 results · 0.5 s'
  );
  assert.equal(
    formatResultsSummary([{ price: null, currency: 'PLN' }, { price: '', currency: 'PLN' }, { price: 129, currency: 'PLN' }], 400),
    '3 results · 0.4 s · from 129 PLN'
  );
  assert.equal(formatResultsSummary([], null), '0 results');
});

test('computes savings badge for cheaper same-currency offers only', () => {
  assert.deepEqual(
    savingsBadge({ price: 155, currency: 'PLN' }, { price: 200, currency: 'pln' }),
    { amount: 45, percent: 23, currency: 'PLN', label: '-45 PLN (-23%)' }
  );
  assert.deepEqual(
    savingsBadge({ price: 99.5, currency: 'EUR' }, { price: 100, currency: 'EUR' }),
    { amount: 0.5, percent: 1, currency: 'EUR', label: '-0.50 EUR (-1%)' }
  );
  assert.equal(savingsBadge({ price: 99.8, currency: 'EUR' }, { price: 100, currency: 'EUR' }).label, '-0.20 EUR');
  assert.equal(savingsBadge({ price: 85.5, currency: 'PLN' }, { price: 100, currency: 'PLN' }).percent, 15);
  assert.equal(savingsBadge({ price: null, currency: 'PLN' }, { price: 100, currency: 'PLN' }), null);
  assert.equal(savingsBadge({ price: '', currency: 'PLN' }, { price: 100, currency: 'PLN' }), null);
  assert.equal(savingsBadge({ price: 200, currency: 'PLN' }, { price: 200, currency: 'PLN' }), null);
  assert.equal(savingsBadge({ price: 150, currency: 'EUR' }, { price: 200, currency: 'PLN' }), null);
  assert.equal(savingsBadge({ price: 150, currency: 'PLN' }, null), null);
});

test('normalizes theme preferences and cycles auto -> dark -> light -> auto', () => {
  assert.equal(normalizeTheme('DARK'), 'dark');
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme('unknown'), 'auto');
  assert.equal(normalizeTheme(null), 'auto');
  assert.equal(nextTheme('auto'), 'dark');
  assert.equal(nextTheme('dark'), 'light');
  assert.equal(nextTheme('light'), 'auto');
  assert.equal(nextTheme('invalid'), 'dark');
});
