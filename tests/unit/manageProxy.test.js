const vm = require('vm')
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

// src/utils/manageProxy.js: connecting, disconnecting and where requests go.

const amsHostnames = locations.ams.hosts.map((host) => host.hostname)

const PING = 'https://cloudflaircdn.com/ping/'
const FALLBACKS = [
  'https://captive.apple.com/hotspot-detect.html',
  'https://cp.cloudflare.com/generate_204',
]

// The network as the extension sees it once the proxy is set.
//   answering  the check addresses that answer through the VPN
//   fastest    the location whose servers answer the Automatic timing
//              requests; the other servers do not answer at all
const network = ({ answering = [PING], fastest } = {}) =>
  stubFetch((url) => {
    if (url === PING || FALLBACKS.includes(url)) {
      return answering.includes(url) ? {} : unreachable()
    }
    return fastest && new URL(url).hostname.startsWith(fastest)
      ? {}
      : unreachable()
  })

// What a request is sent through in Firefox: hostnames in order, or 'direct'.
const route = async (handleProxyRequest, url) => {
  const result = await handleProxyRequest({ url })
  return Array.isArray(result) ? result.map((proxy) => proxy.host) : result.type
}

// Runs a PAC script as Chrome does. dnsDomainIs is Chrome's own helper: true
// when the host ends with the domain.
const findProxy = (pacScript, host) =>
  vm.runInNewContext(`${pacScript}; FindProxyForURL`, {
    dnsDomainIs: (name, domain) => name.endsWith(domain),
  })(`https://${host}/`, host)

// The servers the last PAC script sends a normal request through.
const pacServers = (chrome, host = 'example.com') =>
  findProxy(chrome.proxySettings.at(-1).value.pacScript.data, host)
    .split(';')
    .filter(Boolean)

const serversOf = (location) =>
  location.hosts.map((host) => `HTTPS ${host.hostname}:${host.port || 443}`)

const status = (chrome) => eventually(() => chrome.store.connectionStatus)

