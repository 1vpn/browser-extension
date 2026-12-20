import setBadge from './setBadge'
import { isFirefox, mainUrl, backupUrls, proxyAuthUrl } from './constants'
import freeLocations from './freeLocations'
import { getProbeTargets, pickFastestLocation } from './automaticLocation'

const whitelistDomains = ['localhost', '127.0.0.1', mainUrl, ...backupUrls]

const handleProxyRequest = (details) => {
  return new Promise((resolve, reject) => {
    const url = new URL(details.url)
    const hostname = url.hostname

    if (whitelistDomains.some(domain => hostname === domain || hostname.endsWith(`.${domain}`))) {
      resolve({ type: 'direct' })
      return
    }

    chrome.storage.local.get(
      ['isConnected', 'currentLocation', 'locations'],
      (storage) => {
        // Automatic times the servers themselves, outside the tunnel.
        if (isOwnProxyHost(hostname, storage.locations)) {
          resolve({ type: 'direct' })
          return
        }

        if (storage.isConnected && storage.currentLocation) {
          const locations = storage.locations || freeLocations
          const location = locations[storage.currentLocation]
          if (location && location.hosts) {
            const randomizedHosts = [...location.hosts].sort(() => Math.random() - 0.5)
            resolve(randomizedHosts.map((host) => ({
              type: 'https',
              host: host.hostname,
              port: host.port || 443,
            })))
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

const getPacScript = (hosts, directHosts = []) => {
  const hostNamesString = hosts.reduce(
    (hostsString, host) =>
      (hostsString += `HTTPS ${host.hostname}:${host.port || 443};`),
    ''
  )

  const whitelistChecks = [
    ...whitelistDomains.map((domain) => `dnsDomainIs(host, "${domain}")`),
    ...directHosts.map(
      (hostname) => `host === ${JSON.stringify(hostname.toLowerCase())}`
    ),
  ].join(' || ')

  return `
    function FindProxyForURL(url, host) {
      if (${whitelistChecks}) {
        return "DIRECT";
      }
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

const setPacScript = (hosts, directHosts) =>
  chrome.proxy.settings.set({
    value: {
      mode: 'pac_script',
      pacScript: {
        data: getPacScript(hosts, directHosts),
        mandatory: true,
      },
    },
    scope: 'regular',
  })

const connectStorageKeys = [
  'currentLocation',
  'locations',
  'automaticLocation',
  'isConnected',
]

// With Automatic on, a connect from disconnected picks the fastest location
// first. `repick` picks again while already connected.
const connect = ({ repick = false } = {}) => {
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
      const candidates = targets.map((target) => target.cityCode)
      cityCode =
        fastest || (candidates.includes(cityCode) ? cityCode : candidates[0])

      if (!cityCode) return
      await chrome.storage.local.set({ currentLocation: cityCode })
    }

    if (!cityCode) return

    const location = locations[cityCode]

    if (!location || !location.hosts) return

    if (!isFirefox) {
      // Refuse to connect while another extension controls the proxy; the
      // flag opens ProxyConflictModal in the popup.
      const { levelOfControl } = await chrome.proxy.settings.get({})
      if (levelOfControl === 'controlled_by_other_extensions') {
        chrome.storage.local.set({
          isConnected: false,
          proxyControlledByOtherExtension: true,
        })
        return
      }

      const randomizedHosts = [...location.hosts].sort(
        () => Math.random() - 0.5
      )

      setPacScript(randomizedHosts).then(() => {
        fetch(`https://${proxyAuthUrl}/ping/`)
        syncProxyControl()
      })
    }

    chrome.storage.local.set({ isConnected: true })
    setBadge()
  })
}

const disconnect = () => {
  if (!isFirefox) {
    chrome.proxy.settings.set({
      value: { mode: 'direct', rules: {} },
      scope: 'regular',
    })
  }
  chrome.storage.local.set({
    isConnected: false,
    proxyControlledByOtherExtension: false,
  })
  chrome.action.setBadgeText({ text: '' })
}

export {
  handleProxyRequest,
  connect,
  disconnect,
  syncProxyControl,
  isOwnProxyHost,
}
