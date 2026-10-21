const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const root = path.resolve(__dirname, '..')
const mp = path.join(root, 'miniprogram')
const files = []
function walk(folder) {
  for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, item.name)
    if (item.isDirectory()) { if (!['node_modules', '.git', '.codex-remote-attachments'].includes(item.name)) walk(file) }
    else files.push(file)
  }
}
walk(mp); walk(path.join(root, 'cloudfunctions')); walk(__dirname)
let scripts = 0, json = 0, links = 0
for (const file of files) {
  if (/\.(js|cjs)$/.test(file)) {
    const text = fs.readFileSync(file, 'utf8'); new vm.Script(text, { filename: file }); scripts++
    for (const match of text.matchAll(/require\(['"](\.[^'"]+)['"]\)/g)) {
      const target = path.resolve(path.dirname(file), match[1])
      if (![target, target + '.js', target + '.json', target + '.cjs', path.join(target, 'index.js')].some(value => fs.existsSync(value) && fs.statSync(value).isFile())) throw Error('Missing require: ' + file + ' -> ' + match[1])
      links++
    }
  } else if (file.endsWith('.json')) {
    const data = JSON.parse(fs.readFileSync(file, 'utf8')); json++
    for (const target of Object.values(data.usingComponents || {})) {
      if (/^(plugin|wx):\/\//.test(target)) continue
      const component = target.startsWith('/') ? path.join(mp, target) : path.resolve(path.dirname(file), target)
      for (const ext of ['.js', '.json', '.wxml', '.wxss']) if (!fs.existsSync(component + ext)) throw Error('Missing component file: ' + component + ext)
    }
  }
}
const app = JSON.parse(fs.readFileSync(path.join(mp, 'app.json'), 'utf8'))
for (const route of app.pages) for (const ext of ['.js', '.json', '.wxml', '.wxss']) if (!fs.existsSync(path.join(mp, route + ext))) throw Error('Missing page: ' + route + ext)
const config = JSON.parse(fs.readFileSync(path.join(root, 'project.config.json'), 'utf8'))
const ignored = config.packOptions.ignore.map(item => item.value.replace(/\\/g, '/'))
const packaged = files.filter(file => file.startsWith(mp + path.sep)).filter(file => {
  const relative = path.relative(mp, file).replace(/\\/g, '/')
  return !ignored.some(value => relative === value || relative.startsWith(value + '/'))
})
console.log(JSON.stringify({ scripts, json, requireLinks: links, pages: app.pages.length,
  estimatedUncompressedMainPackageBytes: packaged.reduce((sum, file) => sum + fs.statSync(file).size, 0) }))
