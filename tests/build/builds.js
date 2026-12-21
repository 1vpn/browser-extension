const { execFile } = require('child_process')
const path = require('path')

// The builds the tests make. They go to test-results/, which git ignores.
const buildFolder = (name) =>
  path.join(__dirname, '../../test-results', `build-${name}`)

// Builds the extension for `browser`, in a process of its own because the
// webpack config reads the browser from the environment. Resolves with the
// folder of the build, which is buildFolder(name).
const build = (browser, locationsFile, name = browser) =>
  new Promise((resolve, reject) => {
    const args = [path.join(__dirname, 'build.js'), browser, buildFolder(name)]
    if (locationsFile) args.push(locationsFile)

    execFile(process.execPath, args, (error, stdout, stderr) => {
      if (error) reject(new Error(`The ${browser} build failed:\n${stderr}`))
      else resolve(buildFolder(name))
    })
  })

module.exports = { build, buildFolder }
