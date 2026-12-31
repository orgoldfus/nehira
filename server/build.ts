import { $ } from 'bun'

const root = import.meta.dir + '/..'
const build = await Bun.build({
  entrypoints: [root + '/index.html'],
  target: 'browser',
  minify: true,
})

// Publish only the browser bundle and the public assets, never server files.
await $`rm -rf dist && mkdir dist`.cwd(root)
await Promise.all(
  build.outputs.map((file) => Bun.write(root + '/dist/' + file.path, file)),
)
await $`cp -R public/. dist/`.cwd(root)