test.describe('connect', () => {
  test('goes from connecting to connected and shows the country on the badge', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect } = load('utils/manageProxy', chrome)
    const requests = network()

    connect()
    expect(chrome.store.connectionStatus).toBe('connecting')
    expect(chrome.store.isConnected).toBeUndefined()

    await status(chrome).toBe('connected')
    expect(chrome.store.isConnected).toBe(true)
    expect(chrome.badge).toEqual({
      text: 'NL',
      textColor: '#fff',
      backgroundColor: '#22c774',
    })
    expect(requests.map((request) => request.url)).toEqual([PING])
  })

  test('in Chrome sets one PAC script that lists every server once', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect } = load('utils/manageProxy', chrome)
    network()

    connect()
    await status(chrome).toBe('connected')

    expect(chrome.proxySettings).toHaveLength(1)
    const [{ value, scope }] = chrome.proxySettings
    expect(scope).toBe('regular')
    expect(value.mode).toBe('pac_script')
    expect(value.pacScript.mandatory).toBe(true)
    expect(pacServers(chrome).sort()).toEqual(serversOf(locations.ams))
  })

  test('in Chrome keeps the 1VPN site, its backups and this machine out of the VPN', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect } = load('utils/manageProxy', chrome)
    network()

    connect()
    await status(chrome).toBe('connected')

    const pacScript = chrome.proxySettings[0].value.pacScript.data
    for (const host of [
      '1vpn.org',
      'www.1vpn.org',
      'cloudfactcdn.com',
      'cloudlogcdn.com',
      '1vpn.co',
      'onevpn.com',
      'localhost',
      '127.0.0.1',
    ]) {
      expect(findProxy(pacScript, host), host).toBe('DIRECT')
    }
    // The address of the connection check has to go through the VPN.
    expect(findProxy(pacScript, 'cloudflaircdn.com')).not.toBe('DIRECT')
  })

  test('uses the servers the API sent a paying user', async () => {
    const chrome = fakeChrome({
      currentLocation: 'nrt',
      locations: premiumLocations,
    })
    const { connect } = load('utils/manageProxy', chrome)
    network()

    connect()
    await status(chrome).toBe('connected')

    expect(pacServers(chrome).sort()).toEqual(serversOf(premiumLocations.nrt))
    expect(chrome.badge.text).toBe('JP')
  })

  test('says failed when nothing answers through the VPN, and leaves the proxy on', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect } = load('utils/manageProxy', chrome)
    const requests = network({ answering: [] })

    connect()
    await status(chrome).toBe('failed')

    expect(chrome.store.isConnected).toBe(true)
    expect(chrome.proxySettings).toHaveLength(1)
    expect(chrome.proxySettings[0].value.mode).toBe('pac_script')
    // Our own address first, then the neutral ones, one after the other.
    expect(requests.map((request) => request.url)).toEqual([PING, ...FALLBACKS])
  })

  for (const address of FALLBACKS) {
    test(`is connected when only ${
      new URL(address).hostname
    } answers`, async () => {
      const chrome = fakeChrome({ currentLocation: 'ams' })
      const { connect } = load('utils/manageProxy', chrome)
      network({ answering: [address] })

      connect()
      await status(chrome).toBe('connected')
    })
  }

  test('does not count an error page from our own address as an answer', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect } = load('utils/manageProxy', chrome)
    stubFetch((url) => (url === PING ? { status: 502 } : unreachable()))

    connect()
    await status(chrome).toBe('failed')
  })

  for (const [name, stored] of [
    ['no location is chosen', {}],
    ['the location is not in the list', { currentLocation: 'xxx' }],
    ['the location needs a paid plan', { currentLocation: 'nrt' }],
  ]) {
    test(`gives up when ${name}`, async () => {
      const chrome = fakeChrome(stored)
      const { connect } = load('utils/manageProxy', chrome)
      const requests = network()

      connect()
      await settled()

      expect(chrome.store.connectionStatus).toBeUndefined()
      expect(chrome.store.isConnected).toBeUndefined()
      expect(chrome.proxySettings).toEqual([])
      expect(requests).toEqual([])
    })
  }

  test('in Chrome refuses while another extension controls the proxy', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    chrome.levelOfControl = 'controlled_by_other_extensions'
    const { connect } = load('utils/manageProxy', chrome)
    const requests = network()

    connect()
    await eventually(() => chrome.store.proxyControlledByOtherExtension).toBe(
      true
    )
    await settled()

    expect(chrome.store.isConnected).toBe(false)
    expect(chrome.store.connectionStatus).toBeUndefined()
    expect(chrome.proxySettings).toEqual([])
    expect(requests).toEqual([])
  })

  test('a disconnect during the connect wins', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect, disconnect } = load('utils/manageProxy', chrome)
    network()

    connect()
    disconnect()
    await settled()

    expect(chrome.store.isConnected).toBe(false)
    expect(chrome.store.connectionStatus).toBeUndefined()
    expect(chrome.proxySettings.map((details) => details.value.mode)).toEqual([
      'direct',
    ])
  })

  test('a second connect replaces the first', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect } = load('utils/manageProxy', chrome)
    network()

    connect()
    chrome.store.currentLocation = 'sgp'
    connect()
    await status(chrome).toBe('connected')
    await settled()

    expect(chrome.proxySettings).toHaveLength(1)
    expect(pacServers(chrome)).toEqual(serversOf(locations.sgp))
    expect(chrome.badge.text).toBe('SG')
  })

  test('with refresh, sets the servers again without a new connecting state or check', async () => {
    const chrome = fakeChrome({
      currentLocation: 'nrt',
      locations: premiumLocations,
      isConnected: true,
      connectionStatus: 'connected',
    })
    const { connect } = load('utils/manageProxy', chrome)
    const requests = network({ answering: [] })

    connect({ refresh: true })
    expect(chrome.store.connectionStatus).toBe('connected')
    await eventually(() => chrome.proxySettings.length).toBe(1)
    await settled()

    expect(pacServers(chrome).sort()).toEqual(serversOf(premiumLocations.nrt))
    expect(chrome.store.connectionStatus).toBe('connected')
    // One request through the new servers, so the browser signs in to them.
    expect(requests.map((request) => request.url)).toEqual([PING])
  })

  test('a refresh keeps the servers in the order picked at connect', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect } = load('utils/manageProxy', chrome)
    network()

    connect()
    await status(chrome).toBe('connected')
    const atConnect = pacServers(chrome)
    expect([...atConnect].sort()).toEqual(serversOf(locations.ams).sort())

    for (let refreshes = 1; refreshes <= 5; refreshes++) {
      connect({ refresh: true })
      await eventually(() => chrome.proxySettings.length).toBe(1 + refreshes)
      await settled()

      expect(pacServers(chrome)).toEqual(atConnect)
    }
  })

  test('a refresh puts a new server last and leaves out one that is gone', async () => {
    const chrome = fakeChrome({
      currentLocation: 'ams',
      isConnected: true,
      connectionStatus: 'connected',
      proxyHostOrder: {
        cityCode: 'ams',
        hostnames: ['ams-3.example', 'ams-1.example', 'ams-2.example'],
      },
      locations: {
        ams: {
          ...locations.ams,
          hosts: [
            { hostname: 'ams-9.example' },
            { hostname: 'ams-1.example' },
            { hostname: 'ams-3.example' },
          ],
        },
      },
    })
    const { connect } = load('utils/manageProxy', chrome)
    network()

    connect({ refresh: true })
    await eventually(() => chrome.proxySettings.length).toBe(1)
    await settled()

    const hostnames = ['ams-3.example', 'ams-1.example', 'ams-9.example']
    expect(pacServers(chrome)).toEqual(
      hostnames.map((hostname) => `HTTPS ${hostname}:443`)
    )
    expect(chrome.store.proxyHostOrder).toEqual({ cityCode: 'ams', hostnames })
  })

  test('in Firefox a refresh keeps the saved order too', async () => {
    const hostnames = [...amsHostnames].reverse()
    const chrome = fakeChrome({
      currentLocation: 'ams',
      isConnected: true,
      connectionStatus: 'connected',
      proxyHostOrder: { cityCode: 'ams', hostnames },
    })
    const { connect, handleProxyRequest } = load(
      'utils/manageProxy',
      chrome,
      'firefox'
    )
    const requests = network()

    connect({ refresh: true })
    await eventually(() => requests.length).toBe(1)
    await settled()

    expect(chrome.store.proxyHostOrder).toEqual({ cityCode: 'ams', hostnames })
    expect(await route(handleProxyRequest, 'https://example.com/')).toEqual(
      hostnames
    )
  })

  test('in Chrome the server that is tried first changes from one connect to the next', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect } = load('utils/manageProxy', chrome)
    network()

    const triedFirst = new Set()
    for (let connects = 1; connects <= 40; connects += 1) {
      connect()
      await eventually(() => chrome.proxySettings.length).toBe(connects)
      triedFirst.add(pacServers(chrome)[0])
    }

    expect(triedFirst.size).toBeGreaterThan(1)
  })

  test('a check that a newer connect has overtaken reports nothing', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect } = load('utils/manageProxy', chrome)

    // The first check gets no answer until the second connect is done.
    let failFirstCheck
    const firstCheck = new Promise((resolve, reject) => {
      failFirstCheck = reject
    })
    let checks = 0
    stubFetch((url) => {
      if (url !== PING) return unreachable()
      checks += 1
      return checks === 1 ? firstCheck : {}
    })

    connect()
    await eventually(() => checks).toBe(1)
    connect()
    await status(chrome).toBe('connected')

    failFirstCheck(new TypeError('Failed to fetch'))
    await settled()

    expect(chrome.store.connectionStatus).toBe('connected')
  })

  test('a refresh during the check does not lose the answer of the check', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect } = load('utils/manageProxy', chrome)

    let answerCheck
    const check = new Promise((resolve) => {
      answerCheck = resolve
    })
    let pings = 0
    stubFetch((url) => {
      if (url !== PING) return unreachable()
      pings += 1
      return pings === 1 ? check : {}
    })

    connect()
    await eventually(() => pings).toBe(1)
    // The user data arrives while the check is on its way.
    connect({ refresh: true })
    await eventually(() => chrome.proxySettings.length).toBe(2)
    expect(chrome.store.connectionStatus).toBe('connecting')

    answerCheck({})
    await status(chrome).toBe('connected')
  })
})

