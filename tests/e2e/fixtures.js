const { test: base, expect, chromium } = require('@playwright/test')
const selfsigned = require('selfsigned')
const fs = require('fs')
const path = require('path')
const { buildFolder } = require('../build/builds')
const { startServer } = require('./server')
const { premiumLocations } = require('./locations')

// The Chrome build of the extension in headless Chromium, with every hostname
// leading to the server of server.js. Each test gets a browser of its own
// with a new profile, so the extension was just installed. The locations in
// that build are the ones of locations.js.
//
// Set with test.use():
//   language   the language of the browser ('en-US')
//   user       what the API says about the user ({}: a visitor)
//   stored     written to the storage of the extension once it is installed
//   otherVpn   also install a second extension that can take the proxy

const extensionPath = buildFolder('chrome')
const otherVpnPath = path.join(__dirname, 'other-vpn')

const test = base.extend({
  language: ['en-US', { option: true }],
  user: [{}, { option: true }],
  stored: [{}, { option: true }],
  otherVpn: [false, { option: true }],

  // The server answers for every hostname with this one certificate, which
  // the browser is told to accept.
  certificate: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const { private: key, cert } = await selfsigned.generate(
        [{ name: 'commonName', value: 'localhost' }],
        { keyType: 'ec' }
      )
      await use({ key, cert })
    },
    { scope: 'worker' },
  ],

  server: async ({ certificate, user }, use) => {
    const server = await startServer(certificate)
    server.user = user
    await use(server)
    await server.close()
  },

  context: async ({ server, language, headless, otherVpn }, use) => {
    if (!fs.existsSync(path.join(extensionPath, 'manifest.json'))) {
      throw new Error(
        `No build of the extension in ${extensionPath}. The "build" tests ` +
          'make it: run these tests without --no-deps.'
      )
    }

    // The extension that is installed last gets the proxy when both ask.
    const extensions = [extensionPath, ...(otherVpn ? [otherVpnPath] : [])]
    const context = await chromium.launchPersistentContext('', {
      // The bundled Chromium: branded Chrome no longer loads an extension
      // from the command line, and headless needs this channel for one.
      channel: 'chromium',
      headless,
      locale: language,
      viewport: { width: 375, height: 600 },
      permissions: ['geolocation'],
      geolocation: { latitude: 1, longitude: 1 },
      // On Linux the language of the system wins over --lang.
      env: { ...process.env, LANGUAGE: language.replace('-', '_') },
      args: [
        `--disable-extensions-except=${extensions.join(',')}`,
        `--load-extension=${extensions.join(',')}`,
        `--host-resolver-rules=MAP * 127.0.0.1:${server.port}`,
        '--ignore-certificate-errors',
        `--lang=${language}`,
      ],
    })
    await use(context)
    await context.close()
  },

  // The background service worker of an installed extension, by its file.
  backgroundWorker: async ({ context }, use) => {
    await use(async (file) => {
      const isIt = (worker) => worker.url().endsWith(`/${file}`)
      return (
        context.serviceWorkers().find(isIt) ||
        context.waitForEvent('serviceworker', isIt)
      )
    })
  },

  // The installed extension: its id, and its `chrome` API to run code with.
  extension: async ({ backgroundWorker, stored }, use) => {
    const worker = await backgroundWorker('background.bundle.js')
    const evaluate = (...args) => worker.evaluate(...args)

    const extension = {
      id: new URL(worker.url()).host,
      evaluate,
      url: (file) => `chrome-extension://${extension.id}/${file}`,
      // The whole storage, or what is stored under one key.
      stored: async (key) => {
        const items = await evaluate(() => chrome.storage.local.get(null))
        return key ? items[key] : items
      },
      store: (items) =>
        evaluate((items) => chrome.storage.local.set(items), items),
      badge: () => evaluate(() => chrome.action.getBadgeText({})),
      // { levelOfControl, value: { mode, pacScript } }
      proxy: () => evaluate(() => chrome.proxy.settings.get({})),
    }

    // The install handler writes to the storage too. Let it finish first.
    await expect.poll(() => extension.stored('installDate')).toBeTruthy()
    await extension.store(stored)

    await use(extension)
  },

  // The second extension, for otherVpn: true.
  otherExtension: async ({ backgroundWorker }, use) => {
    const worker = await backgroundWorker('background.js')
    await use({
      id: new URL(worker.url()).host,
      takeProxy: () =>
        worker.evaluate(() =>
          chrome.proxy.settings.set({
            value: { mode: 'direct' },
            scope: 'regular',
          })
        ),
    })
  },

  // Opens the popup in a tab of the size it has under the toolbar button. A
  // test that has something to set up first (the server, the storage) calls
  // this when it is ready. An error the popup does not catch fails the test.
  openPopup: async ({ context, extension }, use) => {
    const errors = []
    await use(async () => {
      const popup = await context.newPage()
      popup.on('pageerror', (error) => errors.push(error.message))
      await popup.goto(extension.url('popup.html'))
      return popup
    })
    expect(errors, 'errors in the popup').toEqual([])
  },

  // The popup, already open.
  popup: async ({ openPopup }, use) => {
    await use(await openPopup())
  },

  // A tab for websites.
  website: async ({ context }, use) => {
    let page
    let visits = 0
    await use(async (url) => {
      page ||= await context.newPage()
      visits += 1
      await page.goto(`${url}?visit=${visits}`)
      return page
    })
  },

  // Opens a web page and tells how it was reached: 'direct', or the name of
  // the VPN server it came through.
  visit: async ({ website }, use) => {
    await use(async (url) => {
      const page = await website(url)
      return page.locator('#route').textContent()
    })
  },
})

// For `stored`: a user who has chosen to continue with the free plan, so the
// popup opens on its main page instead of the plan page.
const choseFree = { upgradeOptionPickedAt: Date.now() }

// The same user with Automatic off. The popup then starts on the first
// location of the list, Amsterdam.
const manualLocation = { ...choseFree, automaticLocation: false }

// For `user`: what the API says about a logged-in user with a paid plan.
const paidUser = {
  username: 'ada',
  isPremium: true,
  sessionAuthToken: 'token-1',
  locations: Object.values(premiumLocations),
}

// Clicks the toggle and waits for the connection.
const connect = async (popup) => {
  await popup.locator('#proxyToggle').click()
  await expect(popup.getByText('Connected', { exact: true })).toBeVisible()
}

// The username and password for the free servers, as the source has them.
// The file reads the browser API once when it loads.
const freeCredentials = (() => {
  global.chrome = { i18n: { getUILanguage: () => 'en' } }
  try {
    return require('../../src/utils/constants').freeCredentials
  } finally {
    delete global.chrome
  }
})()

module.exports = {
  test,
  expect,
  choseFree,
  manualLocation,
  paidUser,
  freeCredentials,
  connect,
}
