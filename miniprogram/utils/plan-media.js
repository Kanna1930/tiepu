const mapping = require('../skills/lzheng-fitness/rules/plan-media')
const library = require('./exercise-library')
const purchased = require('./purchased-media')
const supplement = require('./opengym-library')
function teaching(id) {
  const extra = purchased.animation(id)
  if (extra && extra.supplemental && purchased.known(extra)) return { id, name: extra.title, supplemental: true }
  const mapped = mapping.atlasId(id)
  if (mapped && supplement.idPattern.test(mapped)) {
    const found = supplement.find(mapped)
    return { id: mapped, name: (found && found.name) || id, opengym: true }
  }
  const item = library.find(mapped)
  if (!item || !purchased.known(purchased.animation(item.id))) return null
  return { id: item.id, name: item.name }
}
module.exports = { teaching }
