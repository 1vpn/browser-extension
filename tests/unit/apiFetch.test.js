const {
  test,
  expect,
  fakeChrome,
  load,
  stubFetch,
  unreachable,
  settled,
  eventually,
} = require('./support')

// src/utils/apiFetch.js: an API call that moves on to the backup addresses
// when the main one does not answer.

const MAIN = '1vpn.org'
const BACKUPS = ['cloudfactcdn.com', 'cloudlogcdn.com', '1vpn.co', 'onevpn.com']

const realSetTimeout = setTimeout

// An API where each address answers every request with the status given for
// it. An address that is left out cannot be reached.
const api = (statuses) =>
  stubFetch((url) => {
    const status = statuses[new URL(url).hostname]
    return status ? { status, body: { from: url } } : unreachable()
  })

const urls = (requests) => requests.map((request) => request.url)
const endpoint = (host) => `https://${host}/api/get_user_data_web/`
const allUp = Object.fromEntries([MAIN, ...BACKUPS].map((host) => [host, 200]))

const apiFetchWith = (stored) => {
  const chrome = fakeChrome(stored)
  return { chrome, apiFetch: load('utils/apiFetch', chrome).default }
}

test('asks the main address, with the options it was given', async () => {
  const { chrome, apiFetch } = apiFetchWith()
  const requests = api(allUp)

  const response = await apiFetch('get_user_data_web', {
    method: 'POST',
    headers: { Authorization: 'Token abc' },
    body: '{}',
  })

  expect(response.ok).toBe(true)
  expect(await response.json()).toEqual({ from: endpoint(MAIN) })
  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({
    url: endpoint(MAIN),
    method: 'POST',
    headers: { Authorization: 'Token abc' },
    body: '{}',
  })
  expect(chrome.store).toEqual({
    activeUrl: MAIN,
    primaryApiUnreachable: false,
  })
})

test('moves on to the backups, in their order, when an address cannot be reached', async () => {
  const { chrome, apiFetch } = apiFetchWith()
  const requests = api({ [BACKUPS[1]]: 200, [BACKUPS[2]]: 200 })

  const response = await apiFetch('get_user_data_web')

  expect(await response.json()).toEqual({ from: endpoint(BACKUPS[1]) })
  expect(urls(requests).slice(0, 3)).toEqual([
    endpoint(MAIN),
    endpoint(BACKUPS[0]),
    endpoint(BACKUPS[1]),
  ])
  expect(chrome.store).toEqual({
    activeUrl: BACKUPS[1],
    primaryApiUnreachable: true,
  })
})

for (const status of [403, 404, 500, 503]) {
  test(`moves on when an address answers with a ${status} page`, async () => {
    const { chrome, apiFetch } = apiFetchWith()
    api({ [MAIN]: status, [BACKUPS[0]]: 200 })

    const response = await apiFetch('get_user_data_web')

    expect(response.status).toBe(200)
    expect(chrome.store.activeUrl).toBe(BACKUPS[0])
  })
}

test('hands a 401 to the caller, who logs the user out', async () => {
  const { chrome, apiFetch } = apiFetchWith()
  const requests = api({ ...allUp, [MAIN]: 401 })

  const response = await apiFetch('refresh_token')

  expect(response.status).toBe(401)
  expect(response.ok).toBe(false)
  expect(requests).toHaveLength(1)
  expect(chrome.store.activeUrl).toBe(MAIN)
})

test('starts with the address that worked last time', async () => {
  const { chrome, apiFetch } = apiFetchWith({ activeUrl: '1vpn.co' })
  const requests = api({ ...allUp, [MAIN]: 503 })

  await apiFetch('get_user_data_web')

  expect(urls(requests)[0]).toBe(endpoint('1vpn.co'))
  expect(urls(requests)).not.toContain(endpoint(MAIN))
  expect(chrome.store.activeUrl).toBe('1vpn.co')
})

