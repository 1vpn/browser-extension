const { test, expect, choseFree, paidUser, connect } = require('./fixtures')
const { premiumLocations } = require('./locations')

// Logged-in users. Logging in happens on the site: the extension learns about
// it from the API, which the test server answers as told by `user`.

const rows = (popup) =>
  popup.evaluate(() =>
    [...document.querySelectorAll('[id]')]
      .map((element) => element.id)
      .filter((id) => id === 'automaticLocation' || /^[a-z]{3}$/.test(id))
  )

const userDataRequests = (server) =>
  server.requests.filter(
    (request) => request.path === '/api/get_user_data_web/'
  )

const label = (popup, text) => popup.getByText(text, { exact: true })

test.describe('a user with a paid plan', () => {
  test.use({ user: paidUser })

  test('is known to the popup after it asked the API', async ({
    popup,
    extension,
    server,
  }) => {
    await expect(popup.locator('#proxyToggle')).toBeVisible()
    await expect.poll(() => extension.stored('username')).toBe('ada')

    const stored = await extension.stored()
    expect(stored.isPremium).toBe(true)
    expect(stored.sessionAuthToken).toBe('token-1')
    expect(stored.locations).toEqual(premiumLocations)
    await expect(popup.locator('#upgradeLink')).toHaveCount(0)

    // The first request was made as a visitor, the next one has the token.
    expect(userDataRequests(server)[0].headers.authorization).toBeUndefined()
    await popup.reload()
    await expect
      .poll(() => userDataRequests(server).at(-1).headers.authorization)
      .toBe('Token token-1')
  })

  test('sees every location unlocked, in one list sorted by country', async ({
    popup,
  }) => {
    await popup.locator('#locationsPageButton').click()

    await expect(popup.locator('#nrt')).toBeVisible()
    expect(await rows(popup)).toEqual([
      'automaticLocation',
      'syd',
      'nrt',
      'ams',
      'sgp',
      'lax',
    ])
    await expect(label(popup, 'Free')).toHaveCount(0)
    await expect(label(popup, 'Upgrade')).toHaveCount(0)
    // No lock next to the flag.
    await expect(popup.locator('#nrt svg')).toHaveCount(1)
    await expect(popup.locator('#syd svg')).toHaveCount(1)
  })

  test('connects to a paid location, signed in with the username and the session token', async ({
    popup,
    extension,
    server,
    visit,
  }) => {
    await popup.locator('#locationsPageButton').click()
    await popup.locator('#nrt').click()

    await expect(label(popup, 'Connected')).toBeVisible()
    await expect(popup.locator('#locationsPageButton')).toContainText('Tokyo')
    expect(await extension.badge()).toBe('JP')
    expect(await visit('https://example.com/')).toMatch(/^nrt-\d\.vpn\.test$/)

    const tunnels = server.tunnels.filter(
      (tunnel) => tunnel.target === 'example.com'
    )
    expect(tunnels.length).toBeGreaterThan(0)
    for (const tunnel of tunnels) {
      expect(tunnel).toMatchObject({ username: 'ada', password: 'token-1' })
    }
  })

  test('has Account and Logout in the menu', async ({ popup }) => {
    await popup.locator('#optionsPageButton').click()

    await expect(popup.locator('#accountButton')).toHaveText('Account')
    await expect(popup.locator('#accountButton')).toHaveAttribute(
      'href',
      'https://1vpn.org/account'
    )
    await expect(popup.locator('#logoutButton')).toHaveText('Logout')
    await expect(popup.locator('#upgradeButton')).toHaveCount(0)
    await expect(popup.locator('#loginButton')).toHaveCount(0)
    await expect(popup.locator('#signUpButton')).toHaveCount(0)
  })

  test('Logout disconnects, forgets the account and ends the session on the site', async ({
    popup,
    extension,
    server,
    visit,
  }) => {
    await popup.locator('#locationsPageButton').click()
    await popup.locator('#nrt').click()
    await expect(label(popup, 'Connected')).toBeVisible()

    await popup.locator('#optionsPageButton').click()
    await popup.locator('#logoutButton').click()

    // The menu closes, and is that of a visitor when it is opened again.
    await expect(popup.locator('#optionsMenu')).toHaveCount(0)
    await popup.locator('#optionsPageButton').click()
    await expect(popup.locator('#loginButton')).toBeVisible()
    await expect(popup.locator('#signUpButton')).toBeVisible()
    await expect(popup.locator('#upgradeButton')).toBeVisible()
    await expect(popup.locator('#logoutButton')).toHaveCount(0)

    await expect.poll(() => extension.stored('username')).toBeUndefined()
    const stored = await extension.stored()
    expect(stored.sessionAuthToken).toBeUndefined()
    expect(stored.isPremium).toBeUndefined()
    expect(stored.locations).toBeUndefined()
    expect(stored.isConnected).toBeUndefined()
    // Back on Automatic, with the first free location behind it.
    expect(stored.automaticLocation).toBe(true)
    expect(stored.currentLocation).toBe('ams')
    expect(await extension.badge()).toBe('')
    expect(
      server.requests.some(
        (request) => request.host === '1vpn.org' && request.path === '/logout/'
      )
    ).toBe(true)
    expect(await visit('https://example.com/')).toBe('direct')

    // And the main page is that of a free user.
    await popup.bringToFront()
    await popup.keyboard.press('Escape')
    await expect(popup.locator('#optionsMenu')).toHaveCount(0)
    await expect(label(popup, 'Disconnected')).toBeVisible()
    await expect(popup.locator('#upgradeLink')).toBeVisible()
    // The location picked by hand is gone: it is on Automatic again.
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Automatic'
    )
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Fastest available'
    )
  })

  test('gets the new servers of the location when the popup opens while connected', async ({
    popup,
    openPopup,
    server,
    visit,
  }) => {
    await popup.locator('#locationsPageButton').click()
    await popup.locator('#nrt').click()
    await expect(label(popup, 'Connected')).toBeVisible()
    expect(await visit('https://example.com/')).toMatch(/^nrt-[12]\.vpn\.test$/)
    await popup.close()

    // Tokyo moves to another server.
    server.user = {
      ...paidUser,
      locations: Object.values({
        ...premiumLocations,
        nrt: {
          ...premiumLocations.nrt,
          hosts: [{ hostname: 'nrt-9.vpn.test' }],
        },
      }),
    }
    const later = await openPopup()

    await expect(label(later, 'Connected')).toBeVisible()
    await expect
      .poll(() => visit('https://example.com/'))
      .toBe('nrt-9.vpn.test')
  })
})

