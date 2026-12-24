const fs = require('fs')
const path = require('path')
const { test, expect, SRC, fakeChrome, load } = require('./support')

// The data the code depends on: translations, flags, the bundled location
// list and the manifests. A location without a flag or a name is a blank row
// in the popup, and a missing translation is blank text.
//
// Most tests here collect everything that is wrong, one line each, and expect
// that list to be empty: a failure then shows every problem at once.

const readJson = (file) =>
  JSON.parse(fs.readFileSync(path.join(SRC, file), 'utf8'))

// A folder without texts is not a locale yet, and the build leaves it out.
const localeNames = fs
  .readdirSync(path.join(SRC, '_locales'))
  .filter((name) =>
    fs.existsSync(path.join(SRC, '_locales', name, 'messages.json'))
  )
const locales = Object.fromEntries(
  localeNames.map((name) => [name, readJson(`_locales/${name}/messages.json`)])
)
const english = Object.keys(locales.en)

// The store listing is translated into every language. The popup is
// translated into some: those have more than the two listing texts.
const listingKeys = ['extName', 'extDesc']
const translated = localeNames.filter(
  (name) => Object.keys(locales[name]).length > listingKeys.length
)

const { localeMessageKeys } = load('utils/constants', fakeChrome())
const { languages } = load('utils/languages', fakeChrome())
const flags = load('utils/flags', fakeChrome()).default

// src/utils/freeLocations.js as it is on disk. `load` puts a stand-in in its
// place, so that is taken out first.
const bundledLocationsFile = path.join(SRC, 'utils/freeLocations.js')
delete require.cache[bundledLocationsFile]
const bundledLocations = require(bundledLocationsFile).default

test.describe('translations', () => {
  test('English is the default language and has every text the popup asks for', () => {
    expect(readJson('manifest/base.json').default_locale).toBe('en')
    expect(localeMessageKeys.filter((key) => !english.includes(key))).toEqual(
      []
    )
  })

  test('the popup asks for every English text, and for none twice', () => {
    expect(
      english.filter(
        (key) => !localeMessageKeys.includes(key) && !listingKeys.includes(key)
      )
    ).toEqual([])
    expect(
      localeMessageKeys.filter(
        (key, index) => localeMessageKeys.indexOf(key) !== index
      )
    ).toEqual([])
  })

  test('the popup is translated into more than English', () => {
    expect(translated).toContain('en')
    expect(translated.length).toBeGreaterThan(1)
  })

  test('a language the popup is translated into has every text, and no other', () => {
    const problems = []
    for (const name of translated) {
      const keys = Object.keys(locales[name])
      const missing = english.filter((key) => !keys.includes(key))
      const unknown = keys.filter((key) => !english.includes(key))
      if (missing.length)
        problems.push(`${name}: missing ${missing.join(', ')}`)
      if (unknown.length)
        problems.push(`${name}: not in English ${unknown.join(', ')}`)
    }

    expect(problems).toEqual([])
  })

  test('the language dropdown offers the languages the popup is translated into, Spanish and Portuguese once each', () => {
    const variants = ['es_419', 'pt_BR']
    expect(Object.keys(languages).sort()).toEqual(
      translated.filter((name) => !variants.includes(name)).sort()
    )

    const names = Object.values(languages)
    expect(names.filter((name) => !name.trim())).toEqual([])
    expect(
      names.filter((name, index) => names.indexOf(name) !== index)
    ).toEqual([])
  })

  test('every language has the name and description for the store listing', () => {
    const problems = []
    for (const name of localeNames) {
      for (const key of listingKeys) {
        if (!locales[name][key]) problems.push(`${name}: no ${key}`)
      }
    }

    expect(problems).toEqual([])
  })

  test('the name and description fit the store listing', () => {
    // Limits of the Chrome Web Store, in characters.
    const limits = { extName: 45, extDesc: 132 }
    const problems = []
    for (const name of localeNames) {
      for (const [key, limit] of Object.entries(limits)) {
        const length = [...(locales[name][key]?.message || '')].length
        if (length > limit) problems.push(`${name}: ${key} is ${length} long`)
      }
    }

    expect(problems).toEqual([])
  })

  test('no text is empty', () => {
    const problems = []
    for (const name of localeNames) {
      for (const [key, entry] of Object.entries(locales[name])) {
        if (typeof entry.message !== 'string' || !entry.message.trim()) {
          problems.push(`${name}: ${key}`)
        }
      }
    }

    expect(problems).toEqual([])
  })

  test('the price text has a place for the price in every language', () => {
    expect(
      translated.filter(
        (name) => !locales[name].pricePerMonth.message.includes('{price}')
      )
    ).toEqual([])
  })
})

test.describe('flags', () => {
  test('every flag is a file in src/assets/flags', () => {
    expect(Object.keys(flags).length).toBeGreaterThan(0)

    const problems = []
    for (const [cityCode, file] of Object.entries(flags)) {
      const inFolder =
        typeof file === 'string' &&
        path.dirname(file) === path.join(SRC, 'assets/flags')
      if (!inFolder || !fs.existsSync(file)) problems.push(cityCode)
    }

    expect(problems).toEqual([])
  })

  test('every city with a flag has a name in the popup', () => {
    expect(
      Object.keys(flags).filter((cityCode) => !english.includes(cityCode))
    ).toEqual([])
  })

  test('no flag file is left unused', () => {
    const used = new Set(
      Object.values(flags).map((file) => path.basename(file))
    )
    const files = fs.readdirSync(path.join(SRC, 'assets/flags'))

    expect(files.filter((file) => !used.has(file))).toEqual([])
  })
})

