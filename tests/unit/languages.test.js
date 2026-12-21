const {
  test,
  expect,
  fakeChrome,
  load,
  stubFetch,
  unreachable,
} = require('./support')

// src/utils/languages.js: the texts of the popup, in the language chosen on
// the options page or else in the language of the browser.

const GERMAN = 'chrome-extension://this-extension/_locales/de/messages.json'

// A browser whose own texts are English, and the German file of the build.
const setup = (german = { connected: { message: 'Verbunden' } }) => {
  const chrome = fakeChrome()
  chrome.browserTexts = { connected: 'Connected', options: 'Options' }
  const { loadMessages } = load('utils/languages', chrome)
  const requests = stubFetch((url) =>
    url === GERMAN && german ? { body: german } : unreachable()
  )
  return { loadMessages, requests }
}

test('without a choice gives the texts of the browser language, and reads no file', async () => {
  const { loadMessages, requests } = setup()

  for (const language of [undefined, '']) {
    expect(await loadMessages(['connected', 'options'], language)).toEqual({
      connected: 'Connected',
      options: 'Options',
    })
  }
  expect(requests).toEqual([])
})

test('with a language chosen gives the texts from the file of that language', async () => {
  const { loadMessages, requests } = setup({
    connected: { message: 'Verbunden' },
    options: { message: 'Optionen' },
    extName: { message: 'Not asked for' },
  })

  expect(await loadMessages(['connected', 'options'], 'de')).toEqual({
    connected: 'Verbunden',
    options: 'Optionen',
  })
  expect(requests.map((request) => request.url)).toEqual([GERMAN])
})

test('a text the file does not have stays in the language of the browser', async () => {
  const { loadMessages } = setup({
    connected: { message: 'Verbunden' },
    options: { message: '' },
  })

  expect(await loadMessages(['connected', 'options'], 'de')).toEqual({
    connected: 'Verbunden',
    options: 'Options',
  })
})

test('when the file cannot be read every text stays in the language of the browser', async () => {
  const { loadMessages } = setup(null)

  expect(await loadMessages(['connected', 'options'], 'de')).toEqual({
    connected: 'Connected',
    options: 'Options',
  })
})

test('a language that is not on the list counts as no choice', async () => {
  const { loadMessages, requests } = setup()

  for (const language of ['sv', '../en', 'DE']) {
    expect(await loadMessages(['connected'], language)).toEqual({
      connected: 'Connected',
    })
  }
  expect(requests).toEqual([])
})

test.describe('the language the popup starts in', () => {
  const startsIn = (browser, chosen) =>
    load(
      'utils/languages',
      fakeChrome({}, { language: browser })
    ).currentLanguage(chosen)

  for (const [browser, expected] of [
    ['de', 'de'],
    ['de-AT', 'de'],
    ['en-US', 'en'],
    ['en-GB', 'en'],
    ['es', 'es'],
    ['es-419', 'es'],
    ['es-MX', 'es'],
    ['pt-BR', 'pt_PT'],
    ['pt-PT', 'pt_PT'],
    ['pt', 'pt_PT'],
    ['zh-CN', 'zh_CN'],
    ['zh-TW', 'zh_TW'],
    ['zh-HK', 'zh_TW'],
    ['zh', 'zh_CN'],
    ['fa-IR', 'fa'],
    ['ja', 'ja'],
  ]) {
    test(`is ${expected} in a browser in ${browser}`, () => {
      expect(startsIn(browser)).toBe(expected)
    })
  }

  for (const browser of ['sv', 'nl-NL', 'e', '']) {
    test(`is English in a browser in "${browser}", which the popup is not translated into`, () => {
      expect(startsIn(browser)).toBe('en')
    })
  }

  test('is the language picked in the options, whatever the browser is in', () => {
    expect(startsIn('de', 'fr')).toBe('fr')
    expect(startsIn('sv', 'zh_TW')).toBe('zh_TW')
  })

  test('a stored language that is not on the list does not count', () => {
    for (const chosen of ['', 'sv', 'DE', undefined]) {
      expect(startsIn('de', chosen)).toBe('de')
    }
  })
})
