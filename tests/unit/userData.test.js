const {
  test,
  expect,
  locations,
  premiumLocations,
  fakeChrome,
  load,
  stubFetch,
  unreachable,
  settled,
  eventually,
} = require('./support')

// src/utils/userData.js and src/utils/logout.js: what the extension learns
// about the user from the API, and how it forgets it.

const USER_DATA = 'https://1vpn.org/api/get_user_data_web/'

// The API answering the user data request with `user`. Everything else (the
// connection check, the logout page) answers with an empty page.
const api = (user, status = 200) =>
  stubFetch((url) => (url === USER_DATA ? { status, body: user } : {}))

const urls = (requests) => requests.map((request) => request.url)

const loggedIn = {
  username: 'ada',
  sessionAuthToken: 'token-1',
  isPremium: true,
  locations: premiumLocations,
  currentLocation: 'nrt',
}

test.describe('fetchUserData', () => {
  const fetchUserDataWith = (stored) => {
    const chrome = fakeChrome(stored)
    load('utils/userData', chrome).fetchUserData()
    return chrome
  }

  test('asks as a visitor when nobody is logged in', async () => {
    const requests = api({})
    const chrome = fetchUserDataWith()

    await eventually(() => requests.length).toBe(1)
    await settled()

    expect(requests[0]).toMatchObject({
      url: USER_DATA,
      method: 'POST',
      body: '{}',
    })
    expect(requests[0].headers).toEqual({ 'Content-Type': 'application/json' })
    // Nothing about a user, only the API address that answered.
    expect(chrome.store).toEqual({
      activeUrl: '1vpn.org',
      primaryApiUnreachable: false,
    })
    expect(requests).toHaveLength(1)
  })

  test('sends the session token of a logged-in user', async () => {
    const requests = api({ username: 'ada' })
    fetchUserDataWith(loggedIn)

    await eventually(() => requests.length).toBeGreaterThan(0)

    expect(requests[0].headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Token token-1',
    })
  })

  test('stores what the API says about the user', async () => {
    api({
      username: 'ada',
      isPremium: true,
      sessionAuthToken: 'token-2',
      locations: Object.values(premiumLocations),
    })
    const chrome = fetchUserDataWith()

    await eventually(() => chrome.store.username).toBe('ada')

    expect(chrome.store.isPremium).toBe(true)
    expect(chrome.store.sessionAuthToken).toBe('token-2')
    // The API sends a list. It is stored by city code.
    expect(chrome.store.locations).toEqual(premiumLocations)
  })

  test('leaves out a location that has no city code', async () => {
    api({
      username: 'ada',
      locations: [locations.ams, null, { city: 'Nowhere' }, locations.sgp],
    })
    const chrome = fetchUserDataWith()

    await eventually(() => chrome.store.username).toBe('ada')

    expect(Object.keys(chrome.store.locations)).toEqual(['ams', 'sgp'])
  })

  test('keeps a location list that already goes by city code', async () => {
    api({ username: 'ada', locations: premiumLocations })
    const chrome = fetchUserDataWith()

    await eventually(() => chrome.store.username).toBe('ada')

    expect(chrome.store.locations).toEqual(premiumLocations)
  })

  test('gives a connected paying user the servers from the API right away', async () => {
    api({
      username: 'ada',
      isPremium: true,
      locations: Object.values(premiumLocations),
    })
    // Still on the bundled list, where Tokyo has no servers.
    const chrome = fetchUserDataWith({
      ...loggedIn,
      locations: undefined,
      isConnected: true,
      connectionStatus: 'connected',
    })

    await eventually(() => chrome.proxySettings.length).toBe(1)
    await settled()

    const pacScript = chrome.proxySettings[0].value.pacScript.data
    expect(pacScript).toContain('HTTPS nrt-1.example:443;')
    expect(pacScript).toContain('HTTPS nrt-2.example:443;')
    expect(chrome.store.connectionStatus).toBe('connected')
    expect(chrome.store.isConnected).toBe(true)
  })

  for (const [name, user, stored] of [
    [
      'a paying user who is disconnected',
      { username: 'ada', isPremium: true },
      { ...loggedIn, isConnected: false },
    ],
    [
      'a connected user without a paid plan',
      { username: 'ada', isPremium: false },
      { username: 'ada', currentLocation: 'ams', isConnected: true },
    ],
  ]) {
    test(`leaves the proxy alone for ${name}`, async () => {
      const requests = api(user)
      const chrome = fetchUserDataWith(stored)

      await eventually(() => chrome.store.isPremium).toBe(user.isPremium)
      await settled()

      expect(chrome.proxySettings).toEqual([])
      expect(urls(requests)).toEqual([USER_DATA])
    })
  }

  for (const [name, user, status] of [
    ['the API no longer knows the user', {}, 200],
    ['the session is refused', { detail: 'Invalid token.' }, 401],
  ]) {
    test(`logs out when ${name}`, async () => {
      const requests = api(user, status)
      const chrome = fetchUserDataWith({ ...loggedIn, isConnected: true })

      await eventually(() => chrome.store.username).toBeUndefined()
      await settled()

      expect(chrome.store.sessionAuthToken).toBeUndefined()
      expect(chrome.store.isPremium).toBeUndefined()
      expect(chrome.store.isConnected).toBeUndefined()
      expect(chrome.proxySettings.at(-1)).toEqual({
        cleared: true,
        scope: 'regular',
      })
      expect(urls(requests)).toContain('https://1vpn.org/logout/')
    })
  }

  test('does not log a visitor out', async () => {
    const requests = api({})
    const chrome = fetchUserDataWith({ currentLocation: 'sgp', rated: true })

    await eventually(() => requests.length).toBe(1)
    await settled()

    expect(urls(requests)).toEqual([USER_DATA])
    expect(chrome.store.currentLocation).toBe('sgp')
    expect(chrome.proxySettings).toEqual([])
  })

  test('keeps the user logged in while the API cannot be reached', async () => {
    const requests = stubFetch(unreachable)
    const chrome = fetchUserDataWith({ ...loggedIn, isConnected: true })

    await eventually(() => requests.length).toBe(5)
    await settled()

    expect(chrome.store).toEqual({ ...loggedIn, isConnected: true })
    expect(chrome.proxySettings).toEqual([])
  })
})

