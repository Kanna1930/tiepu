const mapping = require('../skills/lzheng-fitness/rules/plan-media')
const library = require('./exercise-library')
const purchased = require('./purchased-media')
function teaching(id) {
  const extra = purchased.animation(id)
  if (extra && extra.supplemental && purchased.known(extra)) return { id, name: extra.title, supplemental: true }
  const item = library.find(mapping.atlasId(id))
  if (!item || !purchased.known(purchased.animation(item.id))) return null
  return { id: item.id, name: item.name }
}
module.exports = { teaching }