test('after that address, tries the others in their usual order', async () => {
  const { chrome, apiFetch } = apiFetchWith({ activeUrl: '1vpn.co' })
  const requests = api({ [BACKUPS[1]]: 200 })

  await apiFetch('get_user_data_web')

  expect(urls(requests).slice(0, 4)).toEqual([
    endpoint('1vpn.co'),
    endpoint(MAIN),
    endpoint(BACKUPS[0]),
    endpoint(BACKUPS[1]),
  ])
  expect(chrome.store.activeUrl).toBe(BACKUPS[1])
})

test('ignores a stored address that is not one of ours', async () => {
  const { apiFetch } = apiFetchWith({ activeUrl: 'example.com' })
  const requests = api(allUp)

  await apiFetch('get_user_data_web')

  expect(urls(requests)).toEqual([endpoint(MAIN)])
})

test('fails when no address answers, after trying each one once', async () => {
  const { chrome, apiFetch } = apiFetchWith()
  const requests = api({ [BACKUPS[0]]: 500 })

  await expect(apiFetch('get_user_data_web')).rejects.toThrow(
    'All API hosts failed'
  )

  expect(urls(requests)).toEqual([MAIN, ...BACKUPS].map(endpoint))
  expect(chrome.store).toEqual({})
})

test('gives an address 10 seconds, then moves on', async () => {
  const { chrome, apiFetch } = apiFetchWith()
  // Ten-second waits end at once in this test.
  const waits = []
  global.setTimeout = (callback, delay, ...args) => {
    waits.push(delay)
    return realSetTimeout(callback, delay === 10000 ? 0 : delay, ...args)
  }
  // The main address never answers, like a host blocked by a firewall.
  const requests = stubFetch((url, { signal }) => {
    if (new URL(url).hostname !== MAIN) return {}
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')))
    })
  })

  const response = await apiFetch('get_user_data_web')

  expect(response.ok).toBe(true)
  expect(waits).toContain(10000)
  expect(requests[0].signal.aborted).toBe(true)
  expect(urls(requests).slice(0, 2)).toEqual([
    endpoint(MAIN),
    endpoint(BACKUPS[0]),
  ])
  expect(chrome.store.activeUrl).toBe(BACKUPS[0])
})

test.describe('on a backup address', () => {
  const PING = `https://${MAIN}/ping/`

  // The API of the main address is down. `ping` is what its /ping/ does.
  const mainApiDown = (ping) =>
    stubFetch((url) => {
      if (url === PING) return ping()
      return new URL(url).hostname === MAIN ? unreachable() : {}
    })

  test('goes back to the main address once that answers a ping', async () => {
    const { chrome, apiFetch } = apiFetchWith()
    const requests = mainApiDown(() => ({ status: 200 }))

    await apiFetch('get_user_data_web')
    expect(chrome.store.primaryApiUnreachable).toBe(true)

    await eventually(() => chrome.store.activeUrl).toBe(MAIN)
    expect(chrome.store.primaryApiUnreachable).toBe(false)
    expect(requests.at(-1)).toMatchObject({ url: PING, method: 'GET' })
  })

  for (const [name, ping] of [
    ['cannot be reached', unreachable],
    ['answers the ping with an error page', () => ({ status: 503 })],
  ]) {
    test(`stays on the backup while the main address ${name}`, async () => {
      const { chrome, apiFetch } = apiFetchWith()
      const requests = mainApiDown(ping)

      await apiFetch('get_user_data_web')
      await settled()

      expect(urls(requests)).toContain(PING)
      expect(chrome.store).toEqual({
        activeUrl: BACKUPS[0],
        primaryApiUnreachable: true,
      })
    })
  }

  test('does not ping the main address while that is the one in use', async () => {
    const { apiFetch } = apiFetchWith()
    const requests = api(allUp)

    await apiFetch('get_user_data_web')
    await settled()

    expect(urls(requests)).not.toContain(PING)
  })
})
