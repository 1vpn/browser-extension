const path = require('path')

// The constants of the extension (src/utils/constants.js), for tests that run
// outside it and need its addresses. The file asks the browser for its
// language when it loads, so it gets a stand-in for that moment.
const hadChrome = 'chrome' in global
const realChrome = global.chrome
global.chrome = { i18n: { getUILanguage: () => 'en' } }
try {
  module.exports = require(path.join(__dirname, '../src/utils/constants'))
} finally {
  if (hadChrome) global.chrome = realChrome
  else delete global.chrome
}
