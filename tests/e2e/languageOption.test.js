const fs = require('fs')
const path = require('path')
const { test, expect, manualLocation } = require('./fixtures')

// The language dropdown on the Settings page: the popup in a language picked
// there, whatever language the browser is in.

const messages = (locale) =>
  JSON.parse(
    fs.readFileSync(
      path.join(__dirname, `../../src/_locales/${locale}/messages.json`),
      'utf8'
    )
  )
const text = (locale, key) => messages(locale)[key].message

// The languages the dropdown offers: those the popup is translated into (the
// others only have the two texts of the store listing), with Spanish and
// Portuguese once each.
const localesFolder = path.join(__dirname, '../../src/_locales')
const offered = fs
  .readdirSync(localesFolder)
  // A folder without texts is not a locale yet.
  .filter((locale) =>
    fs.existsSync(path.join(localesFolder, locale, 'messages.json'))
  )
  .filter((locale) => Object.keys(messages(locale)).length > 2)
  .filter((locale) => !['es_419', 'pt_BR'].includes(locale))

test.use({ stored: manualLocation })

// The heading of the Settings page in a language.
const heading = (popup, locale) =>
  popup.getByText(text(locale, 'settings'), { exact: true })

// Opens the Settings page and gives the dropdown.
const languageSelect = async (popup) => {
  await popup.locator('#optionsPageButton').click()
  await popup.locator('#settingsPageButton').click()
  const select = popup.locator('#languageSelect')
  await expect(select).toBeVisible()
  return select
}

// The text the closed dropdown shows.
const shown = (select) =>
  select.evaluate((element) => element.selectedOptions[0].textContent)

test.describe('in a browser in English', () => {
  test('the dropdown is on English and lists every translation under its own name', async ({
    popup,
    extension,
  }) => {
    const select = await languageSelect(popup)

    await expect(popup.getByLabel('Language')).toHaveAttribute(
      'id',
      'languageSelect'
    )
    await expect(select).toHaveValue('en')
    expect(await shown(select)).toBe('English')
    // Nothing is stored until a language is picked.
    expect(await extension.stored('language')).toBeUndefined()

    const options = await select
      .locator('option')
      .evaluateAll((all) =>
        all.map((option) => [option.value, option.textContent])
      )
    expect(options[0]).toEqual(['en', 'English'])
    expect(options.map(([value]) => value).sort()).toEqual([...offered].sort())
    expect(Object.fromEntries(options)).toMatchObject({
      de: 'Deutsch',
      en: 'English',
      ja: '日本語',
      es: 'Español',
      pt_PT: 'Português',
    })
    expect(options.filter(([, name]) => !name.trim())).toEqual([])
  })

  test('the dropdown is small and sits under the toggles, on the line of its name', async ({
    popup,
  }) => {
    const select = await languageSelect(popup)

    const dropdown = await select.boundingBox()
    const lastToggle = await popup
      .locator('#bypassLocalNetworkToggle')
      .boundingBox()
    const name = await popup
      .getByText('Language', { exact: true })
      .boundingBox()

    expect(dropdown.y).toBeGreaterThanOrEqual(lastToggle.y + lastToggle.height)
    expect(dropdown.y).toBeLessThan(name.y + name.height)
    expect(name.y).toBeLessThan(dropdown.y + dropdown.height)
    expect(name.x + name.width).toBeLessThan(dropdown.x)
    expect(dropdown.height).toBeLessThan(30)
    expect(dropdown.width).toBeLessThanOrEqual(180)
  })

  test('picking a language changes the texts at once, and the page stays open', async ({
    popup,
    extension,
  }) => {
    const select = await languageSelect(popup)

    await select.selectOption('de')

    await expect(heading(popup, 'de')).toBeVisible()
    await expect(popup.getByLabel(text('de', 'language'))).toBeVisible()
    await expect(popup.locator('#bypassLocalNetworkToggle')).toContainText(
      text('de', 'bypassLocalNetwork')
    )
    await expect(popup.locator('html')).toHaveAttribute('lang', 'de')
    await expect(select).toHaveValue('de')
    expect(await shown(select)).toBe('Deutsch')
    expect(await extension.stored('language')).toBe('de')

    // The main page is in it too.
    await popup.getByRole('button').first().click()
    await expect(
      popup.getByText(text('de', 'disconnected'), { exact: true })
    ).toBeVisible()
    await expect(popup.locator('#locationsPageButton')).toContainText(
      text('de', 'nl')
    )
  })

  test('a language that reads from right to left turns the page around, and back', async ({
    popup,
  }) => {
    const select = await languageSelect(popup)

    await select.selectOption('ar')
    await expect(popup.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(popup.locator('html')).toHaveAttribute('lang', 'ar')
    await expect(heading(popup, 'ar')).toBeVisible()

    await select.selectOption('pt_PT')
    await expect(popup.locator('html')).toHaveAttribute('dir', 'ltr')
    await expect(popup.locator('html')).toHaveAttribute('lang', 'pt-PT')
    await expect(heading(popup, 'pt_PT')).toBeVisible()
  })

  test('the dropdown stays inside the popup, whatever the language', async ({
    popup,
  }) => {
    const select = await languageSelect(popup)

    for (const locale of ['vi', 'id', 'my', 'ar']) {
      await select.selectOption(locale)
      await expect(popup.locator('html')).toHaveAttribute(
        'lang',
        locale.replace('_', '-')
      )

      const box = await select.boundingBox()
      expect(box.x, locale).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, locale).toBeLessThanOrEqual(375)
      expect(
        await popup.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth
        ),
        locale
      ).toBe(true)
    }
  })
})

