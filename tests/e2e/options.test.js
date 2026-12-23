const fs = require('fs')
const path = require('path')
const { test, expect, manualLocation, connect } = require('./fixtures')
const locations = require('./locations').default

// The menu that drops down from the header of the main page: account links,
// the Settings page with its three toggles, the Android page, the version.

test.use({ stored: manualLocation })

const openOptions = async (popup) => {
  await popup.locator('#optionsPageButton').click()
  await expect(popup.locator('#optionsMenu')).toBeVisible()
}

// The page with the three toggles, behind the Settings row of the menu.
const openSettings = async (popup) => {
  await openOptions(popup)
  await popup.locator('#settingsPageButton').click()
  await expect(popup.getByText('Settings', { exact: true })).toBeVisible()
}

// The arrow in the header: the first button of the page.
const back = (popup) => popup.getByRole('button').first()

// What a website gets when it asks the browser where it is.
const position = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          ({ coords }) =>
            resolve({
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracy: coords.accuracy,
            }),
          (error) => reject(new Error(error.message))
        )
      })
  )

// The place the browser of the tests says it is at.
const realPlace = { latitude: 1, longitude: 1 }

test('a visitor can upgrade, log in or sign up', async ({ popup, context }) => {
  await openOptions(popup)

  await expect(popup.locator('#upgradeButton')).toHaveText('Upgrade')
  await expect(popup.locator('#upgradeButton')).toHaveAttribute(
    'href',
    'https://1vpn.org/referral_redirect?from=options_page&url=https%3A%2F%2F1vpn.org%2Fselect_plan%2F'
  )
  await expect(popup.locator('#loginButton')).toHaveText('Login')
  await expect(popup.locator('#signUpButton')).toHaveText('Sign Up')
  await expect(popup.locator('#signUpButton')).toHaveAttribute(
    'href',
    'https://1vpn.org/signup/'
  )
  await expect(popup.locator('#accountButton')).toHaveCount(0)
  await expect(popup.locator('#logoutButton')).toHaveCount(0)

  const [site] = await Promise.all([
    context.waitForEvent('page'),
    popup.locator('#loginButton').click(),
  ])
  await expect(site).toHaveURL('https://1vpn.org/login/')
})

test('shows the version of the manifest', async ({ popup }) => {
  const { version } = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, '../../src/manifest/base.json'),
      'utf8'
    )
  )
  await openOptions(popup)

  await expect(popup.getByText(`v${version}`, { exact: true })).toBeVisible()
})

test.describe('the menu', () => {
  test('drops down from the top over the whole width, with the page dimmed behind it', async ({
    popup,
  }) => {
    await expect(popup.locator('#optionsMenu')).toHaveCount(0)
    await expect(popup.getByRole('button', { name: 'Menu' })).toHaveAttribute(
      'id',
      'optionsPageButton'
    )

    await openOptions(popup)
    const menu = popup.locator('#optionsMenu')

    // Once it has slid in, it hangs from the top edge and is as tall as its
    // rows: the lower part of the main page shows below it.
    await expect.poll(async () => (await menu.boundingBox()).y).toBe(0)
    const box = await menu.boundingBox()
    expect(box.x).toBe(0)
    expect(box.width).toBe(375)
    const card = await popup.locator('#upgradeLink').boundingBox()
    expect(box.height).toBeLessThan(card.y)

    await expect(menu.getByText('Menu', { exact: true })).toBeVisible()
    await expect(popup.locator('#optionsMenuClose')).toBeVisible()
    // It is no native dropdown: its rows are links and buttons of the page.
    await expect(popup.getByRole('menuitem')).toHaveText([
      'Upgrade',
      'Login',
      'Sign Up',
      'Settings',
      'Android App',
    ])
    expect(
      await popup
        .getByRole('menuitem')
        .evaluateAll((rows) => rows.map((row) => row.tagName))
    ).toEqual(['A', 'A', 'A', 'BUTTON', 'BUTTON'])
    // Each row has its icon.
    await expect(popup.getByRole('menuitem').locator('svg')).toHaveCount(5)
    // Upgrade stands out on a light blue bar, the other rows are plain.
    await expect(popup.locator('#upgradeButton')).toHaveCSS(
      'background-color',
      'rgba(16, 108, 213, 0.1)'
    )
    await expect(popup.locator('#loginButton')).toHaveCSS(
      'background-color',
      'rgba(0, 0, 0, 0)'
    )
    // Under the pointer a plain row shows a grey bar of the same shape.
    const upgrade = await popup.locator('#upgradeButton').boundingBox()
    const login = await popup.locator('#loginButton').boundingBox()
    expect([login.x, login.width, login.height]).toEqual([
      upgrade.x,
      upgrade.width,
      upgrade.height,
    ])
    await expect(popup.locator('#loginButton')).toHaveCSS(
      'border-radius',
      '8px'
    )
    await popup.locator('#loginButton').hover()
    await expect(popup.locator('#loginButton')).toHaveCSS(
      'background-color',
      'rgba(229, 229, 229, 0.5)'
    )
  })

  test('the close button closes it', async ({ popup }) => {
    await openOptions(popup)

    await popup.locator('#optionsMenuClose').click()

    await expect(popup.locator('#optionsMenu')).toHaveCount(0)
    await expect(popup.locator('#proxyToggle')).toBeVisible()
  })

  test('closes on a click on the dimmed page, without that click doing anything else', async ({
    popup,
    context,
    extension,
  }) => {
    await openOptions(popup)
    const pages = context.pages().length

    // The dimmed page shows the pointer of something that can be clicked.
    await expect(popup.locator('#optionsMenuScrim')).toHaveCSS(
      'cursor',
      'pointer'
    )

    // On the upgrade card of the main page, which is below the menu.
    const card = await popup.locator('#upgradeLink').boundingBox()
    await popup.mouse.click(card.x + card.width / 2, card.y + card.height / 2)

    await expect(popup.locator('#optionsMenu')).toHaveCount(0)
    await expect(popup.locator('#proxyToggle')).toBeVisible()
    expect(context.pages()).toHaveLength(pages)
    expect(await extension.stored('isConnected')).toBeFalsy()

    // The main page works again once the menu is gone.
    await connect(popup)
  })

  test('closes on Escape, and opens again', async ({ popup }) => {
    await openOptions(popup)

    await popup.keyboard.press('Escape')
    await expect(popup.locator('#optionsMenu')).toHaveCount(0)

    await openOptions(popup)
  })
})

