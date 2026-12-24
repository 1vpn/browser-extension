const {
  test,
  expect,
  locations,
  fakeChrome,
  load,
  stubFetch,
  unreachable,
} = require('./support')

// src/utils/automaticLocation.js: which servers Automatic times, and which
// location wins.

const realSetTimeout = setTimeout
const wait = (ms) => new Promise((resolve) => realSetTimeout(resolve, ms))

const loadAutomatic = () => load('utils/automaticLocation', fakeChrome())

test.describe('getProbeTargets', () => {
  test('takes at most two servers from each location that has servers', () => {
    const { getProbeTargets } = loadAutomatic()

    const targets = getProbeTargets(locations)

    const ofCity = (cityCode) =>
      targets.filter((target) => target.cityCode === cityCode)
    expect(ofCity('ams')).toHaveLength(2)
    expect(ofCity('sgp')).toEqual([
      { cityCode: 'sgp', hostname: 'sgp-1.example', port: 443 },
    ])
    expect(ofCity('nrt')).toEqual([])
    expect(targets).toHaveLength(3)

    const [first, second] = ofCity('ams').map((target) => target.hostname)
    const amsHostnames = locations.ams.hosts.map((host) => host.hostname)
    expect(amsHostnames).toContain(first)
    expect(amsHostnames).toContain(second)
    expect(first).not.toBe(second)
  })

  test('keeps the port of a server, and uses 443 when it has none', () => {
    const { getProbeTargets } = loadAutomatic()

    const targets = getProbeTargets({
      ams: {
        cityCode: 'ams',
        hosts: [
          { hostname: 'a.example', port: 8443 },
          { hostname: 'b.example' },
        ],
      },
    })

    expect(
      targets.sort((a, b) => a.hostname.localeCompare(b.hostname))
    ).toEqual([
      { cityCode: 'ams', hostname: 'a.example', port: 8443 },
      { cityCode: 'ams', hostname: 'b.example', port: 443 },
    ])
  })

  test('takes different servers from one time to the next', () => {
    const { getProbeTargets } = loadAutomatic()
    const before = JSON.stringify(locations)

    const seen = new Set()
    for (let i = 0; i < 300; i += 1) {
      for (const target of getProbeTargets({ ams: locations.ams })) {
        seen.add(target.hostname)
      }
    }

    expect([...seen].sort()).toEqual(
      locations.ams.hosts.map((host) => host.hostname)
    )
    // The list it was given is left as it was.
    expect(JSON.stringify(locations)).toBe(before)
  })

  test('gives nothing when there are no locations', () => {
    const { getProbeTargets } = loadAutomatic()

    expect(getProbeTargets(undefined)).toEqual([])
    expect(getProbeTargets(null)).toEqual([])
    expect(getProbeTargets({})).toEqual([])
  })
})

test.describe('pickFastestLocation', () => {
  const targets = [
    { cityCode: 'ams', hostname: 'ams-1.example', port: 443 },
    { cityCode: 'ams', hostname: 'ams-2.example', port: 443 },
    { cityCode: 'sgp', hostname: 'sgp-1.example', port: 8443 },
  ]

  // Servers that answer after the milliseconds given for their location, or
  // not at all when the location is left out.
  const servers = (delays) =>
    stubFetch(async (url) => {
      const cityCode = new URL(url).hostname.slice(0, 3)
      if (!(cityCode in delays)) unreachable()
      await wait(delays[cityCode])
    })

  // A server that keeps the request open until it is cancelled.
  const silent = (url, { signal }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')))
    })

  test('answers with the location of the server that responds first', async () => {
    const { pickFastestLocation } = loadAutomatic()
    servers({ ams: 60, sgp: 5 })

    expect(await pickFastestLocation(targets)).toBe('sgp')
  })

  test('firstToAnswer gives the server itself, or nothing', async () => {
    const { firstToAnswer } = loadAutomatic()
    servers({ ams: 60, sgp: 5 })
    expect(await firstToAnswer(targets)).toEqual(targets[2])

    servers({})
    expect(await firstToAnswer(targets)).toBeNull()
  })

  test('asks every server at once, without cookies or cache', async () => {
    const { pickFastestLocation } = loadAutomatic()
    const requests = servers({ ams: 5, sgp: 5 })

    await pickFastestLocation(targets)

    expect(requests.map((request) => request.url)).toEqual([
      'https://ams-1.example:443/',
      'https://ams-2.example:443/',
      'https://sgp-1.example:8443/',
    ])
    for (const request of requests) {
      expect(request).toMatchObject({
        mode: 'no-cors',
        cache: 'no-store',
        credentials: 'omit',
      })
    }
  })

  test('passes over servers that fail and takes one that answers', async () => {
    const { pickFastestLocation } = loadAutomatic()
    servers({ ams: 30 })

    expect(await pickFastestLocation(targets)).toBe('ams')
  })

  test('answers with nothing, at once, when every server fails', async () => {
    const { pickFastestLocation } = loadAutomatic()
    servers({})
    const started = Date.now()

    expect(await pickFastestLocation(targets)).toBeNull()
    expect(Date.now() - started).toBeLessThan(1000)
  })

  test('answers with nothing for an empty list', async () => {
    const { pickFastestLocation } = loadAutomatic()
    const requests = servers({ ams: 5 })

    expect(await pickFastestLocation([])).toBeNull()
    expect(requests).toEqual([])
  })

  test('cancels the other requests once a server has answered', async () => {
    const { pickFastestLocation } = loadAutomatic()
    const requests = stubFetch((url, options) =>
      url.includes('sgp') ? {} : silent(url, options)
    )

    expect(await pickFastestLocation(targets)).toBe('sgp')
    expect(requests.map((request) => request.signal.aborted)).toEqual([
      true,
      true,
      true,
    ])
  })

  test('gives up after 4 seconds when no server answers', async () => {
    const { pickFastestLocation } = loadAutomatic()
    // Four-second waits end at once in this test.
    const waits = []
    global.setTimeout = (callback, delay, ...args) => {
      waits.push(delay)
      return realSetTimeout(callback, delay === 4000 ? 0 : delay, ...args)
    }
    const requests = stubFetch(silent)

    expect(await pickFastestLocation(targets)).toBeNull()
    expect(waits).toContain(4000)
    expect(requests.every((request) => request.signal.aborted)).toBe(true)
  })
})
