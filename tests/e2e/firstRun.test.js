const { test, expect, paidUser } = require('./fixtures')

// Right after installing: the welcome page, and the plan page the popup opens
// on until the user has chosen.

const HOUR = 60 * 60 * 1000

test('installing opens the welcome page', async ({ context, extension }) => {
  const welcomeUrl = extension.url('install.html')
  await expect
    .poll(() => context.pages().map((page) => page.url()))
    .toContain(welcomeUrl)
  const welcome = context.pages().find((page) => page.url() === welcomeUrl)

  await expect(
    welcome.getByText('1VPN Has Been Successfully Installed')
  ).toBeVisible()
  await expect(welcome.getByText('Click on the puzzle icon')).toBeVisible()
  // The video that shows how to pin the extension is in the build.
  expect(
    await welcome.evaluate(async () => {
      const video = document.querySelector('video source[type="video/mp4"]')
      return (await fetch(video.src)).ok
    })
  ).toBe(true)
})

test('installing stores the date and turns Automatic on', async ({
  extension,
}) => {
  const stored = await extension.stored()

  expect(Date.now() - stored.installDate).toBeLessThan(60 * 1000)
  expect(stored.automaticLocation).toBe(true)
})

test('the popup first asks to choose a plan', async ({ popup }) => {
  await expect(popup.getByText('Choose Your Plan')).toBeVisible()

  await expect(popup.getByText('Premium', { exact: true })).toBeVisible()
  await expect(popup.getByText('$1.99 / month')).toBeVisible()
  for (const feature of [
    'More Server Locations',
    'Faster Speeds',
    'Cleaner IP Addresses',
    '10-Day Money-Back Guarantee',
  ]) {
    await expect(popup.getByText(feature)).toBeVisible()
  }
  await expect(popup.locator('#upgradeButton')).toHaveText('Get Premium')
  await expect(popup.locator('#paymentMethods > div')).toHaveCount(7)
  await expect(popup.locator('#paymentMethods svg')).toHaveCount(7)
  await expect(popup.getByTitle('Credit Card')).toBeVisible()
  await expect(popup.getByTitle('Cryptocurrency')).toBeVisible()

  await expect(popup.getByText('Free', { exact: true })).toBeVisible()
  await expect(popup.getByText('$0.00 / month')).toBeVisible()
  await expect(popup.locator('#continueFreeButton')).toHaveText('Continue Free')

  await expect(popup.locator('#proxyToggle')).toHaveCount(0)
})

test('Continue Free leads to the main page, and the popup then opens there', async ({
  popup,
  extension,
}) => {
  await popup.locator('#continueFreeButton').click()

  await expect(popup.locator('#proxyToggle')).toBeVisible()
  await expect(popup.getByText('Choose Your Plan')).toHaveCount(0)
  expect(
    Date.now() - (await extension.stored('upgradeOptionPickedAt'))
  ).toBeLessThan(60 * 1000)

  await popup.reload()
  await expect(popup.locator('#proxyToggle')).toBeVisible()
})

test('Get Premium opens the plans on the site, and counts as a choice', async ({
  popup,
  context,
  extension,
}) => {
  const [site] = await Promise.all([
    context.waitForEvent('page'),
    popup.locator('#upgradeButton').click(),
  ])

  await expect(site).toHaveURL(
    'https://1vpn.org/referral_redirect?from=upgrade_page&url=https%3A%2F%2F1vpn.org%2Fselect_plan%2F'
  )
  await expect
    .poll(() => extension.stored('upgradeOptionPickedAt'))
    .toBeTruthy()

  await popup.reload()
  await expect(popup.locator('#proxyToggle')).toBeVisible()
})

for (const [minutes, page] of [
  [59, 'the main page'],
  [61, 'the plan page again'],
]) {
  test(`${minutes} minutes after the choice the popup opens on ${page}`, async ({
    extension,
    openPopup,
  }) => {
    await extension.store({
      upgradeOptionPickedAt: Date.now() - minutes * (HOUR / 60),
    })
    const popup = await openPopup()

    const [shown, hidden] =
      minutes < 60
        ? ['#proxyToggle', '#continueFreeButton']
        : ['#continueFreeButton', '#proxyToggle']
    await expect(popup.locator(shown)).toBeVisible()
    await expect(popup.locator(hidden)).toHaveCount(0)
  })
}

test.describe('a user with a paid plan', () => {
  test.use({ user: paidUser })

  test('is not asked to choose a plan', async ({ popup }) => {
    await expect(popup.locator('#proxyToggle')).toBeVisible()
    await expect(popup.locator('#continueFreeButton')).toHaveCount(0)
    await expect(popup.locator('#upgradeLink')).toHaveCount(0)
  })
})
