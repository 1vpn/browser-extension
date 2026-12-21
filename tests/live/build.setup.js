const { test } = require('@playwright/test')
const { build } = require('../build/builds')

// The live tests get a Chrome build of their own, with the servers of
// src/utils/freeLocations.js. build/ is left alone: it may hold the build of
// another browser, or the one of a running yarn start-chrome.
test('build the extension for Chrome', async () => {
  await build('chrome', undefined, 'live')
})
