const { test, expect } = require('./fixtures')
const {
  CONNECT_TIMEOUT,
  status,
  login,
  waitForInstallPage,
  getGeolocation,
  checkIP,
  waitForNewIP,
  toggleProxyAndCheckIP,
} = require('./helpers')
const freeLocations = require('../../src/utils/freeLocations').default

// These tests use the real site and the real VPN servers, so they need the
// internet and, for the last two, PREMIUM_USERNAME and PREMIUM_PASSWORD in
// .env. Run: yarn test:live

test.describe('VPN Browser Extension - Free Account Features', () => {
  test.beforeEach(async ({ page, context, extensionId }) => {
    const installPage = await waitForInstallPage(context)
    await installPage.close()
    await page.goto(`chrome-extension://${extensionId}/popup.html`)
    await page.locator('#continueFreeButton').click()
    await expect(page.locator('#proxyToggle')).toBeVisible()
  })

  test('should successfully toggle proxy and verify IP change', async ({
    page,
  }) => {
    await toggleProxyAndCheckIP(page) //toggle on
    await toggleProxyAndCheckIP(page, 'Disconnected') //toggle off
  })

  test('should switch between different free VPN locations', async ({
    page,
    background,
  }) => {
    const initialIP = await toggleProxyAndCheckIP(page)

    // Automatic picked a location. Take another free one.
    const { currentLocation } = await background.evaluate(() =>
      chrome.storage.local.get('currentLocation')
    )
    const other = Object.values(freeLocations).find(
      (location) =>
        location.hosts && location.cityCode !== currentLocation
    )

    await page.locator('#locationsPageButton').click()
    await expect(status(page, 'Locations')).toBeVisible()

    await page.locator(`#${other.cityCode}`).click()
    await expect(page.locator('#locationsPageButton')).toContainText(other.city)

    await waitForNewIP(
      page,
      initialIP,
      `IP should change when connecting to ${other.city}`
    )
    await expect(status(page, 'Connected')).toBeVisible({
      timeout: CONNECT_TIMEOUT,
    })
  })

  test('should enable and verify geolocation spoofing', async ({
    page,
    context,
  }) => {
    const website = await context.newPage()
    await website.goto('https://1vpn.org')
    const initialGeolocation = await getGeolocation(website)

    await page.bringToFront()
    await toggleProxyAndCheckIP(page)

    await page.locator('#optionsPageButton').click()
    await page.locator('#settingsPageButton').click()
    await page.locator('#spoofGeolocationToggle').click()

    await website.goto('https://1vpn.org')
    const newGeolocation = await getGeolocation(website)

    expect(
      newGeolocation,
      'Geolocation should change after enabling spoofing'
    ).not.toEqual(initialGeolocation)
  })

  test('should disable WebRTC and prevent IP leaks', async ({ page }) => {
    await page.locator('#optionsPageButton').click()
    await page.locator('#settingsPageButton').click()
    await page.locator('#disableWebRtcToggle').click()

    await page.goto('https://1vpn.org')

    const isWebRTCDisabled = await page.evaluate(() => {
      return new Promise((resolve) => {
        const pc = new (window.RTCPeerConnection ||
          window.mozRTCPeerConnection ||
          window.webkitRTCPeerConnection)({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        })

        let isDisabled = true
        pc.createDataChannel('')

        pc.createOffer()
          .then((sdp) => pc.setLocalDescription(sdp))
          .catch((err) => console.error('WebRTC offer failed:', err))

        pc.onicecandidate = (ice) => {
          if (ice?.candidate) isDisabled = false
        }

        setTimeout(() => {
          pc.close()
          resolve(isDisabled)
        }, 1000)
      })
    })

    expect(isWebRTCDisabled, 'WebRTC should be disabled').toBe(true)
  })

  test('should open select plan page', async ({ page, context }) => {
    await page.locator('#optionsPageButton').click()

    const [newPage] = await Promise.all([
      context.waitForEvent('page'),
      page.locator('#upgradeButton').click(),
    ])

    // The site has moved the page from select_plan to select-plan.
    await expect(newPage).toHaveURL(/^https:\/\/1vpn\.org\/select[-_]plan\/$/)
  })

  test.describe('with a premium account', () => {
    test.skip(
      !process.env.PREMIUM_USERNAME || !process.env.PREMIUM_PASSWORD,
      'PREMIUM_USERNAME and PREMIUM_PASSWORD are not set in .env'
    )

    test('should open login page and login', async ({ page, context }) => {
      await login(page, context)

      const upgradeLink = page.locator('#upgradeLink')
      await expect(upgradeLink).not.toBeVisible({ timeout: 5000 })
    })

    test('should login and connect to premium servers', async ({
      page,
      context,
      background,
    }) => {
      await login(page, context)

      const initialIP = await checkIP(page)

      // A location that only a premium account has servers for.
      const { locations } = await background.evaluate(() =>
        chrome.storage.local.get('locations')
      )
      const premium = Object.values(locations).find(
        (location) => freeLocations[location.cityCode]?.isPremium
      )

      await page.locator('#locationsPageButton').click()
      await expect(status(page, 'Locations')).toBeVisible()

      await page.locator(`#${premium.cityCode}`).click()

      await waitForNewIP(
        page,
        initialIP,
        `IP should change when connecting to ${premium.city}`
      )
      await expect(status(page, 'Connected')).toBeVisible({
        timeout: CONNECT_TIMEOUT,
      })
    })
  })
})
