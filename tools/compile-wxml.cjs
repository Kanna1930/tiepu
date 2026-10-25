const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const root = path.resolve(__dirname, '..'), mp = path.join(root, 'miniprogram')
const compiler = process.env.TIEPU_WCC || 'C:/Program Files (x86)/Tencent/微信web开发者工具/resources/app.asar.unpacked/node_modules/wcc-exec/wcc.exe'
if (!fs.existsSync(compiler)) throw Error('Set TIEPU_WCC to the installed WeChat WXML compiler.')
const files = []
function walk(folder) {
  for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, item.name)
    if (item.isDirectory()) walk(file)
    else if (file.endsWith('.wxml')) files.push(path.relative(mp, file).replaceAll('\\', '/'))
  }
}
walk(mp)
const result = spawnSync(compiler, files, { cwd: mp, encoding: 'utf8', maxBuffer: 24 * 1024 * 1024, windowsHide: true })
if (result.error) throw result.error
if (result.status !== 0) throw Error(result.stderr || result.stdout || 'WXML compile failed')
console.log(JSON.stringify({ wxmlFiles: files.length, compiled: true, outputBytes: Buffer.byteLength(result.stdout) }))
