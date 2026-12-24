const { test: base, expect } = require('@playwright/test')
const path = require('path')
const Module = require('module')

// Shared by the tests in this folder. They run the code of src/ in Node, in
// the test process, against a fake `chrome` API and a fake `fetch`: no browser
// is started. Playwright cannot load an extension into Firefox, so this is
// also how the Firefox side of the code is tested.

const SRC = path.join(__dirname, '../../src')

// The source imports from the src folder ('utils/constants'), which .babelrc
// sets up for the build. Files of src/ loaded here get the same.
const resolveFilename = Module._resolveFilename
Module._resolveFilename = function (request, parent, ...rest) {
  const fromSrc = parent?.filename?.startsWith(SRC)
  if (fromSrc && /^(utils|assets|hooks|context|pages)\//.test(request)) {
    request = path.join(SRC, request)
  }
  return resolveFilename.call(this, request, parent, ...rest)
}

// An imported image is the path of its file.
Module._extensions['.svg'] = (module, filename) => {
  module.exports = filename
}

// Stands in for src/utils/freeLocations.js, which every build rewrites from
// the API: two locations with servers and one that needs a paid plan.
const locations = {
  ams: {
    city: 'Amsterdam',
    cityCode: 'ams',
    country: 'Netherlands',
    countryCode: 'nl',
    latitude: 52.3891,
    longitude: 4.9302,
    hosts: [
      { hostname: 'ams-1.example' },
      { hostname: 'ams-2.example' },
      { hostname: 'ams-3.example' },
      { hostname: 'ams-4.example' },
      { hostname: 'ams-5.example', port: 8443 },
    ],
  },
  sgp: {
    city: 'Singapore',
    cityCode: 'sgp',
    country: 'Singapore',
    countryCode: 'sg',
    latitude: 1.314,
    longitude: 103.6831,
    hosts: [{ hostname: 'sgp-1.example' }],
  },
  nrt: {
    city: 'Tokyo',
    cityCode: 'nrt',
    country: 'Japan',
    countryCode: 'jp',
    isPremium: true,
  },
}

// What the API sends a paying user: servers for every location.
const premiumLocations = {
  ...locations,
  nrt: {
    city: 'Tokyo',
    cityCode: 'nrt',
    country: 'Japan',
    countryCode: 'jp',
    latitude: 35.6895,
    longitude: 139.6917,
    hosts: [{ hostname: 'nrt-1.example' }, { hostname: 'nrt-2.example' }],
  },
}

// A chrome.* event: `fire` calls the listeners and returns what they return,
// `options` holds what was passed to addListener after the listener.
const event = () => {
  const listeners = []
  return {
    listeners,
    options: [],
    addListener(listener, ...options) {
      listeners.push(listener)
      this.options = options
    },
    removeListener(listener) {
      const index = listeners.indexOf(listener)
      if (index !== -1) listeners.splice(index, 1)
    },
    fire: (...args) => listeners.map((listener) => listener(...args)),
  }
}