test.describe('a user with a paid plan on a location with many servers', () => {
  const servers = [1, 2, 3, 4, 5, 6].map((n) => `nrt-${n}.vpn.test`)

  test.use({
    stored: { ...choseFree, automaticLocation: false, currentLocation: 'nrt' },
    user: {
      ...paidUser,
      locations: Object.values({
        ...premiumLocations,
        nrt: {
          ...premiumLocations.nrt,
          hosts: servers.map((hostname) => ({ hostname })),
        },
      }),
    },
  })

  test('stays on the same server when the popup is opened again', async ({
    popup,
    openPopup,
    extension,
    server,
    visit,
  }) => {
    await expect.poll(() => extension.stored('isPremium')).toBe(true)
    await connect(popup)
    const order = async () => {
      const { data } = (await extension.proxy()).value.pacScript
      return [...data.matchAll(/HTTPS ([^:]+):/g)].map(([, host]) => host)
    }
    const atConnect = await order()
    expect([...atConnect].sort()).toEqual(servers)
    expect(await visit('https://example.com/')).toBe(atConnect[0])

    for (let opens = 1; opens <= 4; opens++) {
      const asked = userDataRequests(server).length
      const again = await openPopup()
      // The popup asks the API, and its answer sets the servers again.
      await expect
        .poll(() => userDataRequests(server).length)
        .toBeGreaterThan(asked)
      await expect(label(again, 'Connected')).toBeVisible()
      await again.waitForTimeout(500)

      expect(await order()).toEqual(atConnect)
      expect(await visit('https://example.com/')).toBe(atConnect[0])
      await again.close()
    }
  })
})