test.describe('Settings', () => {
  const toggles = [
    '#spoofGeolocationToggle',
    '#disableWebRtcToggle',
    '#bypassLocalNetworkToggle',
  ]

  test('is a row of the menu that opens the page with the three toggles', async ({
    popup,
  }) => {
    await openOptions(popup)
    for (const toggle of toggles) {
      await expect(popup.locator(toggle)).toHaveCount(0)
    }

    await popup.locator('#settingsPageButton').click()

    await expect(popup.getByText('Settings', { exact: true })).toBeVisible()
    for (const toggle of toggles) {
      await expect(popup.locator(toggle)).toBeVisible()
    }
  })

  test('the arrow goes back to the main page, with the menu closed', async ({
    popup,
  }) => {
    await openSettings(popup)

    await back(popup).click()

    await expect(popup.locator('#proxyToggle')).toBeVisible()
    await expect(popup.locator('#optionsMenu')).toHaveCount(0)
  })
})

test.describe('Spoof Geolocation', () => {
  const amsterdam = {
    latitude: locations.ams.latitude,
    longitude: locations.ams.longitude,
    accuracy: 20000,
  }

  test('is off at first: a website gets the real place, connected or not', async ({
    popup,
    extension,
    website,
  }) => {
    expect(await extension.stored('spoofGeolocation')).toBeUndefined()
    expect(await position(await website('https://example.com/'))).toMatchObject(
      realPlace
    )

    await popup.bringToFront()
    await connect(popup)
    expect(await position(await website('https://example.com/'))).toMatchObject(
      realPlace
    )
  })

  test('gives websites the place of the VPN location while connected', async ({
    popup,
    extension,
    website,
  }) => {
    await connect(popup)
    await openSettings(popup)
    await popup.locator('#spoofGeolocationToggle').click()
    await expect.poll(() => extension.stored('spoofGeolocation')).toBe(true)

    expect(await position(await website('https://example.com/'))).toEqual(
      amsterdam
    )
    // In a frame of the page too.
    const page = await website('https://example.com/')
    await page.setContent(
      '<iframe allow="geolocation" src="https://example.org/frame"></iframe>'
    )
    const frame = page.frameLocator('iframe')
    await expect(frame.locator('#route')).toBeVisible()
    expect(await position(page.frames()[1])).toEqual(amsterdam)
  })

  test('follows the location that is chosen', async ({
    popup,
    extension,
    website,
  }) => {
    await extension.store({ spoofGeolocation: true })
    await popup.locator('#locationsPageButton').click()
    await popup.locator('#lax').click()
    await expect(popup.getByText('Connected', { exact: true })).toBeVisible()

    expect(await position(await website('https://example.com/'))).toEqual({
      latitude: locations.lax.latitude,
      longitude: locations.lax.longitude,
      accuracy: 20000,
    })
  })

  test('does nothing while disconnected', async ({
    popup,
    extension,
    website,
  }) => {
    await openSettings(popup)
    await popup.locator('#spoofGeolocationToggle').click()
    await expect.poll(() => extension.stored('spoofGeolocation')).toBe(true)

    expect(await position(await website('https://example.com/'))).toMatchObject(
      realPlace
    )
  })

  test('can be switched off again', async ({ popup, extension, website }) => {
    await extension.store({ spoofGeolocation: true })
    await connect(popup)
    expect(await position(await website('https://example.com/'))).toEqual(
      amsterdam
    )

    await popup.bringToFront()
    await openSettings(popup)
    await popup.locator('#spoofGeolocationToggle').click()
    await expect.poll(() => extension.stored('spoofGeolocation')).toBe(false)

    expect(await position(await website('https://example.com/'))).toMatchObject(
      realPlace
    )
  })
})