test.describe('logout', () => {
  const logoutWith = (stored, browser) => {
    const chrome = fakeChrome(stored)
    load('utils/logout', chrome, browser).default()
    return chrome
  }

  const settings = {
    installDate: 1700000000000,
    upgradeOptionPickedAt: 1700000001000,
    spoofGeolocation: true,
    disableWebRtc: true,
    bypassLocalNetwork: true,
    automaticLocation: true,
    language: 'de',
    rated: true,
    ratingPromptShown: true,
    shownBlockedServersWarningModal: true,
  }

  test('forgets the account and the connection, and keeps the settings', async () => {
    api({})
    const chrome = logoutWith({
      ...loggedIn,
      ...settings,
      isConnected: true,
      connectionStatus: 'connected',
      proxyHostOrder: { cityCode: 'nrt', hostnames: ['nrt-1.example'] },
    })

    await eventually(() => chrome.store.username).toBeUndefined()
    await settled()

    for (const key of [
      'sessionAuthToken',
      'isPremium',
      'locations',
      'isConnected',
      'connectionStatus',
      'proxyHostOrder',
    ]) {
      expect(chrome.store[key], key).toBeUndefined()
    }
    expect(chrome.store).toMatchObject(settings)
  })

  test('goes back to the first location of the bundled list', async () => {
    api({})
    const chrome = logoutWith(loggedIn)

    await eventually(() => chrome.store.currentLocation).toBe('ams')
  })

  test('goes back to Automatic, whether a location was picked by hand or never', async () => {
    api({})

    for (const automaticLocation of [false, undefined]) {
      const chrome = logoutWith({ ...loggedIn, automaticLocation })

      await eventually(() => chrome.store.automaticLocation).toBe(true)
    }
  })

  test('in Chrome gives the proxy setting back and clears the badge', async () => {
    api({})
    const chrome = fakeChrome({ ...loggedIn, isConnected: true })
    chrome.badge.text = 'JP'

    load('utils/logout', chrome).default()
    await eventually(() => chrome.store.username).toBeUndefined()

    expect(chrome.proxySettings).toEqual([{ cleared: true, scope: 'regular' }])
    expect(chrome.badge.text).toBe('')
  })

  test('in Firefox ends the connection without proxy settings', async () => {
    api({})
    const chrome = logoutWith({ ...loggedIn, isConnected: true }, 'firefox')

    await eventually(() => chrome.store.username).toBeUndefined()
    await settled()

    expect(chrome.store.isConnected).toBeUndefined()
    expect(chrome.proxySettings).toEqual([])
  })

  test('tells the site to end the session', async () => {
    const requests = api({})
    logoutWith(loggedIn)

    await eventually(() => requests.length).toBe(1)

    expect(requests[0]).toMatchObject({
      url: 'https://1vpn.org/logout/',
      method: 'GET',
    })
  })

  test('uses the backup address when that is the one in use, and keeps it', async () => {
    const requests = api({})
    const chrome = logoutWith({ ...loggedIn, activeUrl: 'cloudfactcdn.com' })

    await eventually(() => requests.length).toBe(1)
    await settled()

    expect(urls(requests)).toEqual(['https://cloudfactcdn.com/logout/'])
    expect(chrome.store.activeUrl).toBe('cloudfactcdn.com')
  })
})
