const { test, expect } = require('@playwright/test')
const fs = require('fs')
const path = require('path')
const { buildFolder } = require('../build/builds')
const bundledLocations = require('../../src/utils/freeLocations').default

// The popup of the Firefox build. Playwright cannot load an extension into
// Firefox, so the popup is opened here as a plain web page (in Chromium) with
// a stand-in for the browser API. That is enough to see that the Firefox
// build of the popup runs and takes the Firefox side of the code. The request
// handler that does the routing in Firefox is tested in ../unit.

const build = buildFolder('firefox')
const POPUP = 'https://popup.test/popup.html'
const [firstLocation] = Object.values(bundledLocations)

const types = {
  html: 'text/html',
  js: 'text/javascript',
  json: 'application/json',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
}

// Runs in the page before the popup: `chrome` and `browser` with a storage
// in memory. What the popup does with the API is kept in chrome.calls.
const browserApi = ({ messages, manifest, stored }) => {
  const store = { ...stored }
  const listeners = []
  const calls = { proxySettings: [], webRtcPolicy: [], badge: [] }

  const answer = (value, callback) => {
    const later = Promise.resolve(value)
    return callback ? void later.then(callback) : later
  }
  const changed = (changes) =>
    listeners.forEach((listener) => listener(changes, 'local'))

  window.chrome = window.browser = {
    store,
    calls,
    i18n: {
      getUILanguage: () => 'en-US',
      getMessage: (key) => messages[key]?.message || '',
    },
    runtime: {
      id: 'popup',
      getManifest: () => manifest,
      getURL: (file) => `/${file}`,
    },
    storage: {
      onChanged: {
        addListener: (listener) => listeners.push(listener),
        removeListener: (listener) =>
          listeners.splice(listeners.indexOf(listener), 1),
      },
      local: {
        get: (keys, callback) => {
          const names = keys == null ? Object.keys(store) : [].concat(keys)
          const found = {}
          for (const name of names) {
            if (name in store) found[name] = store[name]
          }
          return answer(found, callback)
        },
        set: (items, callback) => {
          const changes = {}
          for (const [name, value] of Object.entries(items)) {
            changes[name] = { oldValue: store[name], newValue: value }
            store[name] = value
          }
          changed(changes)
          return answer(undefined, callback)
        },
        remove: (keys, callback) => {
          const changes = {}
          for (const name of [].concat(keys)) {
            if (name in store) changes[name] = { oldValue: store[name] }
            delete store[name]
          }
          changed(changes)
          return answer(undefined, callback)
        },
      },
    },
    action: {
      setBadgeText: ({ text }) => void calls.badge.push(text),
      setBadgeTextColor: () => {},
      setBadgeBackgroundColor: () => {},
    },
    privacy: {
      network: {
        webRTCIPHandlingPolicy: {
          set: ({ value }) => void calls.webRtcPolicy.push(value),
        },
      },
    },
    // Chrome's way of setting a proxy. The Firefox build must not use it.
    proxy: {
      settings: {
        get: async () => void calls.proxySettings.push('get'),
        set: async () => void calls.proxySettings.push('set'),
      },
    },
  }
}

// Opens the popup with `stored` in its storage.
const openPopup = async (page, stored = {}) => {
  // For every page: the reviews open in a new one.
  await page.context().route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.hostname !== 'popup.test') {
      // The API, the connection check and the servers Automatic times.
      return route.fulfill({ json: {} })
    }

    const file = path.join(build, url.pathname)
    if (!fs.existsSync(file)) return route.fulfill({ status: 404 })
    return route.fulfill({
      body: fs.readFileSync(file),
      contentType:
        types[path.extname(file).slice(1)] || 'application/octet-stream',
    })
  })

  await page.addInitScript(browserApi, {
    messages: JSON.parse(
      fs.readFileSync(path.join(build, '_locales/en/messages.json'), 'utf8')
    ),
    manifest: JSON.parse(
      fs.readFileSync(path.join(build, 'manifest.json'), 'utf8')
    ),
    stored,
  })
  await page.setViewportSize({ width: 375, height: 600 })
  await page.goto(POPUP)
}

const choseFree = {
  upgradeOptionPickedAt: Date.now(),
  automaticLocation: false,
}
const stored = (page) => page.evaluate(() => chrome.store)
const calls = (page) => page.evaluate(() => chrome.calls)

test('opens on the plan page, and Continue Free leads to the main page', async ({
  page,
}) => {
  await openPopup(page)

  await expect(page.getByText('Choose Your Plan')).toBeVisible()
  await page.locator('#continueFreeButton').click()

  await expect(page.getByText('Disconnected', { exact: true })).toBeVisible()
  await expect(page.locator('#upgradeLink')).toBeVisible()
})

test('connecting saves the order of the servers and leaves proxy settings alone', async ({
  page,
}) => {
  await openPopup(page, choseFree)

  await page.locator('#proxyToggle').click()
  await expect(page.getByText('Connected', { exact: true })).toBeVisible()

  const { isConnected, currentLocation, proxyHostOrder } = await stored(page)
  expect(isConnected).toBe(true)
  expect(currentLocation).toBe(firstLocation.cityCode)
  expect(proxyHostOrder.cityCode).toBe(firstLocation.cityCode)
  expect([...proxyHostOrder.hostnames].sort()).toEqual(
    firstLocation.hosts.map((host) => host.hostname).sort()
  )

  const { proxySettings, badge } = await calls(page)
  expect(proxySettings).toEqual([])
  expect(badge.at(-1)).toBe(firstLocation.countryCode.slice(0, 2).toUpperCase())
})

test('disconnecting clears the state, again without proxy settings', async ({
  page,
}) => {
  await openPopup(page, choseFree)
  await page.locator('#proxyToggle').click()
  await expect(page.getByText('Connected', { exact: true })).toBeVisible()

  await page.locator('#proxyToggle').click()

  await expect(page.getByText('Disconnected', { exact: true })).toBeVisible()
  expect((await stored(page)).isConnected).toBe(false)
  const { proxySettings, badge } = await calls(page)
  expect(proxySettings).toEqual([])
  expect(badge.at(-1)).toBe('')
})

test('Disable WebRTC sets the policy Firefox knows', async ({ page }) => {
  await openPopup(page, choseFree)
  await page.locator('#optionsPageButton').click()
  await page.locator('#settingsPageButton').click()

  await page.locator('#disableWebRtcToggle').click()
  await page.locator('#disableWebRtcToggle').click()

  expect((await calls(page)).webRtcPolicy).toEqual(['proxy_only', 'default'])
})

test('a language picked from the dropdown changes the texts', async ({
  page,
}) => {
  await openPopup(page, choseFree)
  await page.locator('#optionsPageButton').click()
  await page.locator('#settingsPageButton').click()

  await page.locator('#languageSelect').selectOption('de')

  await expect(page.getByLabel('Sprache')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  expect((await stored(page)).language).toBe('de')
})

test('the rating question leads to the Firefox add-ons site', async ({
  page,
  context,
}) => {
  await openPopup(page, { ...choseFree, installDate: 1 })

  const [reviews] = await Promise.all([
    context.waitForEvent('page'),
    page.locator('#ratingYesButton').click(),
  ])

  expect(reviews.url()).toBe(
    'https://addons.mozilla.org/firefox/addon/1vpn/reviews?hl=en-US'
  )
})
