const {
  test,
  expect,
  choseFree,
  manualLocation,
  connect,
} = require('./fixtures')

// The locations page of a free user. The list is the one of locations.js:
// Amsterdam, Singapore and Los Angeles are free, Sydney and Tokyo are not.

// The ids of the rows, from top to bottom.
const rows = (popup) =>
  popup.evaluate(() =>
    [...document.querySelectorAll('[id]')]
      .map((element) => element.id)
      .filter((id) => id === 'automaticLocation' || /^[a-z]{3}$/.test(id))
  )

const openLocations = async (popup) => {
  await popup.locator('#locationsPageButton').click()
  await expect(popup.getByText('Locations', { exact: true })).toBeVisible()
}

// The arrow in the header, the only button of this page.
const back = (popup) => popup.getByRole('button')

const label = (popup, text) => popup.getByText(text, { exact: true })

test.describe('with Automatic off, on Amsterdam', () => {
  test.use({ stored: manualLocation })

  test('lists Automatic, then the free locations, then the ones that need a paid plan', async ({
    popup,
  }) => {
    await openLocations(popup)

    // Each group is sorted by country.
    expect(await rows(popup)).toEqual([
      'automaticLocation',
      'ams',
      'sgp',
      'lax',
      'syd',
      'nrt',
    ])
    await expect(popup.locator('#automaticLocation')).toContainText('Automatic')
    await expect(popup.locator('#automaticLocation')).toContainText(
      'Fastest available'
    )
    await expect(popup.locator('#lax')).toContainText('Los Angeles')
    await expect(popup.locator('#lax')).toContainText('United States')

    // The headings of the two groups.
    await expect(label(popup, 'Free')).toBeVisible()
    await expect(label(popup, 'Upgrade')).toBeVisible()
  })

  test('marks the chosen location, and locks the ones that need a paid plan', async ({
    popup,
  }) => {
    await openLocations(popup)

    // A row has its flag, and a second icon when it is chosen or locked.
    await expect(popup.locator('#ams svg')).toHaveCount(2)
    await expect(popup.locator('#sgp svg')).toHaveCount(1)
    await expect(popup.locator('#lax svg')).toHaveCount(1)
    await expect(popup.locator('#syd svg')).toHaveCount(2)
    await expect(popup.locator('#nrt svg')).toHaveCount(2)
    await expect(popup.locator('#automaticLocation svg')).toHaveCount(1)
  })

  test('choosing a location goes back to the main page and connects to it', async ({
    popup,
    extension,
    visit,
  }) => {
    await openLocations(popup)
    await popup.locator('#lax').click()

    await expect(label(popup, 'Connected')).toBeVisible()
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Los Angeles'
    )
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'United States'
    )
    expect(await extension.stored('currentLocation')).toBe('lax')
    expect(await extension.badge()).toBe('US')
    expect(await visit('https://example.com/')).toMatch(/^lax-\d\.vpn\.test$/)

    await popup.bringToFront()
    await openLocations(popup)
    await expect(popup.locator('#lax svg')).toHaveCount(2)
    await expect(popup.locator('#ams svg')).toHaveCount(1)
  })

  test('choosing another location while connected moves the connection', async ({
    popup,
    extension,
    visit,
  }) => {
    await connect(popup)
    expect(await visit('https://example.com/')).toMatch(/^ams-/)

    await popup.bringToFront()
    await openLocations(popup)
    await popup.locator('#lax').click()

    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Los Angeles'
    )
    await expect(label(popup, 'Connected')).toBeVisible()
    await expect.poll(() => extension.badge()).toBe('US')
    expect(await visit('https://example.com/')).toMatch(/^lax-/)
  })

  test('a location that needs a paid plan opens the plans on the site instead', async ({
    popup,
    context,
    extension,
  }) => {
    await openLocations(popup)

    const [site] = await Promise.all([
      context.waitForEvent('page'),
      popup.locator('#nrt').click(),
    ])

    await expect(site).toHaveURL('https://1vpn.org/select_plan')
    await expect(popup.locator('#nrt')).toBeVisible()
    expect(await extension.stored('currentLocation')).toBe('ams')
    expect(await extension.stored('isConnected')).toBeFalsy()
  })

  test('Automatic connects to the location whose servers answer first', async ({
    popup,
    extension,
    server,
  }) => {
    server.delay = (host) => (host.startsWith('lax-') ? 0 : 400)
    await openLocations(popup)

    await popup.locator('#automaticLocation').click()

    await expect(label(popup, 'Connected')).toBeVisible()
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Automatic · Los Angeles'
    )
    expect(await extension.stored('automaticLocation')).toBe(true)
    expect(await extension.stored('currentLocation')).toBe('lax')

    await openLocations(popup)
    await expect(popup.locator('#automaticLocation svg')).toHaveCount(2)
    await expect(popup.locator('#lax svg')).toHaveCount(1)
  })

  test('the arrow goes back to the main page and changes nothing', async ({
    popup,
    extension,
  }) => {
    await openLocations(popup)

    await back(popup).click()

    await expect(popup.locator('#proxyToggle')).toBeVisible()
    await expect(label(popup, 'Disconnected')).toBeVisible()
    expect(await extension.stored('currentLocation')).toBe('ams')
  })
})

