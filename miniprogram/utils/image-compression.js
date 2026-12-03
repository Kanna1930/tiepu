var LIMIT = 2 * 1024 * 1024
var TARGET_BYTES = 500 * 1024
function call(method, options) {
  return new Promise(function (resolve, reject) {
    options.success = resolve; options.fail = reject
    method(options)
  })
}
async function compressPhoto(path) {
  var fs = wx.getFileSystemManager()
  async function size(filePath) {
    var result = await call(fs.stat.bind(fs), { path: filePath })
    return result.stats.size
  }
  var originalSize = await size(path)
  var info = await call(wx.getImageInfo, { src: path })
  if (!info.width || !info.height || !Number.isFinite(info.width) || !Number.isFinite(info.height)) throw new Error('照片尺寸无效，请重新选择')
  // Long edge <= 1024px keeps nameplate text crisp while cutting VLM image tokens & upload latency by 4-6x.
  var qualities = [82, 76, 70, 62]
  var dimensions = [1024, 960, 800, 720]
  for (var i = 0; i < qualities.length; i++) {
    var ratio = Math.min(1, dimensions[i] / Math.max(info.width, info.height))
    var compressed = await call(wx.compressImage, { src: path, quality: qualities[i],
      compressedWidth: Math.max(1, Math.round(info.width * ratio)),
      compressedHeight: Math.max(1, Math.round(info.height * ratio)) })
    var bytes = await size(compressed.tempFilePath)
    if (bytes > 0 && bytes <= (i < 2 ? TARGET_BYTES : LIMIT)) {
      return { path: compressed.tempFilePath, bytes: bytes, originalBytes: originalSize }
    }
  }
  throw new Error('照片仍超过2MB，请重新选择清晰的器械照片')
}
module.exports = { compressPhoto: compressPhoto, MAX_BYTES: LIMIT, TARGET_BYTES: TARGET_BYTES }
