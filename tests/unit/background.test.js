const path = require('path')
const {
  test,
  expect,
  SRC,
  locations,
  premiumLocations,
  fakeChrome,
  load,
  stubFetch,
  settled,
  eventually,
} = require('./support')

// src/pages/background/index.js: what the extension does when the popup is
// closed. Loading the file starts it, as the browser does.

const start = (stored, browser = 'chrome') => {
  const chrome = fakeChrome(stored)
  load('pages/background/index', chrome, browser)
  return chrome
}

// A file of src/ as the background script that was just started sees it.
const source = (file) => require(path.join(SRC, file))

const urls = (requests) => requests.map((request) => request.url)

const uninstallPage = (host) =>
  `https://${host}/referral_redirect?from=uninstall&url=https://${host}/select_plan/`

test.describe('when it starts', () => {
  test('sets the page that opens on uninstall, on the main address', async () => {
    const chrome = start()

    await eventually(() => chrome.uninstallUrl).toBe(uninstallPage('1vpn.org'))
  })

  test('sets it on the backup address when that is the one in use', async () => {
    const chrome = start({ activeUrl: 'cloudlogcdn.com' })

    await eventually(() => chrome.uninstallUrl).toBe(
      uninstallPage('cloudlogcdn.com')
    )
  })

  test('moves it along when the address in use changes', async () => {
    const chrome = start()
    await eventually(() => chrome.uninstallUrl).toBe(uninstallPage('1vpn.org'))

    chrome.storage.local.set({ activeUrl: '1vpn.co' })
    expect(chrome.uninstallUrl).toBe(uninstallPage('1vpn.co'))

    chrome.storage.local.set({ isConnected: true })
    expect(chrome.uninstallUrl).toBe(uninstallPage('1vpn.co'))

    chrome.storage.local.remove('activeUrl')
    expect(chrome.uninstallUrl).toBe(uninstallPage('1vpn.org'))
  })

  test('schedules the user data refresh for every six hours', async () => {
    const chrome = start()

    await eventually(() => chrome.createdAlarms).toEqual({
      fetchUserData: { periodInMinutes: 360 },
    })
  })

  test('leaves a refresh that is already scheduled as it is', async () => {
    // The browser stops the background after half a minute without work and
    // starts it again later. A new alarm each time would never go off.
    const chrome = fakeChrome()
    chrome.keptAlarms.fetchUserData = {
      name: 'fetchUserData',
      periodInMinutes: 360,
      scheduledTime: Date.now() + 60 * 60 * 1000,
    }

    load('pages/background/index', chrome)
    await settled()

    expect(chrome.createdAlarms).toEqual({})
  })
})

test.describe('when the extension is installed or updated', () => {
  test('a new install stores the date, turns Automatic on and opens the welcome page', async () => {
    const chrome = start()
    const before = Date.now()

    chrome.runtime.onInstalled.fire({ reason: 'install' })

    expect(chrome.store.installDate).toBeGreaterThanOrEqual(before)
    expect(chrome.store.installDate).toBeLessThanOrEqual(Date.now())
    expect(chrome.store.automaticLocation).toBe(true)
    expect(chrome.openedTabs).toEqual([
      { url: 'chrome-extension://this-extension/install.html' },
    ])
  })

  test('an update keeps the settings, opens nothing and puts the badge back', async () => {
    const chrome = start({
      installDate: 1700000000000,
      automaticLocation: false,
      isConnected: true,
      currentLocation: 'ams',
    })

    chrome.runtime.onInstalled.fire({ reason: 'update' })
    await eventually(() => chrome.badge.text).toBe('NL')

    expect(chrome.store.installDate).toBe(1700000000000)
    expect(chrome.store.automaticLocation).toBe(false)
    expect(chrome.openedTabs).toEqual([])
  })
})

test.describe('when the browser starts', () => {
  test('left connected: puts the badge back, signs in to the server and checks who has the proxy', async () => {
    const requests = stubFetch()
    const chrome = start({ isConnected: true, currentLocation: 'sgp' })
    chrome.levelOfControl = 'controlled_by_other_extensions'

    chrome.runtime.onStartup.fire()

    await eventually(() => chrome.badge.text).toBe('SG')
    await eventually(() => chrome.store.proxyControlledByOtherExtension).toBe(
      true
    )
    const { proxyAuthUrl } = source('utils/constants')
    expect(urls(requests)).toEqual([`https://${proxyAuthUrl}/ping/`])
  })

  test('left disconnected: no badge and no request', async () => {
    const requests = stubFetch()
    const chrome = start({ isConnected: false, currentLocation: 'sgp' })

    chrome.runtime.onStartup.fire()
    await settled()

    expect(chrome.badge.text).toBe('')
    expect(requests).toEqual([])
    expect(chrome.store.proxyControlledByOtherExtension).toBeUndefined()
  })
})