test.describe('a logged-in user without a paid plan', () => {
  test.use({
    stored: choseFree,
    user: { username: 'ada', isPremium: false, sessionAuthToken: 'token-1' },
  })

  test('has Upgrade and Logout on the options page', async ({
    popup,
    extension,
  }) => {
    await expect.poll(() => extension.stored('username')).toBe('ada')
    await popup.locator('#optionsPageButton').click()

    await expect(popup.locator('#upgradeButton')).toBeVisible()
    await expect(popup.locator('#accountButton')).toHaveText('Account')
    await expect(popup.locator('#accountButton')).toHaveAttribute(
      'href',
      'https://1vpn.org/account'
    )
    await expect(popup.locator('#logoutButton')).toBeVisible()
    await expect(popup.locator('#loginButton')).toHaveCount(0)
    await expect(popup.locator('#signUpButton')).toHaveCount(0)
    // Upgrade stays the first row, Account is under it.
    expect(
      await popup
        .getByRole('menuitem')
        .evaluateAll((rows) => rows.slice(0, 2).map((row) => row.id))
    ).toEqual(['upgradeButton', 'accountButton'])
  })

  test('keeps the free list and the upgrade link', async ({ popup }) => {
    await expect(popup.locator('#upgradeLink')).toBeVisible()

    await popup.locator('#locationsPageButton').click()
    await expect(label(popup, 'Upgrade')).toBeVisible()
    await expect(popup.locator('#nrt svg')).toHaveCount(2)
  })

  test('connects with the free username and password', async ({
    popup,
    server,
    visit,
  }) => {
    await connect(popup)
    await visit('https://example.com/')

    const [tunnel] = server.tunnels.filter(
      (tunnel) => tunnel.target === 'example.com'
    )
    expect(tunnel.username).toBeTruthy()
    expect(tunnel.username).not.toBe('ada')
    expect(tunnel.password).not.toBe('token-1')
  })
})

// The storage of a user who logged in earlier. The API no longer knows them.
test.describe('a session that has ended on the site', () => {
  test.use({
    stored: {
      username: 'ada',
      sessionAuthToken: 'token-1',
      isPremium: true,
      locations: premiumLocations,
      currentLocation: 'nrt',
      automaticLocation: false,
    },
  })

  for (const [name, apiStatus] of [
    ['the API knows no user', 200],
    ['the API refuses the token', 401],
  ]) {
    test(`logs the extension out when ${name}`, async ({
      openPopup,
      extension,
      server,
    }) => {
      server.apiStatus = apiStatus
      const popup = await openPopup()

      await expect(popup.locator('#upgradeLink')).toBeVisible()
      // As after any logout, the location is on Automatic again.
      await expect(popup.locator('#locationsPageButton')).toContainText(
        'Automatic'
      )
      const stored = await extension.stored()
      expect(stored.automaticLocation).toBe(true)
      expect(stored.username).toBeUndefined()
      expect(stored.sessionAuthToken).toBeUndefined()
      expect(stored.isPremium).toBeUndefined()
      expect(userDataRequests(server)[0].headers.authorization).toBe(
        'Token token-1'
      )
    })
  }

  test('stays logged in while no API address can be reached', async ({
    openPopup,
    extension,
    server,
  }) => {
    for (const host of [
      '1vpn.org',
      'cloudfactcdn.com',
      'cloudlogcdn.com',
      '1vpn.co',
      'onevpn.com',
    ]) {
      server.down.add(host)
    }
    const popup = await openPopup()

    await expect(popup.locator('#proxyToggle')).toBeVisible()
    await expect(popup.locator('#locationsPageButton')).toContainText('Tokyo')
    await expect(popup.locator('#upgradeLink')).toHaveCount(0)
    expect(await extension.stored('username')).toBe('ada')
  })
})
