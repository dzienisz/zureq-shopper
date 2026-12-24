import test from 'node:test';
import assert from 'node:assert/strict';

const event = (listeners = []) => ({
  addListener(listener) {
    listeners.push(listener);
  }
});

test('registers the anonymous uninstall survey URL and recreates only the Search menu', async () => {
  const calls = [];
  const actionListeners = [];
  const panelBehaviorCalls = [];
  const installListeners = [];
  const menuCalls = [];
  const tabCalls = [];
  const localStore = {};
  globalThis.chrome = {
    runtime: {
      onInstalled: event(installListeners),
      onStartup: event(),
      onMessage: event(),
      getURL: (path) => `chrome-extension://test/${path}`,
      setUninstallURL(url) {
        calls.push(url);
      }
    },
    tabs: {
      create: async (options) => tabCalls.push(options)
    },
    contextMenus: {
      onClicked: event(),
      removeAll: () => {
        menuCalls.push('removeAll');
        return Promise.resolve();
      },
      create: (menu) => menuCalls.push(menu)
    },
    sidePanel: {
      setPanelBehavior: (behavior) => {
        panelBehaviorCalls.push(behavior);
        return Promise.resolve();
      },
      open: () => Promise.resolve()
    },
    storage: {
      sync: { get: async () => ({}) },
      local: {
        get: async (defaults = {}) => ({ ...defaults, ...localStore }),
        set: async (values) => Object.assign(localStore, values)
      },
      session: { set: async () => {} },
      onChanged: event()
    },
    alarms: {
      create: async () => {},
      onAlarm: event()
    },
    notifications: {
      create: async () => {},
      clear: async () => {},
      onClicked: event()
    },
    action: {
      onClicked: event(actionListeners),
      setBadgeText: async () => {},
      setBadgeBackgroundColor: async () => {}
    }
  };

  let installedAt;
  try {
    await import(`../background.js?uninstall-survey=${Date.now()}`);
    installListeners[0]();
    installListeners[1]({ reason: 'update' });
    installListeners[1]({ reason: 'browser_update' });
    assert.deepEqual(tabCalls, []);
    installListeners[1]({ reason: 'install' });
    assert.deepEqual(tabCalls, [{ url: 'chrome-extension://test/welcome.html' }]);
    installListeners[2]({ reason: 'update' });
    await new Promise((resolve) => setImmediate(resolve));
    installedAt = localStore.installedAt;
    installListeners[2]({ reason: 'browser_update' });
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    delete globalThis.chrome;
    delete globalThis.browser;
  }

  assert.deepEqual(panelBehaviorCalls, [{ openPanelOnActionClick: true }]);
  assert.deepEqual(menuCalls, [
    'removeAll',
    { id: 'zureq-search', title: 'Search Zureq for “%s”', contexts: ['selection'] }
  ]);
  assert.equal(actionListeners.length, 0);
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0],
    'https://docs.google.com/forms/d/e/1FAIpQLSc-ox6juSdwAYQGTsliCwK_tv3jRuGi0JhqiE2SEHtCfZUZCw/viewform'
  );
  assert.match(calls[0], /^https:\/\/docs\.google\.com\/forms\//);
  assert.equal(calls[0].includes('?'), false);
  assert.equal(Number.isFinite(installedAt), true);
  assert.equal(localStore.installedAt, installedAt);
});

test('opens the Firefox sidebar synchronously for action and context-menu requests', async () => {
  const actionListeners = [];
  const menuListeners = [];
  const sequence = [];
  let pending;
  let resolveSession;
  globalThis.browser = {
    sidebarAction: {
      open() {
        sequence.push('open');
        return Promise.resolve();
      },
      toggle() {
        sequence.push('toggle');
      }
    }
  };
  globalThis.chrome = {
    runtime: {
      onInstalled: event(),
      onStartup: event(),
      onMessage: event(),
      setUninstallURL() {}
    },
    contextMenus: {
      onClicked: event(menuListeners),
      removeAll: () => Promise.resolve(),
      create() {}
    },
    storage: {
      sync: { get: async () => ({}) },
      local: { get: async () => ({}), set: async () => {} },
      session: {
        set(value) {
          sequence.push('session.set');
          pending = value.zureqPending;
          return new Promise((resolve) => { resolveSession = resolve; });
        }
      },
      onChanged: event()
    },
    alarms: {
      create: async () => {},
      onAlarm: event()
    },
    notifications: {
      create: async () => {},
      clear: async () => {},
      onClicked: event()
    },
    action: {
      onClicked: event(actionListeners),
      setBadgeText: async () => {},
      setBadgeBackgroundColor: async () => {}
    }
  };

  try {
    await import(`../background.js?firefox-sidebar=${Date.now()}`);
    assert.equal(actionListeners.length, 1);
    actionListeners[0]();
    assert.equal(sequence[0], 'toggle');

    const menuPromise = menuListeners[0](
      { menuItemId: 'zureq-search', selectionText: '  headphones  ' },
      { id: 42 }
    );
    assert.deepEqual(sequence.slice(1), ['open', 'session.set']);
    assert.equal(pending.query, 'headphones');
    assert.equal(pending.tabId, 42);
    assert.equal(pending.mode, 'search');
    assert.equal(Number.isFinite(pending.createdAt), true);
    resolveSession();
    await menuPromise;
  } finally {
    resolveSession?.();
    delete globalThis.chrome;
    delete globalThis.browser;
  }
});

test('opens the side panel and saves a pending search from omnibox input', async () => {
  const omniboxListeners = [];
  const suggestions = [];
  const opened = [];
  const saved = [];
  globalThis.chrome = {
    runtime: {
      onInstalled: event(),
      onStartup: event(),
      onMessage: event(),
      setUninstallURL() {}
    },
    tabs: {
      query: async () => [{ id: 77 }]
    },
    contextMenus: {
      onClicked: event(),
      removeAll: () => Promise.resolve(),
      create() {}
    },
    sidePanel: {
      setPanelBehavior: () => Promise.resolve(),
      open: async (options) => { opened.push(options); }
    },
    omnibox: {
      setDefaultSuggestion: (suggestion) => { suggestions.push(suggestion); },
      onInputEntered: event(omniboxListeners)
    },
    storage: {
      sync: { get: async () => ({}) },
      local: { get: async () => ({}), set: async () => {} },
      session: { set: async (value) => { saved.push(value.zureqPending); } },
      onChanged: event()
    },
    alarms: { create: async () => {}, onAlarm: event() },
    notifications: { create: async () => {}, clear: async () => {}, onClicked: event() },
    action: { onClicked: event(), setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} }
  };

  try {
    await import(`../background.js?omnibox=${Date.now()}`);
    assert.deepEqual(suggestions, [{ description: 'Search ZUREQ for <match>%s</match>' }]);
    assert.equal(omniboxListeners.length, 1);

    await omniboxListeners[0]('   ');
    assert.deepEqual(opened, []);
    assert.deepEqual(saved, []);

    await omniboxListeners[0]('  coffee beans  ');
    assert.deepEqual(opened, [{ tabId: 77 }]);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].query, 'coffee beans');
    assert.equal(saved[0].tabId, 77);
    assert.equal(saved[0].mode, 'search');

    delete globalThis.chrome.sidePanel.open;
    await omniboxListeners[0]('desk lamp');
    assert.equal(saved.length, 2);
    assert.equal(saved[1].query, 'desk lamp');
  } finally {
    delete globalThis.chrome;
    delete globalThis.browser;
  }
});