test.describe('the bundled location list', () => {
  const all = Object.entries(bundledLocations)

  test('has locations, and a free user can connect to the first', () => {
    expect(all.length).toBeGreaterThan(0)
    // The popup starts on the first location of the list.
    const [, first] = all[0]
    expect(first.hosts?.length).toBeGreaterThan(0)
  })

  test('every location has a flag, a city name and a country name', () => {
    const problems = []
    for (const [key, location] of all) {
      if (location.cityCode !== key) problems.push(`${key}: city code differs`)
      if (!flags[location.cityCode]) problems.push(`${key}: no flag`)
      if (!english.includes(location.cityCode)) {
        problems.push(`${key}: no text for the city`)
      }
      if (!english.includes(location.countryCode)) {
        problems.push(`${key}: no text for country ${location.countryCode}`)
      }
      // The list in the popup is sorted on these.
      if (!location.city || !location.country) {
        problems.push(`${key}: no city or country to sort on`)
      }
    }

    expect(problems).toEqual([])
  })

  test('every location has servers, or is marked as needing a paid plan', () => {
    const problems = []
    for (const [key, location] of all) {
      const hasServers = Array.isArray(location.hosts) && location.hosts.length
      if (location.isPremium ? hasServers : !hasServers) problems.push(key)
    }

    expect(problems).toEqual([])
  })

  test('a location with servers names each one once and knows where it is', () => {
    const problems = []
    for (const [key, location] of all) {
      if (!location.hosts) continue

      const hostnames = location.hosts.map((host) => host.hostname)
      if (new Set(hostnames).size !== hostnames.length) {
        problems.push(`${key}: a server is listed twice`)
      }
      for (const host of location.hosts) {
        if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host.hostname || '')) {
          problems.push(`${key}: server name ${host.hostname}`)
        }
        if (host.port !== undefined && !Number.isInteger(host.port)) {
          problems.push(`${key}: port ${host.port}`)
        }
      }
      // For location spoofing.
      if (
        typeof location.latitude !== 'number' ||
        typeof location.longitude !== 'number'
      ) {
        problems.push(`${key}: no latitude and longitude`)
      }
    }

    expect(problems).toEqual([])
  })
})

test.describe('manifests', () => {
  const base = readJson('manifest/base.json')
  const chrome = readJson('manifest/chrome.json')
  const firefox = readJson('manifest/firefox.json')

  test('the name and description come from the translations', () => {
    expect(base.name).toBe('__MSG_extName__')
    expect(base.description).toBe('__MSG_extDesc__')
  })

  test('the version is three numbers', () => {
    expect(base.version).toMatch(/^\d+\.\d+\.\d+$/)
  })

  test('the popup, the icon and the background script are the files the build makes', () => {
    expect(base.manifest_version).toBe(3)
    expect(base.action.default_popup).toBe('popup.html')
    expect(base.icons).toEqual({ 128: 'icon128.png' })
    expect(fs.existsSync(path.join(SRC, 'assets/icon128.png'))).toBe(true)
    expect(chrome.background.service_worker).toBe('background.bundle.js')
    expect(firefox.background.scripts).toEqual(['background.bundle.js'])
  })

  test('every browser API the code calls is asked for', () => {
    // proxy, storage: the connection. webRequest: the proxy password.
    // privacy: WebRTC. alarms: the session refresh. scripting and
    // webNavigation: location spoofing.
    for (const permission of [
      'proxy',
      'storage',
      'webRequest',
      'privacy',
      'alarms',
      'scripting',
      'webNavigation',
    ]) {
      expect(base.permissions, permission).toContain(permission)
    }
    expect(base.host_permissions).toEqual(['<all_urls>'])
    // Chrome: answering the proxy password, and switching off an extension
    // that holds the proxy.
    expect(chrome.permissions).toEqual(['webRequestAuthProvider', 'management'])
    expect(firefox.permissions).toEqual(['webRequestBlocking'])
  })

  test('the Firefox build has an add-on id', () => {
    expect(firefox.browser_specific_settings.gecko.id).toBeTruthy()
  })

  test('the Firefox build declares that it collects no data', () => {
    // Shown to the user at install. The privacy policy of the site says the
    // same: no traffic, addresses or browsing history are collected.
    expect(
      firefox.browser_specific_settings.gecko.data_collection_permissions
    ).toEqual({ required: ['none'] })
  })

  test('the Firefox build is offered on Android too', () => {
    // Without this key an add-on is only made available on desktop Firefox.
    expect(firefox.browser_specific_settings.gecko_android).toEqual({})
  })

  test('the Firefox build asks for a Firefox that can run it', () => {
    // 127 gives a Manifest V3 extension its site access at install, and 128
    // lets location spoofing run in the page's own world.
    const [major] = firefox.browser_specific_settings.gecko.strict_min_version
      .split('.')
      .map(Number)

    expect(major).toBeGreaterThanOrEqual(128)
  })
})
