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
let scripts = 0, json = 0, links = 0, wxssImports = 0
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
  } else if (file.endsWith('.wxss')) {
    const text = fs.readFileSync(file, 'utf8')
    for (const match of text.matchAll(/@import\s+['"]([^'"]+)['"]/g)) {
      const target = match[1].startsWith('/') ? path.join(mp, match[1]) : path.resolve(path.dirname(file), match[1])
      if (![target, target + '.wxss'].some(value => fs.existsSync(value) && fs.statSync(value).isFile())) throw Error('Missing WXSS @import: ' + file + ' -> ' + match[1])
      wxssImports++
    }
  }
}
const app = JSON.parse(fs.readFileSync(path.join(mp, 'app.json'), 'utf8'))
const seenRoutes = new Set()
for (const route of app.pages) {
  if (seenRoutes.has(route)) throw Error('Duplicate page route: ' + route)
  seenRoutes.add(route)
  for (const ext of ['.js', '.json', '.wxml', '.wxss']) if (!fs.existsSync(path.join(mp, route + ext))) throw Error('Missing page: ' + route + ext)
}
const subpackages = app.subpackages || app.subPackages || []
const subRoots = []
let subpackagePages = 0
for (const pkg of subpackages) {
  const subRoot = String(pkg.root || '').replace(/^\/+|\/+$/g, '')
  if (!subRoot) throw Error('Invalid subpackage root')
  subRoots.push(subRoot)
  for (const page of pkg.pages || []) {
    const route = subRoot + '/' + page.replace(/^\/+/, '')
    if (seenRoutes.has(route)) throw Error('Duplicate subpackage page route: ' + route)
    seenRoutes.add(route)
    subpackagePages++
    for (const ext of ['.js', '.json', '.wxml', '.wxss']) if (!fs.existsSync(path.join(mp, route + ext))) throw Error('Missing subpackage page: ' + route + ext)
  }
}
const tabList = app.tabBar && Array.isArray(app.tabBar.list) ? app.tabBar.list : []
for (const tab of tabList) {
  if (!app.pages.includes(tab.pagePath)) throw Error('tabBar page must remain in main package: ' + tab.pagePath)
}
const config = JSON.parse(fs.readFileSync(path.join(root, 'project.config.json'), 'utf8'))
const ignored = config.packOptions.ignore.map(item => item.value.replace(/\\/g, '/'))
const packaged = files.filter(file => file.startsWith(mp + path.sep)).filter(file => {
  const relative = path.relative(mp, file).replace(/\\/g, '/')
  return !ignored.some(value => relative === value || relative.startsWith(value + '/'))
})
let mainPackageBytes = 0
const subpackageBytes = Object.fromEntries(subRoots.map(r => [r, 0]))
for (const file of packaged) {
  const relative = path.relative(mp, file).replace(/\\/g, '/')
  const size = fs.statSync(file).size
  const matchedSub = subRoots.find(r => relative.startsWith(r + '/'))
  if (matchedSub) subpackageBytes[matchedSub] += size
  else mainPackageBytes += size
}
const totalPackagedBytes = mainPackageBytes + Object.values(subpackageBytes).reduce((a, b) => a + b, 0)
if (mainPackageBytes >= 1600000) throw Error('Main package uncompressed bytes unexpectedly high: ' + mainPackageBytes)
console.log(JSON.stringify({
  scripts, json, requireLinks: links, wxssImports,
  mainPages: app.pages.length, subpackagePages, pages: app.pages.length + subpackagePages,
  estimatedUncompressedMainPackageBytes: mainPackageBytes,
  subpackageBytes, totalPackagedBytes
}))
