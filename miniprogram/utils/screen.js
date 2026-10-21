let appliedState = false
let operationQueue = Promise.resolve()

function callKeepScreenApi(keepScreenOn) {
  if (typeof wx === 'undefined' || !wx.setKeepScreenOn) {
    return Promise.resolve({
      success: false,
      changed: false,
      keepScreenOn: appliedState,
      reason: 'API_UNAVAILABLE'
    })
  }

  return new Promise((resolve) => {
    wx.setKeepScreenOn({
      keepScreenOn,
      success() {
        appliedState = keepScreenOn
        resolve({ success: true, changed: true, keepScreenOn })
      },
      fail(error) {
        console.warn(`[screen] 设置常亮为 ${keepScreenOn} 失败`, error)
        resolve({
          success: false,
          changed: false,
          keepScreenOn: appliedState,
          error
        })
      }
    })
  })
}

function setKeepScreenOn(keepScreenOn = true) {
  const targetState = Boolean(keepScreenOn)

  operationQueue = operationQueue
    .catch(() => undefined)
    .then(() => {
      if (appliedState === targetState) {
        return {
          success: true,
          changed: false,
          keepScreenOn: appliedState
        }
      }

      return callKeepScreenApi(targetState)
    })

  return operationQueue
}

function enableKeepScreenOn() {
  return setKeepScreenOn(true)
}

function releaseKeepScreenOn() {
  return setKeepScreenOn(false)
}

function getKeepScreenState() {
  return appliedState
}

function resetForTest() {
  appliedState = false
  operationQueue = Promise.resolve()
}

module.exports = {
  setKeepScreenOn,
  enableKeepScreenOn,
  releaseKeepScreenOn,
  getKeepScreenState,
  _resetForTest: resetForTest
}