test.describe('connect with Automatic on', () => {
  test('picks the location that answers first', async () => {
    const chrome = fakeChrome({
      currentLocation: 'ams',
      automaticLocation: true,
    })
    const { connect } = load('utils/manageProxy', chrome)
    const requests = network({ fastest: 'sgp' })

    connect()
    await status(chrome).toBe('connected')

    expect(chrome.store.currentLocation).toBe('sgp')
    expect(pacServers(chrome)).toEqual(serversOf(locations.sgp))
    expect(chrome.badge.text).toBe('SG')

    // At most two servers of each location are timed, never a locked one.
    const timed = requests
      .map((request) => new URL(request.url).hostname)
      .filter((hostname) => hostname.endsWith('.example'))
    expect(timed.filter((hostname) => hostname.startsWith('ams'))).toHaveLength(
      2
    )
    expect(timed.filter((hostname) => hostname.startsWith('sgp'))).toHaveLength(
      1
    )
    expect(timed).toHaveLength(3)
  })

  test('stays on the chosen location when no server answers', async () => {
    const chrome = fakeChrome({
      currentLocation: 'sgp',
      automaticLocation: true,
    })
    const { connect } = load('utils/manageProxy', chrome)
    network()

    connect()
    await status(chrome).toBe('connected')

    expect(chrome.store.currentLocation).toBe('sgp')
    expect(pacServers(chrome)).toEqual(serversOf(locations.sgp))
  })

  test('takes the first location with servers when the chosen one has none', async () => {
    const chrome = fakeChrome({
      currentLocation: 'nrt',
      automaticLocation: true,
    })
    const { connect } = load('utils/manageProxy', chrome)
    network()

    connect()
    await status(chrome).toBe('connected')

    expect(chrome.store.currentLocation).toBe('ams')
  })

  test('gives up when no location has servers', async () => {
    const chrome = fakeChrome({
      currentLocation: 'nrt',
      automaticLocation: true,
      locations: { nrt: locations.nrt },
    })
    const { connect } = load('utils/manageProxy', chrome)
    network()

    connect()
    await settled()

    expect(chrome.store.connectionStatus).toBeUndefined()
    expect(chrome.store.isConnected).toBeUndefined()
    expect(chrome.proxySettings).toEqual([])
  })

  test('does not pick again on a connect while connected', async () => {
    const chrome = fakeChrome({
      currentLocation: 'ams',
      automaticLocation: true,
      isConnected: true,
    })
    const { connect } = load('utils/manageProxy', chrome)
    const requests = network({ fastest: 'sgp' })

    connect()
    await status(chrome).toBe('connected')

    expect(chrome.store.currentLocation).toBe('ams')
    expect(requests.map((request) => request.url)).toEqual([PING])
  })

  test('picks again while connected when asked to, timing the servers outside the VPN', async () => {
    const chrome = fakeChrome({
      currentLocation: 'ams',
      automaticLocation: true,
      isConnected: true,
    })
    const { connect } = load('utils/manageProxy', chrome)
    const requests = network({ fastest: 'sgp' })

    connect({ repick: true })
    await status(chrome).toBe('connected')

    expect(chrome.store.currentLocation).toBe('sgp')
    expect(chrome.proxySettings).toHaveLength(2)

    // First the current servers stay, with the timed servers reached directly.
    const [whileTiming, afterwards] = chrome.proxySettings.map(
      (details) => details.value.pacScript.data
    )
    const timed = requests
      .map((request) => new URL(request.url).hostname)
      .filter((hostname) => hostname.endsWith('.example'))
    expect(timed.length).toBeGreaterThan(0)
    for (const hostname of timed) {
      expect(findProxy(whileTiming, hostname), hostname).toBe('DIRECT')
    }
    expect(findProxy(whileTiming, 'example.com').split(';').sort()).toEqual(
      ['', ...serversOf(locations.ams)].sort()
    )

    // Then the servers of the location that was picked.
    expect(findProxy(afterwards, 'example.com')).toBe(
      'HTTPS sgp-1.example:443;'
    )
    expect(findProxy(afterwards, timed[0])).not.toBe('DIRECT')
  })

  test('in Firefox picks again without touching the proxy settings', async () => {
    const chrome = fakeChrome({
      currentLocation: 'ams',
      automaticLocation: true,
      isConnected: true,
    })
    const { connect } = load('utils/manageProxy', chrome, 'firefox')
    network({ fastest: 'sgp' })

    connect({ repick: true })
    await status(chrome).toBe('connected')

    expect(chrome.store.currentLocation).toBe('sgp')
    expect(chrome.store.proxyHostOrder).toEqual({
      cityCode: 'sgp',
      hostnames: ['sgp-1.example'],
    })
    expect(chrome.proxySettings).toEqual([])
  })
})

