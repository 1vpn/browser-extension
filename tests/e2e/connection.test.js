const {
  test,
  expect,
  choseFree,
  manualLocation,
  freeCredentials,
  connect,
} = require('./fixtures')
const { proxyAuthUrl, mainUrl, backupUrls } = require('../constants')

// The toggle on the main page, and where the traffic of the browser goes.

const CHECK = proxyAuthUrl
const FALLBACK_CHECKS = ['captive.apple.com', 'cp.cloudflare.com']
const AMSTERDAM = /^ams-\d\.vpn\.test$/

const label = (popup, text) => popup.getByText(text, { exact: true })

test.describe('a free user on Amsterdam', () => {
  test.use({ stored: manualLocation })

  test('never ends up on a server that takes the connection and stays silent', async ({
    popup,
    server,
    visit,
  }) => {
    // The browser does not move on from such a server by itself.
    server.silent.add('ams-1.vpn.test').add('ams-2.vpn.test')

    for (let connects = 1; connects <= 6; connects += 1) {
      await popup.locator('#proxyToggle').click()
      await expect(label(popup, 'Connected')).toBeVisible()
      expect(await visit('https://example.com/')).toBe('ams-3.vpn.test')

      await popup.bringToFront()
      await popup.locator('#proxyToggle').click()
      await expect(label(popup, 'Disconnected')).toBeVisible()
      // The rating question, the first time.
      if (await popup.locator('#ratingNoButton').count()) {
        await popup.locator('#ratingNoButton').click()
      }
    }
  })

  test('starts disconnected', async ({ popup, extension, visit }) => {
    await expect(label(popup, 'Disconnected')).toBeVisible()
    await expect(popup.locator('#proxyToggle')).toHaveAttribute(
      'title',
      'Disconnected'
    )
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Amsterdam'
    )
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Netherlands'
    )
    await expect(popup.locator('#upgradeLink')).toContainText(
      'Upgrade to Premium'
    )

    expect(await extension.badge()).toBe('')
    expect((await extension.proxy()).levelOfControl).toBe(
      'controllable_by_this_extension'
    )
    expect(await visit('https://example.com/')).toBe('direct')
  })

  test('the toggle connects: first Connecting…, then Connected', async ({
    popup,
    extension,
    server,
  }) => {
    // The check after connecting takes a moment, as it does over a real VPN.
    server.delay = (host) => (host === CHECK ? 500 : 0)

    await popup.locator('#proxyToggle').click()

    await expect(label(popup, 'Connecting…')).toBeVisible()
    await expect(label(popup, 'Connected')).toBeVisible()
    await expect(popup.locator('#proxyToggle')).toHaveAttribute(
      'title',
      'Connected'
    )
    expect(await extension.stored('isConnected')).toBe(true)
    expect(await extension.badge()).toBe('NL')

    const proxy = await extension.proxy()
    expect(proxy.levelOfControl).toBe('controlled_by_this_extension')
    expect(proxy.value.mode).toBe('pac_script')
  })

  test('websites are then reached through a server in Amsterdam, with the username and password for free users', async ({
    popup,
    server,
    visit,
  }) => {
    await connect(popup)

    expect(await visit('https://example.com/')).toMatch(AMSTERDAM)
    expect(await visit('https://example.org/some/page')).toMatch(AMSTERDAM)

    const tunnels = server.tunnels.filter((tunnel) =>
      tunnel.target.startsWith('example.')
    )
    expect(tunnels.length).toBeGreaterThan(0)
    for (const tunnel of tunnels) {
      expect(tunnel.server).toMatch(AMSTERDAM)
      expect(tunnel.username).toBe(freeCredentials.username)
      expect(tunnel.password).toBe(freeCredentials.password)
    }
  })

  test('the 1VPN site and its backup addresses stay outside the VPN', async ({
    popup,
    visit,
  }) => {
    await connect(popup)

    for (const host of [
      '1vpn.org',
      'www.1vpn.org',
      'cloudfactcdn.com',
      'cloudlogcdn.com',
      '1vpn.co',
      'onevpn.com',
    ]) {
      expect(await visit(`https://${host}/`), host).toBe('direct')
    }
  })

  test('an address that only ends like one of ours goes through the VPN', async ({
    popup,
    visit,
  }) => {
    await connect(popup)

    for (const domain of [mainUrl, ...backupUrls]) {
      expect(await visit(`https://not${domain}/`), domain).toMatch(AMSTERDAM)
    }
  })

  test('the toggle disconnects again', async ({ popup, extension, visit }) => {
    await connect(popup)
    expect(await visit('https://example.com/')).toMatch(AMSTERDAM)

    await popup.bringToFront()
    await popup.locator('#proxyToggle').click()

    await expect(label(popup, 'Disconnected')).toBeVisible()
    expect(await extension.stored('isConnected')).toBe(false)
    expect(await extension.badge()).toBe('')
    // The proxy setting is the browser's again, as before the first connect:
    // the extension does not hold on to it while it is off.
    const proxy = await extension.proxy()
    expect(proxy.value.mode).toBe('system')
    expect(proxy.levelOfControl).toBe('controllable_by_this_extension')
    expect(await visit('https://example.com/')).toBe('direct')
  })

  test.describe('the rating question', () => {
    const question = (popup) => popup.getByText('Are You Enjoying 1VPN?')
    const disconnect = async (popup) => {
      await popup.locator('#proxyToggle').click()
      await expect(label(popup, 'Disconnected')).toBeVisible()
    }

    test('is asked on the first disconnect, not on connecting', async ({
      popup,
      extension,
    }) => {
      await connect(popup)
      await expect(question(popup)).toHaveCount(0)

      await disconnect(popup)

      await expect(question(popup)).toBeVisible()
      await expect(popup.locator('#ratingYesButton')).toHaveText('Yes')
      await expect(popup.locator('#ratingNoButton')).toHaveText('No')
      expect(await extension.stored('isConnected')).toBe(false)
    })

    test('Yes opens the reviews in the store', async ({
      popup,
      context,
      extension,
    }) => {
      await connect(popup)
      await disconnect(popup)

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
      await connect(popup)
      await disconnect(popup)
      const tabs = context.pages().length

      await popup.locator('#ratingNoButton').click()

      await expect(question(popup)).toHaveCount(0)
      await expect.poll(() => extension.stored('rated')).toBe(true)
      expect(context.pages()).toHaveLength(tabs)
    })

    test('a click next to it closes it, and it is asked again on the next disconnect', async ({
      popup,
      extension,
    }) => {
      await connect(popup)
      await disconnect(popup)
      await expect(question(popup)).toBeVisible()

      await popup.mouse.click(10, 10)

      await expect(question(popup)).toHaveCount(0)
      expect(await extension.stored('rated')).toBeUndefined()
      await connect(popup)
      await disconnect(popup)
      await expect(question(popup)).toBeVisible()

      await popup.locator('#ratingNoButton').click()
      await expect.poll(() => extension.stored('rated')).toBe(true)
      await connect(popup)
      await disconnect(popup)
      await expect(question(popup)).toHaveCount(0)
    })

    test('is asked again on the next disconnect when the popup was closed without an answer', async ({
      popup,
      openPopup,
      extension,
    }) => {
      await connect(popup)
      await disconnect(popup)
      await expect(question(popup)).toBeVisible()
      await popup.close()

      const reopened = await openPopup()
      await expect(reopened.locator('#proxyToggle')).toBeVisible()
      await expect(question(reopened)).toHaveCount(0)
      await connect(reopened)
      await disconnect(reopened)

      await expect(question(reopened)).toBeVisible()
      await reopened.locator('#ratingNoButton').click()
      await expect.poll(() => extension.stored('rated')).toBe(true)
      await connect(reopened)
      await disconnect(reopened)
      await expect(question(reopened)).toHaveCount(0)
    })

    for (const answered of ['ratingPromptShown', 'rated']) {
      test(`is not asked once ${answered} is stored`, async ({
        popup,
        extension,
      }) => {
        await extension.store({ [answered]: true })
        await connect(popup)

        await disconnect(popup)

        await expect(question(popup)).toHaveCount(0)
      })
    }

    test('is not asked when a failed connection is switched off', async ({
      popup,
      extension,
      server,
    }) => {
      for (const host of [CHECK, ...FALLBACK_CHECKS]) server.down.add(host)
      await popup.locator('#proxyToggle').click()
      await expect(label(popup, 'Connection Failed')).toBeVisible()

      await disconnect(popup)

      await expect(question(popup)).toHaveCount(0)
    })
  })

  test('says Connection Failed when nothing answers through the VPN, and leaves the proxy on', async ({
    popup,
    extension,
    server,
    visit,
  }) => {
    for (const host of [CHECK, ...FALLBACK_CHECKS]) server.down.add(host)

    await popup.locator('#proxyToggle').click()

    await expect(label(popup, 'Connection Failed')).toBeVisible()
    expect(await extension.stored('connectionStatus')).toBe('failed')
    expect(await extension.stored('isConnected')).toBe(true)
    // Nothing leaves the browser outside the VPN in the meantime.
    expect(await visit('https://example.com/')).toMatch(AMSTERDAM)

    await popup.bringToFront()
    await popup.locator('#proxyToggle').click()
    await expect(label(popup, 'Disconnected')).toBeVisible()
    expect(await visit('https://example.com/')).toBe('direct')
  })

  test('is Connected when only our own check address is down', async ({
    popup,
    server,
  }) => {
    server.down.add(CHECK)

    await connect(popup)

    const asked = server.tunnels.map((tunnel) => tunnel.target)
    expect(asked).toContain(CHECK)
    // One of the neutral addresses, whichever.
    expect(asked.filter((host) => FALLBACK_CHECKS.includes(host))).toHaveLength(
      1
    )
  })

  test('a popup that is opened later checks the connection again', async ({
    popup,
    openPopup,
    server,
  }) => {
    await connect(popup)
    await popup.close()

    for (const host of [CHECK, ...FALLBACK_CHECKS]) server.takeDown(host)
    const later = await openPopup()
    await expect(label(later, 'Connection Failed')).toBeVisible()
    await later.close()

    server.down.clear()
    const again = await openPopup()
    await expect(label(again, 'Connected')).toBeVisible()
  })

  test('when a server goes down the browser moves on to another one in Amsterdam', async ({
    popup,
    server,
    visit,
  }) => {
    await connect(popup)
    const first = await visit('https://example.com/')
    expect(first).toMatch(AMSTERDAM)

    server.takeDown(first)

    const second = await visit('https://example.com/')
    expect(second).toMatch(AMSTERDAM)
    expect(second).not.toBe(first)
  })

  test('the state survives closing the popup', async ({
    popup,
    openPopup,
    extension,
  }) => {
    await connect(popup)
    await popup.close()

    const later = await openPopup()

    await expect(label(later, 'Connected')).toBeVisible()
    await expect(later.locator('#locationsPageButton')).toContainText(
      'Amsterdam'
    )
    expect(await extension.badge()).toBe('NL')
  })
})

