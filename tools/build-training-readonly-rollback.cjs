// Build a private emergency package preserving v2 reads while refusing all saves. Does not deploy.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict'), crypto = require('node:crypto')
const root = path.resolve(__dirname, '..'), folder = path.resolve(process.env.TIEPU_STAGE6_PRIVATE_DIR || ''), relative = path.relative(root, folder)
if (!process.env.TIEPU_STAGE6_PRIVATE_DIR || !relative || !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) throw Error('Private folder must be outside the project')
async function main() {
  const target = path.join(folder, 'readonly-rollback-project'), dest = path.join(target, 'cloudfunctions/syncTraining')
  if (fs.existsSync(target)) throw Error('Rollback package exists; inspect instead of overwriting')
  const source = fs.readFileSync(path.join(root, 'cloudfunctions/syncTraining/index.js'), 'utf8')
  const marker = "    const db = cloud.database()"
  assert.equal(source.split(marker).length, 2)
  const patched = source.replace(marker, "    if (event.action === 'save') return { success: false, code: 'MAINTENANCE_READ_ONLY' }\n" + marker)
  const module = { exports: {} }, db = { createCollection: async () => {}, collection: () => ({ where: () => ({ orderBy: () => ({ skip: () => ({ limit: () => ({ get: async () => ({ data: [] }) }) }) }) }) }) }
  const cloud = { init() {}, getWXContext: () => ({ OPENID: 'synthetic-rollback-test' }), database: () => db }
  vm.runInNewContext(patched, { module, exports: module.exports, require: name => name === 'wx-server-sdk' ? cloud : require(name), Buffer, console })
  const save = await module.exports.main({ action: 'save', protocolVersion: 2 })
  assert.equal(save.code, 'MAINTENANCE_READ_ONLY'); assert.equal(save.protocolVersion, 2)
  const list = await module.exports.main({ action: 'list', protocolVersion: 2 })
  assert.equal(list.success, true); assert.equal(list.protocolVersion, 2)
  fs.mkdirSync(dest, { recursive: true }); fs.mkdirSync(path.join(target, 'miniprogram'))
  fs.writeFileSync(path.join(dest, 'index.js'), patched)
  for (const file of ['config.json', 'package.json']) fs.copyFileSync(path.join(root, 'cloudfunctions/syncTraining', file), path.join(dest, file))
  fs.writeFileSync(path.join(target, 'project.config.json'), JSON.stringify({ appid: 'wx60e7a7a58572eafa', compileType: 'miniprogram', cloudfunctionRoot: 'cloudfunctions/', miniprogramRoot: 'miniprogram/' }, null, 2))
  const report = { builtAt: new Date().toISOString(), deployed: false, preservesProtocolVersion: 2, rejectsSaves: true, emptyListReadable: true, sha256: crypto.createHash('sha256').update(patched).digest('hex') }
  fs.writeFileSync(path.join(folder, 'rollback-build-result.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report))
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