test.describe('checkConnection', () => {
  test('turns a failed connection into connected once the VPN answers', async () => {
    const chrome = fakeChrome({
      currentLocation: 'ams',
      isConnected: true,
      connectionStatus: 'failed',
    })
    const { checkConnection } = load('utils/manageProxy', chrome)
    network()

    await checkConnection()

    expect(chrome.store.connectionStatus).toBe('connected')
  })

  test('turns a connection into failed when the VPN stops answering', async () => {
    const chrome = fakeChrome({
      currentLocation: 'ams',
      isConnected: true,
      connectionStatus: 'connected',
    })
    const { checkConnection } = load('utils/manageProxy', chrome)
    network({ answering: [] })

    await checkConnection()

    expect(chrome.store.connectionStatus).toBe('failed')
  })

  test('says nothing while disconnected', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams', isConnected: false })
    const { checkConnection } = load('utils/manageProxy', chrome)
    network()

    await checkConnection()

    expect(chrome.store.connectionStatus).toBeUndefined()
  })

  test('says nothing when a disconnect came in during the check', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams', isConnected: true })
    const { checkConnection, disconnect } = load('utils/manageProxy', chrome)
    network()

    const check = checkConnection()
    disconnect()
    await check

    expect(chrome.store.connectionStatus).toBeUndefined()
  })
})

