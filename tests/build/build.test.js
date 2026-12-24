const { test, expect } = require('@playwright/test')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { build } = require('./builds')
const { fakeChrome } = require('../unit/support')

// Builds the extension for each browser, like `yarn build-chrome` and its
// siblings but without fetching the server list or making a zip, and checks
// what comes out. The browser tests in ../e2e use the Chrome build made here,
// which is why that one gets the locations of ../e2e/locations.js.

const SRC = path.join(__dirname, '../../src')

const readJson = (...parts) =>
  JSON.parse(fs.readFileSync(path.join(...parts), 'utf8'))

const base = readJson(SRC, 'manifest/base.json')
// A folder without texts is not a locale yet, and the build leaves it out.
const localeNames = fs
  .readdirSync(path.join(SRC, '_locales'))
  .filter((name) =>
    fs.existsSync(path.join(SRC, '_locales', name, 'messages.json'))
  )

const expected = {
  chrome: {
    locations: path.join(__dirname, '../e2e/locations.js'),
    permissions: ['webRequestAuthProvider', 'management'],
    background: { service_worker: 'background.bundle.js', type: 'module' },
    reviews: 'chromewebstore.google.com/detail/',
    proxyPassword: 'asyncBlocking',
  },
  firefox: {
    permissions: ['webRequestBlocking'],
    background: { scripts: ['background.bundle.js'], type: 'module' },
    reviews: 'addons.mozilla.org/firefox/addon/',
    proxyPassword: 'blocking',
  },
  edge: {
    permissions: ['webRequestAuthProvider', 'management'],
    background: { service_worker: 'background.bundle.js', type: 'module' },
    reviews: 'microsoftedge.microsoft.com/addons/detail/',
    proxyPassword: 'asyncBlocking',
  },
}

for (const [browser, its] of Object.entries(expected)) {
  test.describe(`the ${browser} build`, () => {
    // One build, then its tests one after the other.
    test.describe.configure({ mode: 'default' })

    let folder
    const read = (file) => fs.readFileSync(path.join(folder, file), 'utf8')

    test.beforeAll(async () => {
      folder = await build(browser, its.locations)
    })

    test('has every file the manifest and the pages point to', () => {
      const manifest = readJson(folder, 'manifest.json')
      const files = [
        manifest.action.default_popup,
        'install.html',
        ...Object.values(manifest.icons),
        manifest.background.service_worker,
        ...(manifest.background.scripts || []),
        `_locales/${manifest.default_locale}/messages.json`,
      ].filter(Boolean)

      // The scripts, fonts and video the two pages load.
      for (const page of ['popup.html', 'install.html']) {
        for (const [, file] of read(page).matchAll(/src="\/([^"]+)"/g)) {
          files.push(file)
        }
      }
      expect(files).toContain('popup.bundle.js')
      expect(files).toContain('install.bundle.js')

      expect(
        files.filter((file) => !fs.existsSync(path.join(folder, file)))
      ).toEqual([])
    })

    test('has the manifest for this browser', () => {
      const manifest = readJson(folder, 'manifest.json')

      expect(manifest.manifest_version).toBe(3)
      expect(manifest.version).toBe(base.version)
      expect(manifest.permissions).toEqual([
        ...base.permissions,
        ...its.permissions,
      ])
      expect(manifest.host_permissions).toEqual(['<all_urls>'])
      expect(manifest.background).toEqual(its.background)

      // The Edge store wants a name of its own.
      expect(manifest.name).toBe(browser === 'edge' ? 'VPN' : '__MSG_extName__')
      expect(manifest.short_name).toBe(
        browser === 'edge' ? '1VPN' : base.short_name
      )
      expect(manifest.description).toBe('__MSG_extDesc__')

      // Only Firefox needs an add-on id, and Chrome warns about the key.
      expect(Boolean(manifest.browser_specific_settings?.gecko?.id)).toBe(
        browser === 'firefox'
      )
    })

    test('has every translation', () => {
      expect(fs.readdirSync(path.join(folder, '_locales')).sort()).toEqual(
        [...localeNames].sort()
      )

      const changed = []
      for (const name of localeNames) {
        const source = readJson(SRC, '_locales', name, 'messages.json')
        const built = readJson(folder, '_locales', name, 'messages.json')

        // The Edge store wants the name of the product in the description.
        if (browser === 'edge') {
          source.extDesc.message = `1VPN - ${source.extDesc.message}`
        }
        if (JSON.stringify(built) !== JSON.stringify(source)) changed.push(name)
      }

      expect(changed).toEqual([])
    })

    test('the background script starts, and answers proxies the way this browser wants', async () => {
      const chrome = fakeChrome()

      vm.runInNewContext(read('background.bundle.js'), {
        chrome,
        browser: chrome,
        console,
        fetch: async () => ({ ok: true, json: async () => ({}) }),
        setTimeout,
        clearTimeout,
        URL,
        AbortController,
        AbortSignal,
      })

      await expect
        .poll(() => chrome.createdAlarms)
        .toEqual({ fetchUserData: { periodInMinutes: 360 } })
      expect(chrome.runtime.onInstalled.listeners).toHaveLength(1)
      expect(chrome.webRequest.onAuthRequired.options).toEqual([
        { urls: ['<all_urls>'] },
        [its.proxyPassword],
      ])

      // Firefox asks the extension about every request. The others get a PAC
      // script, and the extension watches who controls the proxy setting.
      const isFirefox = browser === 'firefox'
      expect(chrome.proxy.onRequest.listeners).toHaveLength(isFirefox ? 1 : 0)
      expect(chrome.proxy.settings.onChange.listeners).toHaveLength(
        isFirefox ? 0 : 1
      )
    })

    test('the popup links to the reviews in the store of this browser', () => {
      expect(read('popup.bundle.js')).toContain(its.reviews)
    })
  })
}
