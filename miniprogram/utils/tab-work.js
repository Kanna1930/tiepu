// One cancellable content task per page. Navigation owns its actual motion window.
const motion = require('./tab-motion')
function cancel(page) {
  const task = page._tabWork
  if (!task) return
  clearTimeout(task.timer)
  page._tabWork = null
  task.resolve(false)
}
function run(page, work) {
  cancel(page)
  if (!motion.remaining()) return Promise.resolve(work())
  return new Promise((resolve, reject) => {
    const task = page._tabWork = { resolve, timer: null }
    function attempt() {
      if (page._tabWork !== task) return
      if (page._visible === false || page._unloaded) { cancel(page); return }
      const remaining = motion.remaining()
      // A newer gesture may have replaced the original transition.
      if (remaining) { task.timer = setTimeout(attempt, remaining + 20); return }
      page._tabWork = null
      try { resolve(work()) } catch (error) { reject(error) }
    }
    task.timer = setTimeout(attempt, motion.remaining() + 20)
  })
}
module.exports = { run, cancel }
