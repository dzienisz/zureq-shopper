(function () {
  const scan = globalThis.ZureqPageScan;
  if (!scan || !scan.isProductPage(location.hostname, location.pathname, document)) return;

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;z-index:2147483647;right:18px;bottom:18px;';
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `<style>
    @keyframes zq-in { from { opacity: 0; transform: translateY(8px) scale(.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px 6px 10px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, .14);
      background: #151719;
      color: #fcfcfc;
      box-shadow: 0 12px 30px rgba(11, 14, 12, .32);
      font: 500 12px/1.25 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      animation: zq-in .18s ease-out;
    }
    @media (prefers-reduced-motion: reduce) { .pill { animation: none; } }
    .mark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #0b0e0c;
      border: 1px solid rgba(71, 214, 238, .45);
      flex: 0 0 22px;
    }
    .copy { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .copy:empty { display: none; }
    .save-badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 7px;
      border-radius: 999px;
      background: rgba(71, 214, 238, .16);
      border: 1px solid rgba(71, 214, 238, .45);
      color: #6be4f7;
      font: 700 11px/1 ui-monospace, "SF Mono", Menlo, monospace;
      white-space: nowrap;
    }
    .status {
      max-width: 210px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: #d6dce0;
    }
    .status.muted { color: #96a0a8; }
    button {
      border: 0;
      font: inherit;
      cursor: pointer;
      transition: background .15s, transform .12s;
    }
    button:focus-visible { outline: 2px solid #47d6ee; outline-offset: 2px; }
    .find {
      padding: 7px 12px;
      border-radius: 999px;
      background: #47d6ee;
      color: #0b0e0c;
      font-weight: 700;
      white-space: nowrap;
    }
    .find:hover { background: #6ce0f3; }
    .close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      padding: 0;
      border-radius: 50%;
      background: rgba(255, 255, 255, .08);
      color: #a8b1b8;
      font-size: 14px;
      line-height: 1;
    }
    .close:hover { background: rgba(255, 255, 255, .16); color: #fcfcfc; }
  </style><div class="pill"><span class="mark" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none"><path d="M3 4.25h10L3.4 11.75H13" stroke="#47d6ee" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="copy"></span><button class="find" type="button">Compare on ZUREQ</button><button class="close" type="button" aria-label="Dismiss">×</button></div>`;
  document.documentElement.append(host);

  const copy = shadow.querySelector('.copy');
  const find = shadow.querySelector('.find');
  shadow.querySelector('.close').addEventListener('click', () => host.remove());

  function formatAmount(value) {
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }

  function showPlainButton() {
    copy.replaceChildren();
    find.textContent = 'Compare on ZUREQ';
  }

  function showStatus(text, muted = false) {
    copy.replaceChildren();
    const span = document.createElement('span');
    span.className = muted ? 'status muted' : 'status';
    span.textContent = text;
    copy.append(span);
  }

  function showCheaper(best, savings, savingsPercent) {
    copy.replaceChildren();
    const currency = best.currency || '';
    if (Number.isFinite(savings) && savings > 0) {
      const badge = document.createElement('span');
      badge.className = 'save-badge';
      const pct = Number.isFinite(savingsPercent) && savingsPercent >= 1 ? ` (-${savingsPercent}%)` : '';
      badge.textContent = `-${formatAmount(savings)}${currency ? ` ${currency}` : ''}${pct}`;
      copy.append(badge);
    }
    const span = document.createElement('span');
    span.className = 'status';
    span.textContent = `${best.price}${currency ? ` ${currency}` : ''} · ${best.shopName || best.shopId || 'shop'}`;
    copy.append(span);
    find.textContent = 'See offer →';
  }

  find.addEventListener('click', () => {
    const price = scan.extractPrice(document);
    const query = scan.extractTitle(document);
    const source = { site: location.hostname, ...(price ? { price: price.value, currency: price.currency } : {}) };
    chrome.runtime.sendMessage({ type: 'zureq-search', query, source }, (response) => {
      if (chrome.runtime.lastError || response?.ok === false) {
        const message = document.createElement('div');
        message.textContent = 'Click the ZUREQ Shopper toolbar icon to compare this page.';
        message.style.cssText = 'position:fixed;right:18px;bottom:18px;padding:10px 14px;background:#151719;color:#fcfcfc;border:1px solid rgba(71,214,238,.45);border-radius:999px;box-shadow:0 10px 26px rgba(11,14,12,.3);font:500 12px system-ui;z-index:2147483647';
        document.documentElement.append(message);
        setTimeout(() => message.remove(), 5000);
      } else host.remove();
    });
  });

  chrome.storage.sync.get({ autoCompare: false, defaultCountry: '' }).then((settings) => {
    if (!settings.autoCompare) {
      showPlainButton();
      return;
    }
    const query = scan.extractTitle(document);
    if (!query) {
      showPlainButton();
      return;
    }
    const price = scan.extractPrice(document);
    const source = { site: location.hostname, ...(price ? { price: price.value, currency: price.currency } : {}) };
    showStatus('Checking ZUREQ…', true);
    chrome.runtime.sendMessage({ type: 'zureq-auto-compare', query, source }, (response) => {
      if (chrome.runtime.lastError || !response?.ok) {
        showPlainButton();
        return;
      }
      const best = response.best;
      if (response.cheaper && best) {
        showCheaper(best, response.savings, response.savingsPercent);
      } else if (best) {
        showStatus(`ZUREQ from ${best.price} ${best.currency || ''}`.trim(), true);
      } else {
        showStatus('Not on ZUREQ network', true);
      }
    });
  }).catch(() => showPlainButton());
}());