test.describe('disconnect', () => {
  const connectedState = {
    currentLocation: 'ams',
    isConnected: true,
    connectionStatus: 'connected',
    proxyControlledByOtherExtension: true,
  }

  test('in Chrome switches the proxy off and clears the state', async () => {
    const chrome = fakeChrome(connectedState)
    chrome.badge.text = 'NL'
    const { disconnect } = load('utils/manageProxy', chrome)

    disconnect()

    expect(chrome.proxySettings).toEqual([
      { value: { mode: 'direct', rules: {} }, scope: 'regular' },
    ])
    expect(chrome.store.isConnected).toBe(false)
    expect(chrome.store.proxyControlledByOtherExtension).toBe(false)
    expect(chrome.store.connectionStatus).toBeUndefined()
    expect(chrome.badge.text).toBe('')
    // The location stays chosen for the next connect.
    expect(chrome.store.currentLocation).toBe('ams')
  })

  test('in Firefox clears the state, which is all its request handler looks at', async () => {
    const chrome = fakeChrome({ ...connectedState, locations })
    const { disconnect, handleProxyRequest } = load(
      'utils/manageProxy',
      chrome,
      'firefox'
    )

    expect(await route(handleProxyRequest, 'https://example.com/')).toEqual(
      amsHostnames
    )
    disconnect()

    expect(chrome.proxySettings).toEqual([])
    expect(chrome.store.isConnected).toBe(false)
    expect(chrome.store.connectionStatus).toBeUndefined()
    expect(chrome.badge.text).toBe('')
    expect(await route(handleProxyRequest, 'https://example.com/')).toBe(
      'direct'
    )
  })
})

