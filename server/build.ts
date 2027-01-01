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

const preview = await Bun.build({
  entrypoints: [root + '/src/daf/index.html', root + '/src/daf/frame.html'],
  outdir: root + '/dist/daf',
  target: 'browser',
  minify: true,
})
if (!preview.success) throw new AggregateError(preview.logs)
