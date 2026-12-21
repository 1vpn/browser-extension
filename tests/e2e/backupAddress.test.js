const { test, expect, choseFree } = require('./fixtures')

// The API on a backup address, for users whose network blocks 1vpn.org.

test.use({ stored: choseFree })

const notice = (popup) => popup.getByText('Main domain is blocked.')

test('normally there is no notice and everything points to 1vpn.org', async ({
  popup,
  extension,
  server,
}) => {
  await expect(popup.locator('#proxyToggle')).toBeVisible()
  await expect.poll(() => extension.stored('activeUrl')).toBe('1vpn.org')

  await expect(notice(popup)).toHaveCount(0)
  expect(await extension.stored('primaryApiUnreachable')).toBe(false)
  expect(
    server.requests
      .filter((request) => request.path.startsWith('/api/'))
      .map((request) => `${request.method} ${request.host}${request.path}`)
  ).toEqual(['POST 1vpn.org/api/get_user_data_web/'])
})

test('with 1vpn.org unreachable the popup uses the first backup and says so', async ({
  openPopup,
  extension,
  server,
  context,
}) => {
  server.down.add('1vpn.org')
  const popup = await openPopup()

  await expect(notice(popup)).toBeVisible()
  await expect(
    popup.getByText('Main domain is blocked. Using cloudfactcdn.com as backup.')
  ).toBeVisible()
  await expect(
    popup.getByRole('link', { name: 'cloudfactcdn.com' })
  ).toHaveAttribute('href', 'https://cloudfactcdn.com')
  expect(await extension.stored('activeUrl')).toBe('cloudfactcdn.com')
  expect(
    server.requests.some(
      (request) =>
        request.host === 'cloudfactcdn.com' &&
        request.path === '/api/get_user_data_web/'
    )
  ).toBe(true)

  // The links of the popup go to the backup as well.
  const [plans] = await Promise.all([
    context.waitForEvent('page'),
    popup.locator('#upgradeLink').click(),
  ])
  await expect(plans).toHaveURL('https://cloudfactcdn.com/select_plan')

  await popup.bringToFront()
  await popup.locator('#optionsPageButton').click()
  await expect(popup.locator('#loginButton')).toHaveAttribute(
    'href',
    'https://cloudfactcdn.com/login/'
  )
})

test('moves on to the next backup when the first is down too', async ({
  openPopup,
  extension,
  server,
}) => {
  server.down.add('1vpn.org')
  server.down.add('cloudfactcdn.com')
  const popup = await openPopup()

  await expect(
    popup.getByText('Main domain is blocked. Using cloudlogcdn.com as backup.')
  ).toBeVisible()
  expect(await extension.stored('activeUrl')).toBe('cloudlogcdn.com')
})

test('an error page from 1vpn.org counts as blocked too', async ({
  openPopup,
  extension,
  server,
}) => {
  server.failing.add('1vpn.org')
  const popup = await openPopup()

  await expect(notice(popup)).toBeVisible()
  expect(await extension.stored('activeUrl')).toBe('cloudfactcdn.com')
})

test('goes back to 1vpn.org once that answers again', async ({
  openPopup,
  extension,
  server,
}) => {
  server.down.add('1vpn.org')
  const popup = await openPopup()
  await expect(notice(popup)).toBeVisible()

  server.down.clear()
  await popup.reload()

  await expect(popup.locator('#proxyToggle')).toBeVisible()
  await expect(notice(popup)).toHaveCount(0)
  expect(await extension.stored('activeUrl')).toBe('1vpn.org')
  expect(await extension.stored('primaryApiUnreachable')).toBe(false)
})
