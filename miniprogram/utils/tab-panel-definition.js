// Capture existing Page controllers without registering another Page when a
// lazy component imports them. Legacy routes still register normally.
const definitions = Object.create(null)
let capturing = 0
function register(key, pageRegister, definition) {
  definitions[key] = definition
  if (!capturing && typeof pageRegister === 'function') {
    const legacy = require('./tab-router').legacy(definition)
    pageRegister(key === 'home' || key === 'library' ? require('./share').legacyPage(legacy, key === 'library' ? 'category' : 'home') : legacy)
  }
  return definition
}
function get(key, load) {
  if (!definitions[key]) {
    capturing++
    try { load() } finally { capturing-- }
  }
  if (!definitions[key]) throw Error('Missing tab panel: ' + key)
  return definitions[key]
}
module.exports = { register, get }
