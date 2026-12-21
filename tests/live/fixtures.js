const { test: base, expect, chromium } = require('@playwright/test')
const fs = require('fs')
const path = require('path')
const { buildFolder } = require('../build/builds')

// The extension in Chromium, against the real site and the real VPN servers.
// The build is the one build.setup.js makes at the start of the run.

const pathToExtension = buildFolder('live')

const test = base.extend({
  context: async ({ headless }, use) => {
    if (!fs.existsSync(path.join(pathToExtension, 'manifest.json'))) {
      throw new Error(
        `There is no build of the extension in ${pathToExtension}. ` +
          'Run these tests with: yarn test:live'
      )
    }

    const context = await chromium.launchPersistentContext('', {
      // The bundled Chromium: headless needs this channel for an extension.
      channel: 'chromium',
      headless,
      permissions: ['geolocation'],
      geolocation: { latitude: 1, longitude: 1 },
      // The tests look for the English texts. On Linux the language of the
      // system wins over --lang.
      env: { ...process.env, LANGUAGE: 'en_US' },
      args: [
        `--disable-extensions-except=${pathToExtension}`,
        `--load-extension=${pathToExtension}`,
        '--lang=en-US',
      ],
    })
    await use(context)
    await context.close()
  },

  // The background service worker of the extension.
  background: async ({ context }, use) => {
    let [background] = context.serviceWorkers()
    if (!background) background = await context.waitForEvent('serviceworker')
    await use(background)
  },

  extensionId: async ({ background }, use) => {
    await use(background.url().split('/')[2])
  },
})

module.exports = { test, expect }
