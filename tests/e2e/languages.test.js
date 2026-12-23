const fs = require('fs')
const path = require('path')
const {
  test,
  expect,
  manualLocation,
  paidUser,
  connect,
} = require('./fixtures')

// The popup in other languages than English.

const messages = (locale) =>
  JSON.parse(
    fs.readFileSync(
      path.join(__dirname, `../../src/_locales/${locale}/messages.json`),
      'utf8'
    )
  )
const text = (locale, key) => messages(locale)[key].message

test.use({ stored: manualLocation })

for (const [language, locale, direction] of [
  ['de', 'de', 'ltr'],
  ['ja', 'ja', 'ltr'],
  ['pt-PT', 'pt_PT', 'ltr'],
  ['zh-CN', 'zh_CN', 'ltr'],
  ['ar', 'ar', 'rtl'],
  ['fa', 'fa', 'rtl'],
]) {
  test.describe(`a browser in ${language}`, () => {
    test.use({ language })

    test(`shows the ${locale} texts, ${direction}`, async ({ popup }) => {
      await expect(
        popup.getByText(text(locale, 'disconnected'), { exact: true })
      ).toBeVisible()
      await expect(popup.locator('#locationsPageButton')).toContainText(
        text(locale, 'ams')
      )
      await expect(popup.locator('#locationsPageButton')).toContainText(
        text(locale, 'nl')
      )
      await expect(popup.locator('html')).toHaveAttribute('dir', direction)
      await expect(popup.locator('html')).toHaveAttribute('lang', language)

      await expect(popup.locator('#optionsPageButton')).toHaveAttribute(
        'title',
        text(locale, 'menu')
      )
      await popup.locator('#optionsPageButton').click()
      await expect(popup.locator('#settingsPageButton')).toHaveText(
        text(locale, 'settings')
      )
      await expect(popup.locator('#loginButton')).toHaveText(
        text(locale, 'login')
      )
    })
  })
}

test.describe('a browser in a language the popup is not translated into', () => {
  test.use({ language: 'sv' })

  test('shows the English texts', async ({ popup }) => {
    expect(Object.keys(messages('sv'))).toEqual(['extName', 'extDesc'])

    await expect(popup.getByText('Disconnected', { exact: true })).toBeVisible()
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Amsterdam'
    )
    await expect(popup.locator('html')).toHaveAttribute('dir', 'ltr')
  })
})

test.describe('in a right-to-left language', () => {
  test.use({ language: 'ar' })

  test('the toggle slides to the left when connected', async ({ popup }) => {
    const knob = popup.locator('#proxyToggle > div')
    const before = (await knob.boundingBox()).x

    await popup.locator('#proxyToggle').click()
    await expect(
      popup.getByText(text('ar', 'connected'), { exact: true })
    ).toBeVisible()

    await expect
      .poll(async () => (await knob.boundingBox()).x)
      .toBeLessThan(before)
  })
})

test.describe('in a left-to-right language', () => {
  test('the toggle slides to the right when connected', async ({ popup }) => {
    const knob = popup.locator('#proxyToggle > div')
    const before = (await knob.boundingBox()).x

    await connect(popup)

    await expect
      .poll(async () => (await knob.boundingBox()).x)
      .toBeGreaterThan(before)
  })
})

// Russian, Chinese and Persian: where the free servers are often blocked.
for (const [language, locale] of [
  ['ru', 'ru'],
  ['zh-CN', 'zh_CN'],
  ['fa', 'fa'],
]) {
  test.describe(`the notice about blocked servers, in ${language}`, () => {
    test.use({ language })

    const notice = (popup) =>
      popup.getByText(text(locale, 'blockedServersModalTitle'))

    test('is shown to a free user who connects, once', async ({
      popup,
      extension,
    }) => {
      await expect(notice(popup)).toHaveCount(0)

      await popup.locator('#proxyToggle').click()

      await expect(notice(popup)).toBeVisible()
      await popup
        .getByRole('button', {
          name: text(locale, 'blockedServersModalButton'),
        })
        .click()
      await expect(notice(popup)).toHaveCount(0)
      expect(await extension.stored('shownBlockedServersWarningModal')).toBe(
        true
      )
      await expect(
        popup.getByText(text(locale, 'connected'), { exact: true })
      ).toBeVisible()

      // Not on the next connect. The rating question that the first
      // disconnect would bring up is not what this is about.
      await extension.store({ rated: true })
      await popup.locator('#proxyToggle').click()
      await expect(
        popup.getByText(text(locale, 'disconnected'), { exact: true })
      ).toBeVisible()
      await popup.locator('#proxyToggle').click()
      await expect(
        popup.getByText(text(locale, 'connected'), { exact: true })
      ).toBeVisible()
      await expect(notice(popup)).toHaveCount(0)
    })
  })
}

test.describe('the notice about blocked servers', () => {
  test.describe('in English, in a time zone of no blocked country', () => {
    test.use({ timezoneId: 'Europe/Amsterdam' })

    test('is not shown', async ({ popup }) => {
      await connect(popup)

      await expect(
        popup.getByText(text('en', 'blockedServersModalTitle'))
      ).toHaveCount(0)
    })
  })

  // The time zone of the device tells too, whatever the language.
  for (const timezoneId of ['Europe/Moscow', 'Asia/Tehran', 'Asia/Shanghai']) {
    test.describe(`in English, in the time zone ${timezoneId}`, () => {
      test.use({ timezoneId })

      test('is shown to a free user who connects', async ({
        popup,
        extension,
      }) => {
        expect(
          await popup.evaluate(
            () => Intl.DateTimeFormat().resolvedOptions().timeZone
          )
        ).toBe(timezoneId)

        await popup.locator('#proxyToggle').click()

        await expect(
          popup.getByText(text('en', 'blockedServersModalTitle'))
        ).toBeVisible()
        await popup
          .getByRole('button', {
            name: text('en', 'blockedServersModalButton'),
          })
          .click()
        expect(await extension.stored('shownBlockedServersWarningModal')).toBe(
          true
        )
      })
    })
  }

  // Hong Kong and Taiwan are not mainland China.
  for (const timezoneId of ['Asia/Hong_Kong', 'Asia/Taipei']) {
    test.describe(`in English, in the time zone ${timezoneId}`, () => {
      test.use({ timezoneId })

      test('is not shown', async ({ popup }) => {
        await connect(popup)

        await expect(
          popup.getByText(text('en', 'blockedServersModalTitle'))
        ).toHaveCount(0)
      })
    })
  }

  test.describe('for a user with a paid plan', () => {
    test.use({ language: 'ru', user: paidUser })

    test('is not shown either', async ({ popup, extension }) => {
      await expect.poll(() => extension.stored('isPremium')).toBe(true)

      await popup.locator('#proxyToggle').click()

      await expect(
        popup.getByText(text('ru', 'connected'), { exact: true })
      ).toBeVisible()
      await expect(
        popup.getByText(text('ru', 'blockedServersModalTitle'))
      ).toHaveCount(0)
    })
  })
})
