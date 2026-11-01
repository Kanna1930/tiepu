// Sequential native regression with private backups and full-storage restoration checks.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { execFile } = require('node:child_process')
const { connect } = require('./miniapp-probe.cjs')
const root = path.resolve(__dirname, '..'), folder = path.resolve(process.env.TIEPU_STAGE6_PRIVATE_DIR || '')
const relative = path.relative(root, folder)
if (!process.env.TIEPU_STAGE6_PRIVATE_DIR || !relative || !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) throw Error('Private folder must be outside the project')
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex')
async function main() {
  fs.mkdirSync(folder, { recursive: true })
  const app = await connect(), report = { verifiedAt: new Date().toISOString(), physicalDevices: 0, cloudWrites: false, checks: [] }
  const snapshot = () => app.evaluate(() => wx.getStorageInfoSync().keys.sort().map(key => [key, wx.getStorageSync(key)]))
  const before = await snapshot()
  fs.writeFileSync(path.join(folder, 'native-storage-before-private.json'), JSON.stringify(before))
  try {
    await app.evaluate(() => {
      if (typeof wx.showModal !== 'function' || typeof wx.showActionSheet !== 'function') throw Error('Native APIs unavailable')
      getApp().__tiepuStage6Originals = { showModal: wx.showModal, showActionSheet: wx.showActionSheet }
    })
    for (const name of ['miniapp-stage4-check.cjs', 'miniapp-stage5-types-check.cjs', 'miniapp-stage5-superset-check.cjs']) {
      let result
      try {
        result = await new Promise(resolve => execFile(process.execPath, [path.join(__dirname, name)], {
          cwd: root, timeout: 150000, env: { ...process.env, TIEPU_UI_PRIVATE_BACKUP: path.join(folder, name + '-backup-private.json') }
        }, (error, stdout, stderr) => resolve({ exitCode: error ? error.code || 1 : 0, stdout, stderr })))
      } finally {
        await app.evaluate(() => { const originals = getApp().__tiepuStage6Originals; for (const name of Object.keys(originals)) wx[name] = originals[name] })
      }
      fs.writeFileSync(path.join(folder, name + '-log-private.json'), JSON.stringify(result))
      const originalStorageUnchanged = hash(await snapshot()) === hash(before)
      report.checks.push({ name, exitCode: result.exitCode, originalStorageUnchanged })
      console.log(JSON.stringify(report.checks.at(-1)))
      if (result.exitCode !== 0 || !originalStorageUnchanged) throw Error('Native check or full-storage restoration failed: ' + name)
    }
    report.success = true
  } catch (error) { report.success = false; report.error = error.message; process.exitCode = 1 }
  finally {
    report.nativeApisRestored = await app.evaluate(() => { const a = getApp(), o = a.__tiepuStage6Originals; if (!o) return false
      for (const name of Object.keys(o)) wx[name] = o[name]
      const ok = Object.keys(o).every(name => typeof wx[name] === 'function' && wx[name] === o[name]); delete a.__tiepuStage6Originals; return ok })
    report.entireMiniProgramStorageUnchanged = hash(await snapshot()) === hash(before)
    if (!report.nativeApisRestored || !report.entireMiniProgramStorageUnchanged) { report.success = false; process.exitCode = 1 }
    fs.writeFileSync(path.join(folder, 'native-result.json'), JSON.stringify(report, null, 2)); app.close(); console.log(JSON.stringify(report))
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
