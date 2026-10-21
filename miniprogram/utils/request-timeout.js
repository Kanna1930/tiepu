// A client deadline does not cancel the server operation. Late responses must not update local state.
function run(operation, milliseconds, code) {
  return new Promise(function (resolve, reject) {
    var finished = false
    var timer = setTimeout(function () {
      if (finished) return
      finished = true
      var error = new Error('网络响应超时，请稍后重试；本机内容仍可使用。')
      error.code = code || 'REQUEST_TIMEOUT'
      reject(error)
    }, milliseconds)
    Promise.resolve().then(operation).then(function (value) {
      if (finished) return
      finished = true; clearTimeout(timer); resolve(value)
    }, function (error) {
      if (finished) return
      finished = true; clearTimeout(timer); reject(error)
    })
  })
}
module.exports = { run: run }
