const { defineConfig } = require('@playwright/test')

// unit   the code of src/ in Node, with a fake browser API. No browser.
// build  builds the extension for each browser and checks the result.
// e2e    the Chrome build in headless Chromium. The 1VPN site, its API and
//        the VPN servers are played by a server on this machine.
// live   the real site and VPN servers, in a browser window. Only with LIVE
//        set (yarn test:live).
module.exports = defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  projects: [
    { name: 'unit', testMatch: 'unit/*.test.js' },
    { name: 'build', testMatch: 'build/*.test.js' },
    { name: 'e2e', testMatch: 'e2e/*.test.js', dependencies: ['build'] },
    ...(process.env.LIVE
      ? [
          { name: 'live build', testMatch: 'live/build.setup.js' },
          {
            name: 'live',
            testMatch: 'live/*.test.js',
            dependencies: ['live build'],
            fullyParallel: false,
            timeout: 90000,
            // The login page of the site turns a headless browser away.
            use: { headless: false },
          },
        ]
      : []),
  ],
})