test.describe('proxy settings changed by an extension', () => {
  test('in Chrome records that another extension took the proxy over', async () => {
    const chrome = start({ isConnected: true, currentLocation: 'ams' })
    chrome.levelOfControl = 'controlled_by_other_extensions'

    chrome.proxy.settings.onChange.fire({})
    await eventually(() => chrome.store.proxyControlledByOtherExtension).toBe(
      true
    )

    chrome.levelOfControl = 'controlled_by_this_extension'
    chrome.proxy.settings.onChange.fire({})
    await eventually(() => chrome.store.proxyControlledByOtherExtension).toBe(
      false
    )
  })

  test('in Firefox there is nothing to watch: it routes each request itself', async () => {
    const chrome = start(
      { isConnected: true, currentLocation: 'sgp' },
      'firefox'
    )

    expect(chrome.proxy.settings.onChange.listeners).toEqual([])
    expect(chrome.proxy.onRequest.listeners).toHaveLength(1)
    expect(chrome.proxy.onRequest.options).toEqual([{ urls: ['<all_urls>'] }])

    const [route] = chrome.proxy.onRequest.fire({ url: 'https://example.com/' })
    expect(await route).toEqual([
      { type: 'https', host: 'sgp-1.example', port: 443 },
    ])
  })

  test('in Chrome no request handler is set: the PAC script routes', () => {
    const chrome = start({ isConnected: true, currentLocation: 'sgp' })

    expect(chrome.proxy.onRequest.listeners).toEqual([])
    expect(chrome.proxy.settings.onChange.listeners).toHaveLength(1)
  })
})

test.describe('a proxy asking for a password', () => {
  const payingUser = {
    isPremium: true,
    username: 'ada',
    sessionAuthToken: 'token-1',
    locations: premiumLocations,
  }
  const proxy = (host) => ({ isProxy: true, challenger: { host, port: 443 } })

  // What the browser is told, in Chrome through the callback.
  const answerInChrome = (chrome, details) =>
    new Promise((resolve) => {
      chrome.webRequest.onAuthRequired.fire(details, (...answer) =>
        resolve(answer)
      )
    })

  test('in Chrome is answered through the callback, for every address', () => {
    const chrome = start()

    expect(chrome.webRequest.onAuthRequired.listeners).toHaveLength(1)
    expect(chrome.webRequest.onAuthRequired.options).toEqual([
      { urls: ['<all_urls>'] },
      ['asyncBlocking'],
    ])
  })

  test('a free server gets the free credentials', async () => {
    const chrome = start({ currentLocation: 'ams' })
    const { freeCredentials } = source('utils/constants')

    expect(freeCredentials.username).toBeTruthy()
    expect(freeCredentials.password).toBeTruthy()
    expect(await answerInChrome(chrome, proxy('ams-1.example'))).toEqual([
      { authCredentials: freeCredentials },
    ])
  })

  test('a server of a paying user gets the username and the session token', async () => {
    const chrome = start(payingUser)

    expect(await answerInChrome(chrome, proxy('nrt-1.example'))).toEqual([
      { authCredentials: { username: 'ada', password: 'token-1' } },
    ])
    // The name of a server is not case sensitive.
    expect(await answerInChrome(chrome, proxy('NRT-1.Example'))).toEqual([
      { authCredentials: { username: 'ada', password: 'token-1' } },
    ])
  })

  test('a proxy that is not one of our servers gets nothing', async () => {
    const chrome = start(payingUser)

    for (const host of ['proxy.example.com', 'nrt-1.example.com', '1vpn.org']) {
      expect(await answerInChrome(chrome, proxy(host)), host).toEqual([{}])
    }
  })

  test('a website asking for a password is left to the browser', async () => {
    const chrome = start(payingUser)

    expect(
      await answerInChrome(chrome, {
        isProxy: false,
        challenger: { host: 'nrt-1.example', port: 443 },
      })
    ).toEqual([])
  })

  test('in Firefox is answered with a promise', async () => {
    const chrome = start(payingUser, 'firefox')

    expect(chrome.webRequest.onAuthRequired.options).toEqual([
      { urls: ['<all_urls>'] },
      ['blocking'],
    ])

    const [ours] = chrome.webRequest.onAuthRequired.fire(proxy('nrt-2.example'))
    expect(await ours).toEqual({
      authCredentials: { username: 'ada', password: 'token-1' },
    })

    const [notOurs] = chrome.webRequest.onAuthRequired.fire(
      proxy('proxy.example.com')
    )
    expect(await notOurs).toEqual({})

    const [website] = chrome.webRequest.onAuthRequired.fire({ isProxy: false })
    expect(website).toBeUndefined()
  })
})