test.describe('with Automatic on and connected', () => {
  test.use({ stored: choseFree })

  test('choosing Automatic again picks again, timing the servers outside the VPN', async ({
    popup,
    extension,
    server,
  }) => {
    server.delay = (host) => (host.startsWith('sgp-') ? 0 : 400)
    await connect(popup)
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Automatic · Singapore'
    )

    // Now Los Angeles is the fastest.
    server.delay = (host) => (host.startsWith('lax-') ? 0 : 400)
    server.requests.length = 0
    await openLocations(popup)
    await popup.locator('#automaticLocation').click()

    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Automatic · Los Angeles'
    )
    await expect(label(popup, 'Connected')).toBeVisible()
    await expect.poll(() => extension.badge()).toBe('US')

    const timed = server.requests.filter((request) =>
      request.host.endsWith('.vpn.test')
    )
    expect(timed.length).toBeGreaterThan(0)
    expect(timed.every((request) => request.via === null)).toBe(true)
  })

  test('choosing a location turns Automatic off', async ({
    popup,
    extension,
  }) => {
    await openLocations(popup)
    await expect(popup.locator('#automaticLocation svg')).toHaveCount(2)

    await popup.locator('#ams').click()

    await expect(label(popup, 'Connected')).toBeVisible()
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Amsterdam'
    )
    await expect(popup.locator('#locationsPageButton')).not.toContainText(
      'Automatic'
    )
    expect(await extension.stored('automaticLocation')).toBe(false)
  })
})

// Singapore is the location that asks for a rating first.
test.describe('the question before connecting to Singapore', () => {
  test.use({ stored: manualLocation })

  const question = (popup) => popup.getByText('Are You Enjoying 1VPN?')

  test('is asked the first time, before anything connects', async ({
    popup,
    extension,
  }) => {
    await openLocations(popup)
    await popup.locator('#sgp').click()

    await expect(question(popup)).toBeVisible()
    await expect(popup.locator('#ratingYesButton')).toHaveText('Yes')
    await expect(popup.locator('#ratingNoButton')).toHaveText('No')
    expect(await extension.stored('ratingPromptShown')).toBe(true)
    expect(await extension.stored('isConnected')).toBeFalsy()
  })

  test('Yes opens the reviews in the store', async ({
    popup,
    context,
    extension,
  }) => {
    await openLocations(popup)
    await popup.locator('#sgp').click()

    const [store] = await Promise.all([
      context.waitForEvent('page'),
      popup.locator('#ratingYesButton').click(),
    ])

    await expect(store).toHaveURL(
      'https://chromewebstore.google.com/detail/akcocjjpkmlniicdeemdceeajlmoabhg/reviews?hl=en-US'
    )
    await expect(question(popup)).toHaveCount(0)
    expect(await extension.stored('rated')).toBe(true)
  })

  test('No closes it and opens nothing', async ({
    popup,
    context,
    extension,
  }) => {
    await openLocations(popup)
    await popup.locator('#sgp').click()
    const tabs = context.pages().length

    await popup.locator('#ratingNoButton').click()

    await expect(question(popup)).toHaveCount(0)
    await expect.poll(() => extension.stored('rated')).toBe(true)
    expect(context.pages()).toHaveLength(tabs)
  })

  test('a click next to it connects to Singapore', async ({
    popup,
    extension,
  }) => {
    await openLocations(popup)
    await popup.locator('#sgp').click()
    await expect(question(popup)).toBeVisible()

    await popup.mouse.click(10, 10)

    await expect(label(popup, 'Connected')).toBeVisible()
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Singapore'
    )
    expect(await extension.stored('currentLocation')).toBe('sgp')
  })

  for (const answered of ['ratingPromptShown', 'rated']) {
    test(`is not asked again once ${answered} is stored`, async ({
      popup,
      extension,
    }) => {
      await extension.store({ [answered]: true })
      await openLocations(popup)

      await popup.locator('#sgp').click()

      await expect(label(popup, 'Connected')).toBeVisible()
      await expect(question(popup)).toHaveCount(0)
      expect(await extension.stored('currentLocation')).toBe('sgp')
    })
  }
})

test.describe('the same question on the main page', () => {
  const DAY = 24 * 60 * 60 * 1000
  const question = (popup) => popup.getByText('Are You Enjoying 1VPN?')

  test.use({ stored: manualLocation })

  test('is asked a day after installing', async ({ extension, openPopup }) => {
    await extension.store({ installDate: Date.now() - DAY - 60 * 1000 })
    const popup = await openPopup()

    await expect(question(popup)).toBeVisible()

    // A click next to it counts as an answer.
    await popup.mouse.click(10, 10)
    await expect(question(popup)).toHaveCount(0)
    expect(await extension.stored('rated')).toBe(true)
  })

  test('is not asked on the first day', async ({ extension, openPopup }) => {
    await extension.store({ installDate: Date.now() - DAY + 60 * 1000 })
    const popup = await openPopup()

    await expect(popup.locator('#proxyToggle')).toBeVisible()
    await expect(question(popup)).toHaveCount(0)
  })

  for (const answered of ['ratingPromptShown', 'rated']) {
    test(`is not asked once ${answered} is stored`, async ({
      extension,
      openPopup,
    }) => {
      await extension.store({
        installDate: Date.now() - 2 * DAY,
        [answered]: true,
      })
      const popup = await openPopup()

      await expect(popup.locator('#proxyToggle')).toBeVisible()
      await expect(question(popup)).toHaveCount(0)
    })
  }
})
