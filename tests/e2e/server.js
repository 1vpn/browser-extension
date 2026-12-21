const https = require('https')
const tls = require('tls')
const { SSL_OP_NO_TICKET } = require('crypto').constants

// One server that plays everything the extension talks to: the 1VPN site and
// its API on every address, the VPN servers, and any other website. The
// browser of a test is started so that every hostname leads here, so the
// tests need no network and the real servers are never touched.
//
// A VPN server is an HTTPS proxy: the browser connects to it, asks for a
// tunnel to a website (CONNECT) and has to give a username and password.
// The website inside the tunnel is this same server again.
//
// What a test can set:
//   user         what the API says about the user ({} for a visitor)
//   apiStatus    the status of every API answer (200)
//   down         hosts that cannot be reached, directly or through the VPN
//                (takeDown(host) also cuts the connections that are open)
//   failing      hosts that answer every request with a 503 page
//   silent       VPN servers that take the connection and then close it
//                without a word, for a request to them and for a tunnel
//   delay        (host) => milliseconds before that host answers
// What a test can read:
//   requests     every request: { host, method, path, via, headers, body },
//                where `via` is the VPN server it came through, or null
//   tunnels      every tunnel a VPN server opened:
//                { server, target, username, password }

const page = (host, path, via) => `<!doctype html>
<title>${host}</title>
<h1>${host}${path}</h1>
<p>Reached <span id="route">${via || 'direct'}</span></p>`

const startServer = async ({ key, cert }) => {
  const server = {
    user: {},
    apiStatus: 200,
    down: new Set(),
    failing: new Set(),
    silent: new Set(),
    delay: () => 0,
    requests: [],
    tunnels: [],
  }

  const sockets = new Set()
  const track = (socket) => {
    sockets.add(socket)
    socket.on('error', () => {})
    socket.on('close', () => sockets.delete(socket))
  }

  // Connections that are open, to the host or through a tunnel to it, end too.
  server.takeDown = (host) => {
    server.down.add(host)
    for (const socket of sockets) {
      if (socket.servername === host || socket.tunnelTarget === host) {
        socket.destroy()
      }
    }
  }

  const answer = async (request, response) => {
    const host = (request.headers.host || '').replace(/:\d+$/, '')
    const path = request.url
    const via = request.socket.vpnServer || null

    if (!via && server.silent.has(host)) return request.socket.destroy()

    let body = ''
    for await (const chunk of request) body += chunk
    server.requests.push({
      host,
      method: request.method,
      path,
      via,
      headers: request.headers,
      body,
    })

    const delay = server.delay(host)
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay))

    response.setHeader('cache-control', 'no-store')
    if (server.failing.has(host)) {
      response.writeHead(503).end('Service Unavailable')
    } else if (path.startsWith('/api/')) {
      const payload = path.startsWith('/api/get_user_data_web/')
        ? server.user
        : {}
      response
        .writeHead(server.apiStatus, { 'content-type': 'application/json' })
        .end(JSON.stringify(payload))
    } else {
      // Logging out on the site ends the session: the API forgets the user.
      if (path.startsWith('/logout/')) server.user = {}
      response
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(page(host, path, via))
    }
  }

  // The websites reached through a tunnel.
  const tunnelled = https.createServer({ key, cert }, answer)
  const secureContext = tls.createSecureContext({ key, cert })

  // Every hostname arrives on the one port, so the name the browser asks for
  // when the connection starts decides whether that host is down. A browser
  // that resumes an earlier TLS session is not asked for the name again, so
  // sessions are not handed out (no tickets).
  const SNICallback = (hostname, done) =>
    server.down.has(hostname)
      ? done(new Error(`${hostname} is down`))
      : done(null, secureContext)

  const listener = https.createServer(
    { key, cert, SNICallback, secureOptions: SSL_OP_NO_TICKET },
    answer
  )
  listener.on('tlsClientError', () => {})
  listener.on('connection', (socket) => socket.on('error', () => {}))
  listener.on('secureConnection', track)

  listener.on('connect', (request, socket) => {
    const vpnServer = request.socket.servername
    const target = request.url.replace(/:\d+$/, '')
    const credentials = request.headers['proxy-authorization']

    if (server.silent.has(vpnServer)) return socket.destroy()

    if (!credentials) {
      socket.end(
        'HTTP/1.1 407 Proxy Authentication Required\r\n' +
          'Proxy-Authenticate: Basic realm="vpn"\r\n' +
          'Content-Length: 0\r\n\r\n'
      )
      return
    }

    const [username, password] = Buffer.from(
      credentials.replace(/^Basic /, ''),
      'base64'
    )
      .toString()
      .split(':')
    server.tunnels.push({ server: vpnServer, target, username, password })

    if (server.down.has(target)) {
      socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n')
      return
    }

    socket.tunnelTarget = target
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    const inside = new tls.TLSSocket(socket, { isServer: true, secureContext })
    inside.vpnServer = vpnServer
    inside.on('error', () => {})
    tunnelled.emit('secureConnection', inside)
  })

  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve))
  server.port = listener.address().port

  server.close = async () => {
    listener.closeAllConnections()
    for (const socket of sockets) socket.destroy()
    await new Promise((resolve) => listener.close(resolve))
  }

  return server
}

module.exports = { startServer }