// The part of the `chrome` API the extension uses. Next to the API it holds
// what the tests look at:
//   store            the local storage
//   proxySettings    every chrome.proxy.settings.set, oldest first; a
//                    chrome.proxy.settings.clear is in it as { cleared: true }
//   levelOfControl   who controls the proxy, as chrome.proxy.settings.get says
//   badge            the badge on the toolbar icon
//   browserTexts     what chrome.i18n.getMessage answers, by key
//   openedTabs, createdAlarms, keptAlarms, uninstallUrl, injectedScripts
const fakeChrome = (stored = {}, { language = 'en' } = {}) => {
  const store = structuredClone(stored)
  const onChanged = event()

  // Like the real API: answers later, through the callback or a promise.
  const answer = (value, callback) => {
    const later = Promise.resolve(value)
    return callback ? void later.then(callback) : later
  }

  const chrome = {
    store,
    proxySettings: [],
    levelOfControl: 'controlled_by_this_extension',
    badge: {},
    browserTexts: {},
    openedTabs: [],
    createdAlarms: {},
    // Alarms the browser still has from an earlier start of the background.
    keptAlarms: {},
    uninstallUrl: undefined,
    injectedScripts: [],

    i18n: {
      getUILanguage: () => language,
      getMessage: (key) => chrome.browserTexts[key] || '',
    },
    action: {
      setBadgeText: ({ text }) => void (chrome.badge.text = text),
      setBadgeTextColor: ({ color }) => void (chrome.badge.textColor = color),
      setBadgeBackgroundColor: ({ color }) =>
        void (chrome.badge.backgroundColor = color),
    },
    storage: {
      onChanged,
      local: {
        get: (keys, callback) => {
          const names = keys == null ? Object.keys(store) : [].concat(keys)
          const found = {}
          for (const name of names) {
            if (name in store) found[name] = structuredClone(store[name])
          }
          return answer(found, callback)
        },
        set: (items, callback) => {
          const changes = {}
          for (const [name, value] of Object.entries(items)) {
            changes[name] = { oldValue: store[name], newValue: value }
            store[name] = structuredClone(value)
          }
          onChanged.fire(changes, 'local')
          return answer(undefined, callback)
        },
        remove: (keys, callback) => {
          const changes = {}
          for (const name of [].concat(keys)) {
            if (name in store) changes[name] = { oldValue: store[name] }
            delete store[name]
          }
          onChanged.fire(changes, 'local')
          return answer(undefined, callback)
        },
      },
    },
    proxy: {
      onRequest: event(),
      settings: {
        onChange: event(),
        get: async () => ({ levelOfControl: chrome.levelOfControl }),
        set: async (details) => void chrome.proxySettings.push(details),
        clear: async (details) =>
          void chrome.proxySettings.push({ cleared: true, ...details }),
      },
    },
    runtime: {
      id: 'this-extension',
      onInstalled: event(),
      onStartup: event(),
      getURL: (file) => `chrome-extension://this-extension/${file}`,
      setUninstallURL: (url) => void (chrome.uninstallUrl = url),
    },
    tabs: { create: (details) => void chrome.openedTabs.push(details) },
    alarms: {
      onAlarm: event(),
      create: (name, info) => void (chrome.createdAlarms[name] = info),
      get: (name, callback) =>
        answer(
          chrome.keptAlarms[name] ||
            (chrome.createdAlarms[name] && {
              name,
              ...chrome.createdAlarms[name],
            }),
          callback
        ),
    },
    webRequest: { onAuthRequired: event() },
    webNavigation: { onCommitted: event() },
    scripting: {
      executeScript: (details) => void chrome.injectedScripts.push(details),
    },
  }

  return chrome
}

// Loads a file of src/ as the build for `browser` would, with `chrome` as its
// API. constants.js reads the browser when it loads, so the whole of src/ is
// loaded again, with `locations` above as the bundled location list.
const load = (file, chrome, browser = 'chrome') => {
  process.env.BROWSER = browser
  global.chrome = chrome
  if (browser === 'firefox') global.browser = chrome

  for (const cached of Object.keys(require.cache)) {
    if (cached.startsWith(SRC)) delete require.cache[cached]
  }

  const bundled = new Module(path.join(SRC, 'utils/freeLocations.js'))
  bundled.filename = bundled.id
  bundled.loaded = true
  bundled.exports = { __esModule: true, default: locations }
  require.cache[bundled.id] = bundled

  return require(path.join(SRC, file))
}

// Replaces `fetch`. `answer(url, options)` gives `{ status, body }` (200 and
// {} when left out), or throws as for a host that cannot be reached. Returns
// the list every request is added to.
const stubFetch = (answer = () => ({})) => {
  const requests = []
  global.fetch = async (url, options = {}) => {
    requests.push({ url, ...options })
    const { status = 200, body = {} } = (await answer(url, options)) || {}
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }
  }
  return requests
}

const unreachable = () => {
  throw new TypeError('Failed to fetch')
}

const realSetTimeout = setTimeout

// For "this did not happen": lets everything the code started finish first.
// The fakes answer at once, so this is short.
const settled = () => new Promise((resolve) => realSetTimeout(resolve, 30))

// expect.poll that looks again quickly.
const eventually = (read) =>
  expect.poll(read, { intervals: [2, 5, 10, 25, 50, 100] })

const test = base.extend({
  // Puts back what a test replaced, keeps the tests off the network, and
  // keeps what the code logs (failed requests, mostly) out of the test report.
  globals: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const { fetch } = global
      const { log, error } = console
      console.log = () => {}
      console.error = () => {}
      // No test reaches the real network: a request needs stubFetch first.
      global.fetch = async (url) => {
        throw new Error(`A test asked for ${url} without stubFetch`)
      }

      await use()

      Object.assign(console, { log, error })
      global.fetch = fetch
      global.setTimeout = realSetTimeout
      delete global.chrome
      delete global.browser
      delete global.document
      delete process.env.BROWSER
    },
    { auto: true },
  ],
})

module.exports = {
  test,
  expect,
  SRC,
  locations,
  premiumLocations,
  fakeChrome,
  load,
  stubFetch,
  unreachable,
  settled,
  eventually,
}