test.describe('Disable WebRTC', () => {
  const policy = (extension) =>
    extension.evaluate(async () => {
      const setting = chrome.privacy.network.webRTCIPHandlingPolicy
      return (await setting.get({})).value
    })

  test('keeps WebRTC from going around the proxy, and can be switched off again', async ({
    popup,
    extension,
  }) => {
    expect(await policy(extension)).toBe('default')
    await openSettings(popup)

    await popup.locator('#disableWebRtcToggle').click()
    await expect.poll(() => policy(extension)).toBe('disable_non_proxied_udp')
    expect(await extension.stored('disableWebRtc')).toBe(true)

    await popup.locator('#disableWebRtcToggle').click()
    await expect.poll(() => policy(extension)).toBe('default')
    expect(await extension.stored('disableWebRtc')).toBe(false)
  })

  test('is still on when the popup is opened again', async ({
    popup,
    openPopup,
    extension,
  }) => {
    await openSettings(popup)
    await popup.locator('#disableWebRtcToggle').click()
    await expect.poll(() => policy(extension)).toBe('disable_non_proxied_udp')
    await popup.close()

    // The next click switches it off: the popup knew that it was on.
    const later = await openPopup()
    await openSettings(later)
    await later.locator('#disableWebRtcToggle').click()

    await expect.poll(() => policy(extension)).toBe('default')
  })
})

test.describe('Bypass Local Network', () => {
  const AMSTERDAM = /^ams-\d\.vpn\.test$/
  const local = [
    'https://192.168.1.10/',
    'https://10.0.0.5/',
    'https://172.20.0.1/',
    'https://[fd12:3456::1]/',
  ]

  test('is off at first: a local address goes through the VPN like any other', async ({
    popup,
    extension,
    visit,
  }) => {
    expect(await extension.stored('bypassLocalNetwork')).toBeUndefined()
    await connect(popup)

    for (const url of local) {
      expect(await visit(url), url).toMatch(AMSTERDAM)
    }
  })

  test('takes local addresses out of a connection that is up, and puts them back', async ({
    popup,
    extension,
    visit,
  }) => {
    await connect(popup)
    await openSettings(popup)

    await popup.locator('#bypassLocalNetworkToggle').click()
    await expect.poll(() => extension.stored('bypassLocalNetwork')).toBe(true)
    for (const url of local) {
      await expect.poll(() => visit(url), url).toBe('direct')
    }
    // Everything else stays in the VPN, also a public address.
    expect(await visit('https://8.8.8.8/')).toMatch(AMSTERDAM)
    expect(await visit('https://192.169.1.10/')).toMatch(AMSTERDAM)
    expect(await visit('https://example.com/')).toMatch(AMSTERDAM)

    await popup.bringToFront()
    await popup.locator('#bypassLocalNetworkToggle').click()
    await expect.poll(() => extension.stored('bypassLocalNetwork')).toBe(false)
    for (const url of local) {
      await expect.poll(() => visit(url), url).toMatch(AMSTERDAM)
    }
  })

  test('holds for a connection that is made after it was switched on', async ({
    popup,
    openPopup,
    visit,
  }) => {
    await openSettings(popup)
    await popup.locator('#bypassLocalNetworkToggle').click()
    await popup.close()

    const later = await openPopup()
    await connect(later)

    for (const url of local) {
      expect(await visit(url), url).toBe('direct')
    }
    expect(await visit('https://example.com/')).toMatch(AMSTERDAM)
  })
})

test.describe('Android App', () => {
  test('shows a QR code that opens the app in the Play Store', async ({
    popup,
    context,
  }) => {
    await openOptions(popup)
    await popup.locator('#tryAndroidApp').click()

    await expect(popup.getByText('Android App', { exact: true })).toBeVisible()
    await expect(popup.getByText('Scan or click the QR code')).toBeVisible()
    const code = popup.locator('svg[width="180"]')
    await expect(code).toBeVisible()
    // A QR code is drawn as one long path.
    expect(
      (await code.locator('path').last().getAttribute('d')).length
    ).toBeGreaterThan(500)

    const [store] = await Promise.all([
      context.waitForEvent('page'),
      code.click(),
    ])
    await expect(store).toHaveURL(
      'https://play.google.com/store/apps/details?id=com.one.vpnapp&hl=en-US'
    )
  })

  test('the arrow goes back to the main page', async ({ popup }) => {
    await openOptions(popup)
    await popup.locator('#tryAndroidApp').click()
    await expect(popup.getByText('Scan or click the QR code')).toBeVisible()

    await back(popup).click()

    await expect(popup.locator('#proxyToggle')).toBeVisible()
  })
})
