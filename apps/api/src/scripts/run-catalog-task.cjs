// The scheduler starts Node directly. Never interpret arguments from shop data as commands.
const { spawn } = require('node:child_process')
const { openSync, writeSync, closeSync, existsSync } = require('node:fs')
const { resolve } = require('node:path')
const root = resolve(__dirname, '../../../..')
const mode = process.argv[2]
if (!['stock', 'ratings'].includes(mode)) throw new Error('Unsupported catalog task')
const stock = mode === 'stock'
const args = stock
  ? ['apps/api/node_modules/tsx/dist/cli.mjs', 'apps/api/src/scripts/refresh-catalog.ts', '--nightly-once', '--stock-only']
  : ['apps/web/dev/catalog-discover-untappd.mjs', '--public', '--retry-unreported', '--metadata-limit=36']
if (!stock && process.env.LOCALAPPDATA) {
  const draft = resolve(process.env.LOCALAPPDATA, 'RotaDaCerveja', 'untappd-rascunho-recuperacao.json')
  if (existsSync(draft)) args.push('--draft-file=' + draft)
}
// Windows PowerShell used UTF-16 for the original log. Use a new UTF-8 file for stock.
const fd = openSync(resolve(root, stock ? 'catalog-stock.local.log' : 'catalog-ratings.local.log'), 'a')
writeSync(fd, new Date().toISOString() + ' start ' + mode + '\n')
const child = spawn(process.execPath, args, { cwd: root, windowsHide: true, stdio: ['ignore', fd, fd] })
child.on('error', error => writeSync(fd, 'start failed: ' + error.code + '\n'))
child.on('close', code => {
  writeSync(fd, new Date().toISOString() + ' exit ' + String(code) + '\n')
  closeSync(fd)
  process.exitCode = code ?? 1
})
