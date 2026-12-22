// The scheduler starts Node directly. Never interpret arguments from shop data as commands.
const { spawn } = require('node:child_process')
const { openSync, writeSync, closeSync, existsSync, statSync } = require('node:fs')
const { resolve } = require('node:path')
const root = resolve(__dirname, '../../../..')
const mode = process.argv[2]
if (!['stock', 'ratings'].includes(mode)) throw new Error('Unsupported catalog task')
const stock = mode === 'stock'
const args = stock
  ? ['apps/api/node_modules/tsx/dist/cli.mjs', 'apps/api/src/scripts/refresh-catalog.ts', '--nightly-once', '--stock-only']
  : ['apps/web/dev/catalog-discover-untappd.mjs', '--public', '--retry-unreported', '--metadata-limit=100']
if (!stock && process.env.LOCALAPPDATA) {
  const draft = resolve(process.env.LOCALAPPDATA, 'RotaDaCerveja', 'untappd-rascunho-recuperacao.json')
  if (existsSync(draft)) args.push('--draft-file=' + draft)
}
// Windows PowerShell used UTF-16 for the original log. Use a new UTF-8 file for stock.
const fd = openSync(resolve(root, stock ? 'catalog-stock.local.log' : 'catalog-ratings.local.log'), 'a')
writeSync(fd, new Date().toISOString() + ' start ' + mode + '\n')
const remote = process.env.LOCALAPPDATA && existsSync(resolve(process.env.LOCALAPPDATA,'RotaVercel','preview-db.dpapi'))
// Some shops can fail after other stores were reconciled and atomically saved.
const output = resolve(root, 'apps/web/src/data', stock
  ? 'catalog-retail-offers.snapshot.json' : 'catalog-untappd-discovered.local.json')
const revision = () => statSync(output, { throwIfNoEntry: false })?.mtimeMs
const before = revision()
const useNeon = remote && !stock
const child = spawn(useNeon ? 'python.exe' : process.execPath,
  useNeon ? ['-I',resolve(__dirname,'sync-preview.py'),process.execPath,'ratings'] : args, { cwd: root, windowsHide: true, stdio: ['ignore', fd, fd] })
child.on('error', error => writeSync(fd, 'start failed: ' + error.code + '\n'))
child.on('close', code => {
  writeSync(fd, new Date().toISOString() + ' exit ' + String(code) + '\n')
  // A local preview subscription is opt-in. The scheduler itself has no database credentials.
  if (remote && (code === 0 || (code === 1 && existsSync(output) && revision() !== before))) {
    const sync = spawn('python.exe', ['-I',resolve(__dirname,'sync-preview.py'),process.execPath],
      { cwd: root, windowsHide: true, stdio: ['ignore',fd,fd] })
    sync.on('error', error => writeSync(fd, 'sync start failed: ' + error.code + '\n'))
    sync.on('close', result => {
      writeSync(fd, new Date().toISOString() + ' sync exit ' + String(result) + '\n')
      closeSync(fd)
      process.exitCode = code || (result ?? 1)
    })
  } else {
    closeSync(fd)
    process.exitCode = code ?? 1
  }
})
