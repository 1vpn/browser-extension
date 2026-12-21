const {
  test,
  expect,
  premiumLocations,
  fakeChrome,
  load,
  eventually,
} = require('./support')

// The small files of src/utils: the badge, the text direction and the
// addresses that differ from one browser to the next.

test.describe('setBadge', () => {
  const badgeFor = async (stored) => {
    const chrome = fakeChrome(stored)
    load('utils/setBadge', chrome).default()
    await eventually(() => chrome.badge.text).toBeDefined()
    return chrome.badge
  }

  test('shows the country of the location while connected, in green', async () => {
    expect(
      await badgeFor({ isConnected: true, currentLocation: 'sgp' })
    ).toEqual({ text: 'SG', textColor: '#fff', backgroundColor: '#22c774' })
  })

  test('takes the country from the locations of a paying user', async () => {
    const badge = await badgeFor({
      isConnected: true,
      currentLocation: 'nrt',
      locations: premiumLocations,
    })

    expect(badge.text).toBe('JP')
  })

  test('shows two letters for a country code with a region in it', async () => {
    const badge = await badgeFor({
      isConnected: true,
      currentLocation: 'lax',
      locations: { lax: { cityCode: 'lax', countryCode: 'usw' } },
    })

    expect(badge.text).toBe('US')
  })

  for (const [name, stored] of [
    ['disconnected', { isConnected: false, currentLocation: 'sgp' }],
    ['no location is chosen', { isConnected: true }],
    [
      'the location is not in the list',
      { isConnected: true, currentLocation: 'xxx' },
    ],
  ]) {
    test(`is empty when ${name}`, async () => {
      expect(await badgeFor(stored)).toEqual({ text: '' })
    })
  }
})

test.describe('text direction', () => {
  test('Arabic and Persian read from right to left', () => {
    const { isRtlLanguage } = load('utils/direction', fakeChrome())

    for (const language of ['ar', 'ar-EG', 'fa', 'fa-IR']) {
      expect(isRtlLanguage(language), language).toBe(true)
    }
    for (const language of ['en', 'en-US', 'de', 'ru', 'zh-CN', 'ja', '']) {
      expect(isRtlLanguage(language), language).toBe(false)
    }
    expect(isRtlLanguage()).toBe(false)
  })

  for (const [language, expected] of [
    ['ar', { lang: 'ar', dir: 'rtl' }],
    ['fa-IR', { lang: 'fa-IR', dir: 'rtl' }],
    ['en-US', { lang: 'en-US', dir: 'ltr' }],
    ['', { lang: 'en', dir: 'ltr' }],
  ]) {
    test(`the page of a browser in "${language}" gets lang="${expected.lang}" and dir="${expected.dir}"`, () => {
      const chrome = fakeChrome({}, { language })
      const { applyDocumentDirection } = load('utils/direction', chrome)
      global.document = { documentElement: {} }

      applyDocumentDirection()

      expect(global.document.documentElement).toEqual(expected)
    })
  }

  for (const [chosen, expected] of [
    ['fa', { lang: 'fa', dir: 'rtl' }],
    ['de', { lang: 'de', dir: 'ltr' }],
    ['pt_PT', { lang: 'pt-PT', dir: 'ltr' }],
  ]) {
    test(`with "${chosen}" chosen the page gets lang="${expected.lang}" and dir="${expected.dir}", whatever the browser is in`, () => {
      const chrome = fakeChrome({}, { language: 'ar' })
      const { applyDocumentDirection } = load('utils/direction', chrome)
      global.document = { documentElement: {} }

      applyDocumentDirection(chosen)

      expect(global.document.documentElement).toEqual(expected)
    })
  }
})

test.describe('addresses per browser', () => {
  const constantsFor = (browser, language = 'en') =>
    load('utils/constants', fakeChrome({}, { language }), browser)

  test('the build knows which browser it is for', () => {
    expect(constantsFor('chrome')).toMatchObject({
      isFirefox: false,
      isEdge: false,
    })
    expect(constantsFor('firefox')).toMatchObject({
      isFirefox: true,
      isEdge: false,
    })
    expect(constantsFor('edge')).toMatchObject({
      isFirefox: false,
      isEdge: true,
    })
  })

  test('the review link goes to the store of that browser, in the language of the browser', () => {
    expect(constantsFor('chrome', 'de').reviewUrl).toBe(
      'https://chromewebstore.google.com/detail/akcocjjpkmlniicdeemdceeajlmoabhg/reviews?hl=de'
    )
    expect(constantsFor('firefox', 'fr').reviewUrl).toBe(
      'https://addons.mozilla.org/firefox/addon/1vpn/reviews?hl=fr'
    )
    expect(constantsFor('edge', 'ja').reviewUrl).toBe(
      'https://microsoftedge.microsoft.com/addons/detail/dalhgafbhpdolibignjckpmiejgfddjp?hl=ja'
    )
  })

  test('the Android link is in the language of the browser', () => {
    expect(constantsFor('chrome', 'pt-BR').androidUrl).toBe(
      'https://play.google.com/store/apps/details?id=com.one.vpnapp&hl=pt-BR'
    )
  })

  test('the main address is not among its own backups', () => {
    const { mainUrl, backupUrls, proxyAuthUrl } = constantsFor('chrome')

    expect(backupUrls.length).toBeGreaterThan(0)
    expect(backupUrls).not.toContain(mainUrl)
    expect(new Set(backupUrls).size).toBe(backupUrls.length)
    // The connection check has to go through the VPN, and these never do.
    expect([mainUrl, ...backupUrls]).not.toContain(proxyAuthUrl)
  })
})
