// Builds the extension for one browser into a folder of its own, for the
// tests. Unlike scripts/build.js it does not fetch the server list, makes no
// zip and leaves build/ alone.
//
//   node tests/build/build.js <chrome|firefox|edge> <output folder> [locations file]
//
// With a locations file, that file takes the place of
// src/utils/freeLocations.js in the build.
const path = require('path')

const [browser, outputPath, locationsFile] = process.argv.slice(2)
const root = path.join(__dirname, '../..')

process.env.BABEL_ENV = 'production'
process.env.NODE_ENV = 'production'
process.env.ASSET_PATH = '/'
process.env.BROWSER = browser
process.chdir(root)

const webpack = require('webpack')
const config = require('../../webpack.config')

delete config.chromeExtensionBoilerplate
config.mode = 'production'
config.output.path = outputPath
config.plugins = config.plugins.filter(
  (plugin) => !(plugin instanceof webpack.ProgressPlugin)
)

// The copied files are sent to build/ by full path, whatever the output is.
for (const plugin of config.plugins) {
  for (const pattern of plugin.patterns || []) {
    pattern.to = pattern.to.replace(path.join(root, 'build'), outputPath)
  }
}

if (locationsFile) {
  config.plugins.push(
    new webpack.NormalModuleReplacementPlugin(
      /[\\/]utils[\\/]freeLocations\.js$/,
      path.resolve(locationsFile)
    )
  )
}

webpack(config, (error, stats) => {
  const errors = error
    ? [error.message]
    : stats.toJson({ all: false, errors: true }).errors.map((e) => e.message)

  if (errors.length) {
    console.error(errors.join('\n\n'))
    process.exit(1)
  }
})
