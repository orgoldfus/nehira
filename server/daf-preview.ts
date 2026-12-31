// The review app has no study database or generation endpoints.
export function serveDaf(directory: string) {
  return Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    development: false,
    routes: {
      '/': Bun.file(directory + '/index.html'),
      '/*': { dir: directory },
    },
  })
}