test.describe('with Japanese picked earlier', () => {
  test.use({ stored: { ...manualLocation, language: 'ja' } })

  test('the popup opens in Japanese', async ({ popup }) => {
    await expect(
      popup.getByText(text('ja', 'disconnected'), { exact: true })
    ).toBeVisible()
    await expect(popup.locator('#locationsPageButton')).toContainText(
      text('ja', 'ams')
    )
    await expect(popup.locator('html')).toHaveAttribute('lang', 'ja')

    const select = await languageSelect(popup)
    await expect(select).toHaveValue('ja')
    expect(await shown(select)).toBe('日本語')
  })

  test('so does the welcome page', async ({ context, extension }) => {
    const welcome = await context.newPage()
    await welcome.goto(extension.url('install.html'))

    await expect(
      welcome.getByText(text('ja', 'installSuccess'), { exact: true })
    ).toBeVisible()
    await expect(welcome.locator('html')).toHaveAttribute('lang', 'ja')
  })

  test('connecting says so in Japanese', async ({ popup }) => {
    await popup.locator('#proxyToggle').click()

    await expect(
      popup.getByText(text('ja', 'connected'), { exact: true })
    ).toBeVisible()
  })
})

for (const [browser, locale, name] of [
  ['de', 'de', 'Deutsch'],
  ['pt-BR', 'pt_PT', 'Português'],
  ['es-419', 'es', 'Español'],
  ['zh-TW', 'zh_TW', '繁體中文'],
  ['ar', 'ar', 'العربية'],
]) {
  test.describe(`in a browser in ${browser}`, () => {
    test.use({ language: browser })

    test(`the dropdown starts on ${name}`, async ({ popup, extension }) => {
      const select = await languageSelect(popup)

      await expect(select).toHaveValue(locale)
      expect(await shown(select)).toBe(name)
      await expect(popup.getByLabel(text(locale, 'language'))).toBeVisible()
      expect(await extension.stored('language')).toBeUndefined()
    })
  })
}

test.describe('in a browser in Swedish, which the popup is not translated into', () => {
  test.use({ language: 'sv' })

  test('the dropdown starts on English, and the texts are English', async ({
    popup,
  }) => {
    await expect(popup.getByText('Disconnected', { exact: true })).toBeVisible()
    await expect(popup.locator('html')).toHaveAttribute('lang', 'en')

    const select = await languageSelect(popup)
    await expect(select).toHaveValue('en')
  })
})

test.describe('in a browser in German, with French picked', () => {
  test.use({ language: 'de', stored: { ...manualLocation, language: 'fr' } })

  test('the choice wins over the browser, and German can be picked again', async ({
    popup,
    extension,
  }) => {
    await expect(
      popup.getByText(text('fr', 'disconnected'), { exact: true })
    ).toBeVisible()

    const select = await languageSelect(popup)
    await expect(select).toHaveValue('fr')
    await select.selectOption('de')

    await expect(heading(popup, 'de')).toBeVisible()
    await expect(popup.locator('html')).toHaveAttribute('lang', 'de')
    await expect(select).toHaveValue('de')
    expect(await extension.stored('language')).toBe('de')
  })
})
