const { expect } = require('./fixtures')
const { proxyAuthUrl } = require('../constants')
require('dotenv').config()

const CONNECT_TIMEOUT = 30000

// The status under the toggle. Exact, because "Disconnected" has "connected"
// in it.
function status(page, text) {
  return page.getByText(text, { exact: true })
}

async function login(
  page,
  context,
  username = process.env.PREMIUM_USERNAME,
  password = process.env.PREMIUM_PASSWORD
) {
  await page.locator('#optionsPageButton').click()

  const [newPage] = await Promise.all([
    context.waitForEvent('page'),
    page.locator('#loginButton').click(),
  ])

  await expect(newPage).toHaveURL('https://1vpn.org/login/')
  await expect(
    newPage.locator('input[name="username"]'),
    'the login form (the site shows a headless browser its bot check instead)'
  ).toBeVisible()

  await newPage.fill('input[name="username"]', username)
  await newPage.fill('input[name="password"]', password)
  await newPage.click('button[type="submit"]')

  await expect(newPage).toHaveURL('https://1vpn.org/account/')

  // Close the login page and return to popup
  await newPage.close()
  await page.bringToFront()

  await page.reload()
  // The popup learns about the account from the API.
  await expect(page.locator('#proxyToggle')).toBeVisible()
  await expect(page.locator('#upgradeLink')).toHaveCount(0)
}

async function waitForInstallPage(context) {
  await expect
    .poll(() => context.pages().some((p) => p.url().includes('install.html')))
    .toBe(true)
  return context.pages().find((p) => p.url().includes('install.html'))
}

async function getGeolocation(page) {
  return page.evaluate(() => {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (position) =>
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }),
        (error) => reject(new Error(error.message))
      )
    })
  })
}

// The IP address the internet sees. Asked from an address that goes through
// the VPN: 1vpn.org itself never does.
async function checkIP(page) {
  return page.evaluate(async (host) => {
    const response = await fetch(`https://${host}/ip/`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    })
    const data = await response.json()
    return data.ip
  }, proxyAuthUrl)
}

// Waits until the IP address is another one than `previousIP`, and gives the
// new one. A request that gets no answer is tried again.
async function waitForNewIP(page, previousIP, message) {
  let ip
  await expect(async () => {
    ip = await checkIP(page)
    expect(ip, message).not.toBe(previousIP)
  }).toPass({ timeout: CONNECT_TIMEOUT })
  return ip
}

async function toggleProxyAndCheckIP(page, expectedStatus = 'Connected') {
  const initialIP = await checkIP(page)

  const proxyToggle = page.locator('#proxyToggle')
  await proxyToggle.click()

  await expect(status(page, expectedStatus)).toBeVisible({
    timeout: CONNECT_TIMEOUT,
  })

  return waitForNewIP(
    page,
    initialIP,
    'IP address should change after toggling proxy'
  )
}

module.exports = {
  CONNECT_TIMEOUT,
  status,
  login,
  waitForInstallPage,
  getGeolocation,
  checkIP,
  waitForNewIP,
  toggleProxyAndCheckIP,
}