test.describe('a free user with Automatic on, as after installing', () => {
  test.use({ stored: choseFree })

  test('connects to the location whose servers answer first', async ({
    popup,
    extension,
    server,
    visit,
  }) => {
    server.delay = (host) => (host.startsWith('sgp-') ? 0 : 400)

    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Automatic'
    )
    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Fastest available'
    )

    await connect(popup)

    await expect(popup.locator('#locationsPageButton')).toContainText(
      'Automatic · Singapore'
    )
    expect(await extension.stored('currentLocation')).toBe('sgp')
    expect(await extension.badge()).toBe('SG')
    expect(await visit('https://example.com/')).toMatch(/^sgp-\d\.vpn\.test$/)
  })

  test('times at most two servers of each free location, outside the VPN', async ({
    popup,
    server,
  }) => {
    // The first answer cancels the other requests. Hold every answer back
    // until all the requests have arrived.
    server.delay = (host) => (host.endsWith('.vpn.test') ? 500 : 0)

    await connect(popup)

    const timed = server.requests.filter((request) =>
      request.host.endsWith('.vpn.test')
    )
    const cities = (city) =>
      timed.filter((request) => request.host.startsWith(city)).length
    expect(cities('ams')).toBe(2)
    expect(cities('sgp')).toBe(2)
    expect(cities('lax')).toBe(2)
    expect(timed).toHaveLength(6)
    expect(timed.every((request) => request.via === null)).toBe(true)
  })

  test('stays on the first location when no server answers the timing', async ({
    popup,
    extension,
    server,
  }) => {
    for (const city of ['ams', 'sgp', 'lax']) {
      for (const number of [1, 2, 3]) {
        server.down.add(`${city}-${number}.vpn.test`)
      }
    }

    await popup.locator('#proxyToggle').click()

    // The servers are down, so the check fails too. The location is kept.
    await expect(label(popup, 'Connection Failed')).toBeVisible()
    expect(await extension.stored('currentLocation')).toBe('ams')
  })
})