test.describe('the six-hourly alarm', () => {
  const USER_DATA = 'https://1vpn.org/api/get_user_data_web/'
  const REFRESH = 'https://1vpn.org/api/refresh_token/'
  const loggedIn = { username: 'ada', sessionAuthToken: 'token-1' }

  // The API, with what it says to a session refresh.
  const api = (refresh) =>
    stubFetch((url) => {
      if (url === USER_DATA) return { body: { username: 'ada' } }
      if (url === REFRESH) return refresh
      return {}
    })

  test('does nothing for a visitor', async () => {
    const requests = api({})
    const chrome = start()

    chrome.alarms.onAlarm.fire({ name: 'fetchUserData' })
    await settled()

    expect(requests).toEqual([])
  })

  test('refreshes the user data and the session of a logged-in user', async () => {
    const requests = api({ body: { sessionAuthToken: 'token-2' } })
    const chrome = start(loggedIn)

    chrome.alarms.onAlarm.fire({ name: 'fetchUserData' })

    await eventually(() => chrome.store.sessionAuthToken).toBe('token-2')
    expect(urls(requests).sort()).toEqual([USER_DATA, REFRESH])
    expect(requests.find((request) => request.url === REFRESH)).toMatchObject({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Token token-1',
      },
    })
    expect(chrome.store.username).toBe('ada')
  })

  test('logs out when the session is no longer accepted', async () => {
    const requests = api({ status: 401, body: { detail: 'Invalid token.' } })
    const chrome = start({ ...loggedIn, isPremium: true, isConnected: true })

    chrome.alarms.onAlarm.fire({ name: 'fetchUserData' })

    await eventually(() => chrome.store.sessionAuthToken).toBeUndefined()
    await eventually(() => urls(requests)).toContain('https://1vpn.org/logout/')
    expect(chrome.store.isPremium).toBeUndefined()
    expect(chrome.proxySettings.at(-1)).toEqual({
      cleared: true,
      scope: 'regular',
    })
  })

  test('ignores an alarm with another name', async () => {
    const requests = api({})
    const chrome = start(loggedIn)

    chrome.alarms.onAlarm.fire({ name: 'somethingElse' })
    await settled()

    expect(requests).toEqual([])
    expect(chrome.store).toEqual(loggedIn)
  })
})

test.describe('a page that starts loading', () => {
  const spoofing = {
    spoofGeolocation: true,
    isConnected: true,
    currentLocation: 'ams',
  }
  const page = { tabId: 7, url: 'https://example.com/' }

  test('gets the coordinates of the VPN location when location spoofing is on', async () => {
    const chrome = start(spoofing)

    chrome.webNavigation.onCommitted.fire(page)

    await eventually(() => chrome.injectedScripts.length).toBe(1)
    expect(chrome.injectedScripts[0]).toEqual({
      target: { tabId: 7, allFrames: true },
      world: 'MAIN',
      injectImmediately: true,
      func: source('utils/spoofGeolocation').default,
      args: [
        {
          latitude: locations.ams.latitude,
          longitude: locations.ams.longitude,
        },
      ],
    })
  })

  test('gets them from the locations of a paying user', async () => {
    const chrome = start({
      ...spoofing,
      currentLocation: 'nrt',
      locations: premiumLocations,
    })

    chrome.webNavigation.onCommitted.fire(page)

    await eventually(() => chrome.injectedScripts.length).toBe(1)
    expect(chrome.injectedScripts[0].args).toEqual([
      {
        latitude: premiumLocations.nrt.latitude,
        longitude: premiumLocations.nrt.longitude,
      },
    ])
  })

  for (const [name, stored] of [
    ['location spoofing is off', { ...spoofing, spoofGeolocation: false }],
    ['the VPN is disconnected', { ...spoofing, isConnected: false }],
    ['no location is chosen', { ...spoofing, currentLocation: '' }],
    [
      'the location is not in the list',
      { ...spoofing, currentLocation: 'xxx' },
    ],
  ]) {
    test(`is left alone when ${name}`, async () => {
      const chrome = start(stored)

      chrome.webNavigation.onCommitted.fire(page)
      await settled()

      expect(chrome.injectedScripts).toEqual([])
    })
  }

  for (const url of [
    'chrome://extensions/',
    'chrome-extension://this-extension/popup.html',
    'https://chromewebstore.google.com/detail/1vpn/abc',
  ]) {
    test(`is left alone at ${new URL(url).protocol}//${
      new URL(url).host
    }, where scripts are not allowed`, async () => {
      const chrome = start(spoofing)

      chrome.webNavigation.onCommitted.fire({ tabId: 7, url })
      await settled()

      expect(chrome.injectedScripts).toEqual([])
    })
  }
})
