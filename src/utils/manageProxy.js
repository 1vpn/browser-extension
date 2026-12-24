import setBadge from './setBadge'
import { isFirefox, mainUrl, backupUrls, proxyAuthUrl } from './constants'
import freeLocations from './freeLocations'
import {
  getProbeTargets,
  pickFastestLocation,
  firstToAnswer,
} from './automaticLocation'

const whitelistDomains = ['localhost', '127.0.0.1', mainUrl, ...backupUrls]

// Every order is as likely as any other. Sorting with a random answer is not:
// in Firefox it mostly leaves the first servers of the list in front.
const shuffleHosts = (hosts) => {
  const shuffled = [...hosts]
  for (let last = shuffled.length - 1; last > 0; last -= 1) {
    const pick = Math.floor(Math.random() * (last + 1))
    ;[shuffled[last], shuffled[pick]] = [shuffled[pick], shuffled[last]]
  }
  return shuffled
}

// Firefox asks for the proxy on every request. The servers are returned in
// the order picked at connect, so every request tries the same server first,
// as with Chrome's PAC script. A server missing from that order goes last.
// A refresh puts the servers in that order too, in both browsers.
const inConnectOrder = (hosts, hostOrder, cityCode) => {
  const hostnames = hostOrder?.cityCode === cityCode ? hostOrder.hostnames : []
  const rank = (host) => {
    const index = hostnames.indexOf(host.hostname)
    return index === -1 ? hostnames.length : index
  }
  return [...hosts].sort((a, b) => rank(a) - rank(b))
}

// Whether a host is an IP address of this machine or of the network it is
// on: the loopback, private and link-local ranges. Names are not looked up.
// Chrome's PAC script gets this function as text, so it uses nothing from
// outside itself.
const isLocalAddress = (host) => {
  const address = host.replace(/^\[|\]$/g, '').toLowerCase()
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(address)
  if (ipv4) {
    const first = Number(ipv4[1])
    const second = Number(ipv4[2])
    return (
      first === 10 ||
      first === 127 ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168) ||
      (first === 169 && second === 254)
    )
  }
  return (
    address === '::1' ||
    /^f[cd][0-9a-f]{2}:/.test(address) ||
    /^fe[89ab][0-9a-f]:/.test(address)
  )
}

const handleProxyRequest = (details) => {
  return new Promise((resolve, reject) => {
    const url = new URL(details.url)
    const hostname = url.hostname

    if (whitelistDomains.some(domain => hostname === domain || hostname.endsWith(`.${domain}`))) {
      resolve({ type: 'direct' })
      return
    }

    chrome.storage.local.get(
      [
        'isConnected',
        'currentLocation',
        'locations',
        'proxyHostOrder',
        'bypassLocalNetwork',
      ],
      (storage) => {
        // Automatic times the servers themselves, outside the tunnel.
        if (isOwnProxyHost(hostname, storage.locations)) {
          resolve({ type: 'direct' })
          return
        }

        if (storage.bypassLocalNetwork && isLocalAddress(hostname)) {
          resolve({ type: 'direct' })
          return
        }

        if (storage.isConnected && storage.currentLocation) {
          const locations = storage.locations || freeLocations
          const location = locations[storage.currentLocation]
          if (location && location.hosts) {
            const hosts = inConnectOrder(
              location.hosts,
              storage.proxyHostOrder,
              storage.currentLocation
            )
            resolve(
              hosts.map((host) => ({
                type: 'https',
                host: host.hostname,
                port: host.port || 443,
              }))
            )
          } else {
            resolve({ type: 'direct' })
          }
        } else {
          resolve({ type: 'direct' })
        }
      }
    )
  })
}

const isOwnProxyHost = (hostname, storedLocations) => {
  const challengerHost = hostname.toLowerCase()

  return [storedLocations, freeLocations].some((locations) =>
    Object.values(locations || {}).some((location) =>
      location.hosts?.some(
        (host) => host.hostname.toLowerCase() === challengerHost
      )
    )
  )
}