test.describe('syncProxyControl', () => {
  for (const [isConnected, levelOfControl, expected] of [
    [true, 'controlled_by_other_extensions', true],
    [true, 'controlled_by_this_extension', false],
    [true, 'controllable_by_this_extension', false],
    [false, 'controlled_by_other_extensions', false],
  ]) {
    test(`${
      isConnected ? 'connected' : 'disconnected'
    } and ${levelOfControl}: ${expected}`, async () => {
      const chrome = fakeChrome({ isConnected })
      chrome.levelOfControl = levelOfControl
      const { syncProxyControl } = load('utils/manageProxy', chrome)

      await syncProxyControl()

      expect(chrome.store.proxyControlledByOtherExtension).toBe(expected)
    })
  }

  test('does nothing in Firefox, where the proxy is not a shared setting', async () => {
    const chrome = fakeChrome({ isConnected: true })
    chrome.levelOfControl = 'controlled_by_other_extensions'
    const { syncProxyControl } = load('utils/manageProxy', chrome, 'firefox')

    await syncProxyControl()

    expect(chrome.store.proxyControlledByOtherExtension).toBeUndefined()
  })
})

test.describe('isOwnProxyHost', () => {
  test('knows the servers of the bundled list and of the stored list', () => {
    const { isOwnProxyHost } = load('utils/manageProxy', fakeChrome())

    expect(isOwnProxyHost('ams-1.example', undefined)).toBe(true)
    expect(isOwnProxyHost('AMS-1.Example', undefined)).toBe(true)
    expect(isOwnProxyHost('nrt-1.example', undefined)).toBe(false)
    expect(isOwnProxyHost('nrt-1.example', premiumLocations)).toBe(true)
    // A stored list does not hide the bundled one.
    expect(isOwnProxyHost('sgp-1.example', { nrt: premiumLocations.nrt })).toBe(
      true
    )
  })

  test('does not know any other host', () => {
    const { isOwnProxyHost } = load('utils/manageProxy', fakeChrome())

    for (const hostname of [
      'example.com',
      'ams-1.example.com',
      'evil-ams-1.example',
      '1vpn.org',
      '',
    ]) {
      expect(isOwnProxyHost(hostname, premiumLocations), hostname).toBe(false)
    }
  })
})

