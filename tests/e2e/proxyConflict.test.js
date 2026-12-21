const { test, expect, manualLocation, connect } = require('./fixtures')

// Chrome gives the proxy to one extension at a time. These tests install a
// second extension that takes it, as another VPN would.

test.use({ stored: manualLocation, otherVpn: true })

const notice = (popup) =>
  popup.getByText('Another extension is managing your proxy settings.')
const label = (popup, text) => popup.getByText(text, { exact: true })

const otherIsEnabled = (extension, id) =>
  extension.evaluate(
    async (id) => (await chrome.management.get(id)).enabled,
    id
  )

test('connects as usual while the other extension leaves the proxy alone', async ({
  popup,
  otherExtension,
  visit,
}) => {
  expect(otherExtension.id).toBeTruthy()

  await connect(popup)

  await expect(notice(popup)).toHaveCount(0)
  expect(await visit('https://example.com/')).toMatch(/^ams-/)
})

test('does not connect while the other extension has the proxy, and says why', async ({
  popup,
  extension,
  otherExtension,
  visit,
}) => {
  await otherExtension.takeProxy()

  await popup.locator('#proxyToggle').click()

  await expect(label(popup, 'Extension Conflict')).toBeVisible()
  await expect(notice(popup)).toBeVisible()
  await expect(popup.locator('#disableOtherExtensionsButton')).toHaveText(
    'Disable Other Extension'
  )
  await expect(label(popup, 'Disconnected')).toBeVisible()
  expect(await extension.stored('isConnected')).toBe(false)
  expect(await extension.badge()).toBe('')
  expect(await visit('https://example.com/')).toBe('direct')
})

test('the button switches the other extension off and connects', async ({
  popup,
  extension,
  otherExtension,
  visit,
}) => {
  await otherExtension.takeProxy()
  await popup.locator('#proxyToggle').click()

  await popup.locator('#disableOtherExtensionsButton').click()

  await expect(label(popup, 'Connected')).toBeVisible()
  await expect(notice(popup)).toHaveCount(0)
  expect(await otherIsEnabled(extension, otherExtension.id)).toBe(false)
  expect((await extension.proxy()).levelOfControl).toBe(
    'controlled_by_this_extension'
  )
  expect(await visit('https://example.com/')).toMatch(/^ams-/)
})

test('a click next to the notice closes it and stays disconnected', async ({
  popup,
  extension,
  otherExtension,
}) => {
  await otherExtension.takeProxy()
  await popup.locator('#proxyToggle').click()
  await expect(notice(popup)).toBeVisible()

  await popup.mouse.click(10, 10)

  await expect(notice(popup)).toHaveCount(0)
  await expect(label(popup, 'Disconnected')).toBeVisible()
  expect(await extension.stored('proxyControlledByOtherExtension')).toBe(false)
  expect(await otherIsEnabled(extension, otherExtension.id)).toBe(true)
})

test('a click next to the notice during a connection switches the VPN off', async ({
  popup,
  extension,
  otherExtension,
  visit,
}) => {
  await connect(popup)
  await otherExtension.takeProxy()
  await expect(notice(popup)).toBeVisible()

  await popup.mouse.click(10, 10)

  await expect(notice(popup)).toHaveCount(0)
  await expect(label(popup, 'Disconnected')).toBeVisible()
  expect(await extension.stored('isConnected')).toBe(false)
  expect(await extension.stored('proxyControlledByOtherExtension')).toBe(false)
  expect(await extension.badge()).toBe('')
  expect(await otherIsEnabled(extension, otherExtension.id)).toBe(true)
  expect(await visit('https://example.com/')).toBe('direct')
})

test('opening the popup notices that the other extension has the proxy', async ({
  popup,
  openPopup,
  extension,
  otherExtension,
}) => {
  await connect(popup)
  await popup.close()
  await otherExtension.takeProxy()
  await expect
    .poll(() => extension.stored('proxyControlledByOtherExtension'))
    .toBe(true)
  // As stored by a version that kept the connection on when the notice was
  // closed.
  await extension.store({ proxyControlledByOtherExtension: false })

  const reopened = await openPopup()

  await expect(notice(reopened)).toBeVisible()
  expect(await extension.stored('proxyControlledByOtherExtension')).toBe(true)
})

test('says so when the other extension takes the proxy during a connection', async ({
  popup,
  extension,
  otherExtension,
  visit,
}) => {
  await connect(popup)

  await otherExtension.takeProxy()

  await expect(notice(popup)).toBeVisible()
  expect(await extension.stored('proxyControlledByOtherExtension')).toBe(true)
  expect(await visit('https://example.com/')).toBe('direct')

  // And connects again once the other extension is switched off.
  await popup.bringToFront()
  await popup.locator('#disableOtherExtensionsButton').click()
  await expect(notice(popup)).toHaveCount(0)
  await expect(label(popup, 'Connected')).toBeVisible()
  await expect.poll(() => visit('https://example.com/')).toMatch(/^ams-/)
})