const getPacScript = (hosts, directHosts = [], bypassLocalNetwork = false) => {
  const hostNamesString = hosts.reduce(
    (hostsString, host) =>
      (hostsString += `HTTPS ${host.hostname}:${host.port || 443};`),
    ''
  )

  const whitelistChecks = [
    ...whitelistDomains.map(
      (domain) => `host === "${domain}" || dnsDomainIs(host, ".${domain}")`
    ),
    ...directHosts.map(
      (hostname) => `host === ${JSON.stringify(hostname.toLowerCase())}`
    ),
  ].join(' || ')

  const localNetworkCheck = bypassLocalNetwork
    ? `
      if ((${isLocalAddress})(host)) {
        return "DIRECT";
      }`
    : ''

  return `
    function FindProxyForURL(url, host) {
      if (${whitelistChecks}) {
        return "DIRECT";
      }${localNetworkCheck}
      return "${hostNamesString}";
    }
  `
}

// Chrome gives proxy control to the most recently installed extension that
// asks for it. While connected, record whether another extension outranks us
// so the popup can show ProxyConflictModal instead of a false "Connected".
const syncProxyControl = () => {
  if (isFirefox) return Promise.resolve()
  return Promise.all([
    chrome.proxy.settings.get({}),
    chrome.storage.local.get(['isConnected']),
  ]).then(([setting, storage]) =>
    chrome.storage.local.set({
      proxyControlledByOtherExtension:
        Boolean(storage.isConnected) &&
        setting.levelOfControl === 'controlled_by_other_extensions',
    })
  )
}

const setPacScript = async (hosts, directHosts) => {
  const { bypassLocalNetwork } = await chrome.storage.local.get([
    'bypassLocalNetwork',
  ])

  return chrome.proxy.settings.set({
    value: {
      mode: 'pac_script',
      pacScript: {
        data: getPacScript(hosts, directHosts, bypassLocalNetwork),
        mandatory: true,
      },
    },
    scope: 'regular',
  })
}

const connectStorageKeys = [
  'currentLocation',
  'locations',
  'automaticLocation',
  'isConnected',
  'proxyHostOrder',
]

const CHECK_TIMEOUT = 10000

// Our own address, which is asked whether the VPN answers. It is not on the
// direct list, so a request to it goes through the VPN.
const pingUrl = `https://${proxyAuthUrl}/ping/`

// Neutral addresses that answer with a tiny page. Our own address can be down
// while the VPN works, so one of these is asked along with it.
const neutralCheckUrls = [
  'https://captive.apple.com/hotspot-detect.html',
  'https://cp.cloudflare.com/generate_204',
]

// Resolves when a request to `url` gets an answer in time, and rejects when
// it does not. Only our own address lets the extension read its answer.
const answers = (url) => {
  const isOwn = url === pingUrl
  return fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(CHECK_TIMEOUT),
    ...(isOwn ? {} : { mode: 'no-cors', credentials: 'omit' }),
  }).then((response) => {
    if (isOwn && !response.ok) throw new Error(`Status ${response.status}`)
  })
}

// Whether the VPN answers. Our own address and one of the neutral ones,
// picked at random, are asked at the same time, and one answer is enough.
const vpnAnswers = () => {
  const neutralUrl =
    neutralCheckUrls[Math.floor(Math.random() * neutralCheckUrls.length)]

  return Promise.any([answers(pingUrl), answers(neutralUrl)]).then(
    () => true,
    () => false
  )
}

// Counts connects and disconnects, so a connect or a check that was overtaken
// by a newer connect or by a disconnect stops instead of finishing late.
let attempt = 0

// Stores whether the VPN answers: `connectionStatus` becomes 'connected' or
// 'failed'. The proxy stays set either way.
//
// The server in use is asked. With `moveOn`, as at a connect, a server that
// does not answer is not kept: the browser does not move on by itself from a
// server that takes the connection and then stays silent. The other servers
// of the location are then all asked at the same time, outside the tunnel.
// The first one to answer goes in front and is asked through the tunnel; the
// silent one goes to the end of the order.
const checkConnection = async ({ moveOn = false } = {}) => {
  const thisAttempt = attempt
  const stillOn = async () => {
    const { isConnected } = await chrome.storage.local.get(['isConnected'])
    return thisAttempt === attempt && isConnected
  }
  const store = (connectionStatus) =>
    chrome.storage.local.set({ connectionStatus })

  const storage = await chrome.storage.local.get([
    'currentLocation',
    'locations',
    'proxyHostOrder',
  ])
  const cityCode = storage.currentLocation
  const location = (storage.locations || freeLocations)[cityCode]
  let hosts = inConnectOrder(
    location?.hosts || [],
    storage.proxyHostOrder,
    cityCode
  )

  let works = await vpnAnswers()
  if (!(await stillOn())) return
  if (works || !moveOn || hosts.length < 2) {
    return store(works ? 'connected' : 'failed')
  }

  const [silent, ...others] = hosts

  // Chrome would send the requests to the other servers through the silent
  // one, so for the moment they are reached directly.
  if (!isFirefox) {
    await setPacScript(
      hosts,
      others.map((host) => host.hostname)
    )
  }
  const answering = await firstToAnswer(
    others.map((host) => ({ hostname: host.hostname, port: host.port || 443 }))
  )
  if (!(await stillOn())) return

  if (answering) {
    const next = others.find((host) => host.hostname === answering.hostname)
    hosts = [next, ...others.filter((host) => host !== next), silent]
    await chrome.storage.local.set({
      proxyHostOrder: {
        cityCode,
        hostnames: hosts.map((host) => host.hostname),
      },
    })
  }
  if (!isFirefox) await setPacScript(hosts)
  if (!answering) return store('failed')

  works = await vpnAnswers()
  if (!(await stillOn())) return
  store(works ? 'connected' : 'failed')
}