// Firefox has no PAC script: it asks the extension for every request.
test.describe('the Firefox request handler', () => {
  const connected = (more) =>
    fakeChrome({ isConnected: true, currentLocation: 'ams', ...more })
  const handlerFor = (chrome) =>
    load('utils/manageProxy', chrome, 'firefox').handleProxyRequest

  test('sends every request through the servers in the order saved at connect', async () => {
    const order = [...amsHostnames].reverse()
    const handleProxyRequest = handlerFor(
      connected({ proxyHostOrder: { cityCode: 'ams', hostnames: order } })
    )

    expect(await route(handleProxyRequest, 'https://example.com/')).toEqual(
      order
    )
    expect(await route(handleProxyRequest, 'http://example.org/page')).toEqual(
      order
    )
    expect(await handleProxyRequest({ url: 'https://example.com/' })).toEqual(
      order.map((hostname) => ({
        type: 'https',
        host: hostname,
        port: hostname === 'ams-5.example' ? 8443 : 443,
      }))
    )
  })

  test('connect saves one order of the servers and requests follow it', async () => {
    const chrome = fakeChrome({ currentLocation: 'ams' })
    const { connect, handleProxyRequest } = load(
      'utils/manageProxy',
      chrome,
      'firefox'
    )
    network()

    connect()
    await status(chrome).toBe('connected')

    const saved = chrome.store.proxyHostOrder
    expect(saved.cityCode).toBe('ams')
    expect([...saved.hostnames].sort()).toEqual(amsHostnames)

    for (const url of ['https://example.com/', 'https://example.org/']) {
      expect(await route(handleProxyRequest, url)).toEqual(saved.hostnames)
    }
    expect(chrome.proxySettings).toEqual([])
  })

  test('puts a server that is not in the saved order last', async () => {
    const handleProxyRequest = handlerFor(
      connected({
        proxyHostOrder: {
          cityCode: 'ams',
          hostnames: ['ams-4.example', 'ams-2.example'],
        },
      })
    )

    expect(await route(handleProxyRequest, 'https://example.com/')).toEqual([
      'ams-4.example',
      'ams-2.example',
      'ams-1.example',
      'ams-3.example',
      'ams-5.example',
    ])
  })

  test('ignores an order saved for another location', async () => {
    const handleProxyRequest = handlerFor(
      connected({
        proxyHostOrder: {
          cityCode: 'sgp',
          hostnames: [...amsHostnames].reverse(),
        },
      })
    )

    expect(await route(handleProxyRequest, 'https://example.com/')).toEqual(
      amsHostnames
    )
  })

  test('uses the servers the API sent a paying user', async () => {
    const handleProxyRequest = handlerFor(
      connected({ currentLocation: 'nrt', locations: premiumLocations })
    )

    expect(await route(handleProxyRequest, 'https://example.com/')).toEqual([
      'nrt-1.example',
      'nrt-2.example',
    ])
  })

  test('keeps the 1VPN site, its backups and this machine out of the VPN', async () => {
    const handleProxyRequest = handlerFor(connected())

    for (const url of [
      'https://1vpn.org/account/',
      'https://www.1vpn.org/',
      'https://cloudfactcdn.com/api/get_user_data_web/',
      'https://cloudlogcdn.com/',
      'https://1vpn.co/',
      'https://onevpn.com/',
      'http://localhost:3000/',
      'http://127.0.0.1:8080/',
    ]) {
      expect(await route(handleProxyRequest, url), url).toBe('direct')
    }
    // The address of the connection check has to go through the VPN.
    expect(
      await route(handleProxyRequest, 'https://cloudflaircdn.com/ping/')
    ).toEqual(amsHostnames)
  })

  test('an address that only ends like one of ours goes through the VPN', async () => {
    const handleProxyRequest = handlerFor(connected())

    for (const url of [
      'https://not1vpn.org/',
      'https://my1vpn.co/',
      'https://notlocalhost/',
    ]) {
      expect(await route(handleProxyRequest, url), url).toEqual(amsHostnames)
    }
  })

  test('reaches the VPN servers themselves directly, so Automatic can time them', async () => {
    const handleProxyRequest = handlerFor(
      connected({ locations: premiumLocations })
    )

    for (const url of [
      'https://sgp-1.example/',
      'https://nrt-2.example:443/',
    ]) {
      expect(await route(handleProxyRequest, url), url).toBe('direct')
    }
  })

  test('sends nothing through the servers while disconnected', async () => {
    const handleProxyRequest = handlerFor(
      fakeChrome({ isConnected: false, currentLocation: 'ams' })
    )

    expect(await route(handleProxyRequest, 'https://example.com/')).toBe(
      'direct'
    )
  })

  for (const [name, currentLocation] of [
    ['needs a paid plan', 'nrt'],
    ['is not in the list', 'xxx'],
    ['is missing', undefined],
  ]) {
    test(`goes direct when the location ${name}`, async () => {
      const handleProxyRequest = handlerFor(connected({ currentLocation }))

      expect(await route(handleProxyRequest, 'https://example.com/')).toBe(
        'direct'
      )
    })
  }
})
