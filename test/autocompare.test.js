import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_COMPARE_TTL, cacheKey, getCached, marketForSite, pickBest, putCached } from '../autocompare.js';
import { locationArgs } from '../zureq.js';

const product = (price, currency = 'PLN') => ({
  name: `Product ${price}`,
  price,
  currency,
  shopName: 'Shop'
});

test('maps supported Polish shop pages to Poland', () => {
  for (const site of [
    'allegro.pl', 'www.ceneo.pl', 'x-kom.pl', 'mediaexpert.pl', 'amazon.pl', 'www.ebay.pl',
    'www.empik.com', 'www.morele.net', 'www.euro.com.pl', 'mediamarkt.pl', 'www.decathlon.pl'
  ]) {
    assert.equal(marketForSite(site, 'DE'), 'PL');
  }
});

test('maps US and German shop pages to country and region filters', () => {
  assert.deepEqual(locationArgs(marketForSite('www.amazon.com', 'PL')), { country: 'US' });
  assert.deepEqual(locationArgs(marketForSite('https://www.ebay.com/itm/1', 'PL')), { country: 'US' });
  assert.deepEqual(locationArgs(marketForSite('amazon.de', 'PL')), { region: 'EU' });
  assert.deepEqual(locationArgs(marketForSite('www.ebay.de', 'PL')), { region: 'EU' });
});

test('uses the default country for other shop markets', () => {
  assert.equal(marketForSite('amazon.co.uk', 'DE'), 'DE');
  assert.equal(marketForSite('example.com', ''), '');
});

test('pickBest filters currency and reports cheaper offers', () => {
  const result = pickBest([product(250), product(199), product(80, 'EUR')], { price: 220, currency: 'PLN' });
  assert.equal(result.best.price, 199);
  assert.equal(result.cheaper, true);
  assert.equal(result.savings, 21);
  assert.equal(result.savingsPercent, 10);
  const notCheaper = pickBest([product(250)], { price: 220, currency: 'PLN' });
  assert.equal(notCheaper.cheaper, false);
  assert.equal(notCheaper.savings, null);
  assert.equal(notCheaper.savingsPercent, null);
  const fractional = pickBest([product(99.5)], { price: 120.25, currency: 'PLN' });
  assert.equal(fractional.savings, 20.75);
  assert.equal(fractional.savingsPercent, 17);
});

test('cache entries expire after the configured TTL', () => {
  const cache = {};
  const key = cacheKey('PL', 'Camera');
  assert.equal(key, 'v2:PL|camera');
  putCached(cache, key, [product(10)], 1000);
  assert.deepEqual(getCached(cache, key, 1000 + AUTO_COMPARE_TTL - 1), { products: [product(10)] });
  assert.equal(getCached(cache, key, 1000 + AUTO_COMPARE_TTL), null);
  assert.equal(getCached(cache, key, 1000 + AUTO_COMPARE_TTL + 1), null);
});

test('cache keeps at most 100 newest entries', () => {
  const cache = {};
  for (let index = 0; index < 101; index += 1) putCached(cache, `key-${index}`, [product(index)], index);
  assert.equal(Object.keys(cache).length, 100);
  assert.equal(cache['key-0'], undefined);
  assert.equal(cache['key-100'].products[0].price, 100);
});

test('pickBest filters cached products for each source currency', () => {
  const cached = [product(250, 'PLN'), product(80, 'EUR'), product(199, 'PLN')];
  assert.equal(pickBest(cached, { price: 220, currency: 'PLN' }).best.price, 199);
  assert.equal(pickBest(cached, { price: 100, currency: 'EUR' }).best.price, 80);
});
