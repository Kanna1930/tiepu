var config = require('../config/env')
function fileID(path) {
  if (typeof path !== 'string' || !/^library\/[a-z0-9-]+\/[a-f0-9]{64}\.(gif|mp4|jpg)$/.test(path)) throw new Error('INVALID_MEDIA_PATH')
  return 'cloud://' + config.cloudEnvId + '.' + config.cloudStorageBucket + '/' + path
}
module.exports = { fileID: fileID }
