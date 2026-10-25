// Uses the published miniprogram-automator protocol; no cloud writes or login calls.
const fs = require('node:fs')
const path = require('node:path')
async function connect(url = 'ws://127.0.0.1:9420') {
  const socket = new WebSocket(url), pending = new Map()
  await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(Error('Automation connection timed out')), 8000)
    socket.addEventListener('open', () => { clearTimeout(timer); resolve() }, { once: true })
    socket.addEventListener('error', () => { clearTimeout(timer); reject(Error('Automation server unavailable')) }, { once: true }) })
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data), request = pending.get(message.id)
    if (!request) return
    pending.delete(message.id); clearTimeout(request.timer)
    if (message.error) request.reject(Error(JSON.stringify(message.error))); else request.resolve(message.result)
  })
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = String(Date.now()) + Math.random()
    const timer = setTimeout(() => { pending.delete(id); reject(Error('Timed out: ' + method)) }, 25000)
    pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }))
  })
  return { send, async evaluate(fn, ...args) { const result = await send('App.callFunction', { functionDeclaration: fn.toString(), args }); return result.result },
    async screenshot(file) { const { data } = await send('App.captureScreenshot'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data, 'base64') },
    close() { socket.close() } }
}
async function main() {
  const app = await connect()
  try {
    console.log(JSON.stringify({ tool: await app.send('Tool.getInfo') }))
    console.log(JSON.stringify({ local: await app.evaluate(() => ({ authenticated: !!getApp().globalData.authenticated,
      hasLocalPlan: !!wx.getStorageSync('CURRENT_USER_PLAN'), page: getCurrentPages().map(page => page.route),
      canCallCloud: !!wx.cloud })) }))
    const cloudReadback = await app.evaluate(async () => {
      try {
        function stable(value) {
          if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']'
          if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}'
          return JSON.stringify(value)
        }
        wx.cloud.init({ env: 'cloud1-d9gjnumaka4a986dc', traceUser: false })
        const response = await wx.cloud.callFunction({ name: 'syncProfile', data: { action: 'load' } }), result = response.result
        return { success: result && result.success, hasPlan: !!(result && result.snapshot && result.snapshot.activePlan),
          hasRevision: !!(result && result.snapshot && Number.isSafeInteger(result.snapshot.revision)),
          weeks: result && result.snapshot && result.snapshot.activePlan && result.snapshot.activePlan.weeklySchedule && result.snapshot.activePlan.weeklySchedule.length,
          currentPlanMatchesCloud: !!(result && result.snapshot) && stable(result.snapshot.activePlan) === stable(wx.getStorageSync('CURRENT_USER_PLAN')),
          localPending: !!(wx.getStorageSync('PROFILE_SNAPSHOT') || {}).pending,
          requestIdPresent: !!response.requestID }
      } catch (error) { return { success: false, code: error.errCode || 'CLOUD_READ_FAILED', message: String(error.errMsg || error.message).slice(0, 180) } }
    })
    console.log(JSON.stringify({ cloudReadback }))
    const auditFile = path.resolve(__dirname, '../.impeccable/review/cloud-audit.json')
    fs.mkdirSync(path.dirname(auditFile), { recursive: true }); fs.writeFileSync(auditFile, JSON.stringify({ auditDate: '2026-10-23', operation: 'read-only', cloudReadback }, null, 2))
    const screenshot = path.resolve(__dirname, '../.impeccable/review/initial-miniapp.png')
    await app.screenshot(screenshot); console.log(JSON.stringify({ screenshot }))
  } finally { app.close() }
}
module.exports = { connect }
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1 })
