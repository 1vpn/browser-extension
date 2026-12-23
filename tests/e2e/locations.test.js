const {
  test,
  expect,
  choseFree,
  manualLocation,
  connect,
} = require('./fixtures')
const { proxyAuthUrl } = require('../constants')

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

  test('the main page then never shows Connected before Connecting…', async ({
    popup,
    server,
  }) => {
    await connect(popup)
    await openLocations(popup)
    // The check after connecting takes a moment, as it does over a real VPN.
    server.delay = (host) => (host === proxyAuthUrl ? 500 : 0)
    // Every state the toggle is drawn in from here on, also one that only
    // shows for a moment.
    await popup.evaluate(() => {
      window.toggleStates = []
      new MutationObserver(() => {
        const state = document.querySelector('#proxyToggle')?.title
        if (state && state !== window.toggleStates.at(-1)) {
          window.toggleStates.push(state)
        }
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
      })
    })

    await popup.locator('#lax').click()

    await expect(label(popup, 'Connected')).toBeVisible()
    expect(await popup.evaluate(() => window.toggleStates)).toEqual([
      'Connecting…',
      'Connected',
    ])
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

test.describe('the rating question', () => {
  test.use({ stored: manualLocation })

  test('is not asked before connecting to Singapore', async ({
    popup,
    extension,
  }) => {
    await openLocations(popup)

    await popup.locator('#sgp').click()

    await expect(label(popup, 'Connected')).toBeVisible()
    await expect(popup.getByText('Are You Enjoying 1VPN?')).toHaveCount(0)
    expect(await extension.stored('currentLocation')).toBe('sgp')
  })
})

test.describe('the rating question on the main page', () => {
  const DAY = 24 * 60 * 60 * 1000
  const question = (popup) => popup.getByText('Are You Enjoying 1VPN?')

  test.use({ stored: manualLocation })

  test('is asked a day after installing', async ({ extension, openPopup }) => {
    await extension.store({ installDate: Date.now() - DAY - 60 * 1000 })
    const popup = await openPopup()

    await expect(question(popup)).toBeVisible()

    // A click next to it is no answer: it closes, and the next popup asks
    // again.
    await popup.mouse.click(10, 10)
    await expect(question(popup)).toHaveCount(0)
    expect(await extension.stored('rated')).toBeUndefined()
    await popup.close()

    const reopened = await openPopup()
    await expect(question(reopened)).toBeVisible()
    await reopened.locator('#ratingNoButton').click()
    await expect.poll(() => extension.stored('rated')).toBe(true)
    await reopened.close()

    const afterwards = await openPopup()
    await expect(afterwards.locator('#proxyToggle')).toBeVisible()
    await expect(question(afterwards)).toHaveCount(0)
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
