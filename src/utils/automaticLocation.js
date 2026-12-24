const PROBE_TIMEOUT = 4000
const HOSTS_PER_LOCATION = 2

// Up to two random servers from every location that has servers to connect to.
export const getProbeTargets = (locations) =>
  Object.values(locations || {}).flatMap((location) =>
    [...(location.hosts || [])]
      .sort(() => Math.random() - 0.5)
      .slice(0, HOSTS_PER_LOCATION)
      .map((host) => ({
        cityCode: location.cityCode,
        hostname: host.hostname,
        port: host.port || 443,
      }))
  )

// Requests every target at once and resolves with the first one to answer,
// or null when none answers in time.
export const firstToAnswer = (targets) =>
  new Promise((resolve) => {
    const controller = new AbortController()
    let pending = targets.length
    let settled = false

    const finish = (target) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      controller.abort()
      resolve(target)
    }

    const timer = setTimeout(() => finish(null), PROBE_TIMEOUT)

    if (!pending) finish(null)

    targets.forEach((target) => {
      fetch(`https://${target.hostname}:${target.port}/`, {
        mode: 'no-cors',
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
      })
        .then(() => finish(target))
        .catch(() => {
          pending -= 1
          if (!pending) finish(null)
        })
    })
  })

// The city code of the location whose server answers first, or null when no
// server answers in time.
export const pickFastestLocation = (targets) =>
  firstToAnswer(targets).then((target) => (target ? target.cityCode : null))