// With Automatic on, a connect from disconnected picks the fastest location
// first. `repick` picks again while already connected. `refresh` re-applies
// the settings of a connection that is already up, without the connecting
// state or a new check.
const connect = ({ repick = false, refresh = false } = {}) => {
  if (!refresh) attempt += 1
  const thisAttempt = attempt
  const overtaken = () => thisAttempt !== attempt
  const giveUp = () => chrome.storage.local.remove('connectionStatus')

  if (!refresh) chrome.storage.local.set({ connectionStatus: 'connecting' })

  chrome.storage.local.get(connectStorageKeys, async (storage) => {
    const locations = storage.locations || freeLocations
    let cityCode = storage.currentLocation

    if (storage.automaticLocation && (repick || !storage.isConnected)) {
      const targets = getProbeTargets(locations)
      const currentHosts = locations[cityCode]?.hosts

      // While connected, keep browsing in the tunnel and send only the
      // timing requests outside it.
      if (!isFirefox && storage.isConnected && currentHosts) {
        await setPacScript(
          currentHosts,
          targets.map((target) => target.hostname)
        )
      }

      const fastest = await pickFastestLocation(targets)
      if (overtaken()) return

      const candidates = targets.map((target) => target.cityCode)
      cityCode =
        fastest || (candidates.includes(cityCode) ? cityCode : candidates[0])

      if (!cityCode) return giveUp()
      await chrome.storage.local.set({ currentLocation: cityCode })
    }

    if (!cityCode) return giveUp()

    const location = locations[cityCode]

    if (!location || !location.hosts) return giveUp()
    if (overtaken()) return

    // A refresh keeps the order of the connection it refreshes, so the
    // server in use stays the same. A connect picks a new order.
    const keepsOrder = refresh && storage.proxyHostOrder?.cityCode === cityCode
    const orderedHosts = keepsOrder
      ? inConnectOrder(location.hosts, storage.proxyHostOrder, cityCode)
      : shuffleHosts(location.hosts)

    await chrome.storage.local.set({
      proxyHostOrder: {
        cityCode,
        hostnames: orderedHosts.map((host) => host.hostname),
      },
    })
    if (overtaken()) return

    if (!isFirefox) {
      // Refuse to connect while another extension controls the proxy; the
      // flag opens ProxyConflictModal in the popup.
      const { levelOfControl } = await chrome.proxy.settings.get({})
      if (overtaken()) return
      if (levelOfControl === 'controlled_by_other_extensions') {
        chrome.storage.local.set({
          isConnected: false,
          proxyControlledByOtherExtension: true,
        })
        return giveUp()
      }

      await setPacScript(orderedHosts)
      if (overtaken()) return
      syncProxyControl()
    }

    await chrome.storage.local.set({ isConnected: true })
    setBadge()

    if (refresh) {
      fetch(pingUrl).catch(() => {})
    } else {
      checkConnection({ moveOn: true })
    }
  })
}

const disconnect = () => {
  attempt += 1
  if (!isFirefox) {
    chrome.proxy.settings.clear({ scope: 'regular' })
  }
  chrome.storage.local.set({
    isConnected: false,
    proxyControlledByOtherExtension: false,
  })
  chrome.storage.local.remove('connectionStatus')
  chrome.action.setBadgeText({ text: '' })
}

export {
  handleProxyRequest,
  connect,
  disconnect,
  checkConnection,
  syncProxyControl,
  isOwnProxyHost,
}
