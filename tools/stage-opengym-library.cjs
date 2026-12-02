// Build the supplemental cloud catalogue and a separate media upload directory.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const exec = promisify(execFile)
const root = path.resolve(__dirname, '..')
const [source, output, ffmpeg] = process.argv.slice(2).map(value => path.resolve(value))
const revision = '8fb98b16861a2728652302a7e6e30c50548493a0'
const prefix = 'library/opengym-8fb98b16'
const filters = require('../miniprogram/data/atlas-filters')
const current = require('../cloudfunctions/getPurchasedMedia/manifest.json').animations
const existing = new Set(current.map(item => item.atlasId))
const muscleLabels = { abs:'腹肌', abdominals:'腹肌', ankles:'踝周肌群', brachialis:'肱肌', chest:'胸肌', core:'核心', feet:'足底肌群', 'grip muscles':'握力肌群', groin:'腹股沟内收肌', hands:'手部肌群', 'hip flexors':'髋屈肌', 'inner thighs':'大腿内侧', 'lower abs':'下腹', obliques:'腹斜肌', lats:'背阔肌', 'upper back':'上背', 'lower back':'下背', glutes:'臀肌', quads:'股四头肌', quadriceps:'股四头肌', hamstrings:'腘绳肌', calves:'小腿', pectorals:'胸肌', 'upper chest':'上胸', delts:'三角肌', 'rear deltoids':'三角肌后束', rhomboids:'菱形肌', 'rotator cuff':'肩袖肌群', shoulders:'肩部', soleus:'比目鱼肌', shins:'胫骨前肌', sternocleidomastoid:'胸锁乳突肌', biceps:'肱二头肌', triceps:'肱三头肌', forearms:'前臂', traps:'斜方肌', trapezius:'斜方肌', adductors:'内收肌', abductors:'外展肌', 'cardiovascular system':'心肺', 'levator scapulae':'肩胛提肌', serratus:'前锯肌', 'serratus anterior':'前锯肌', spine:'脊柱周围肌群', 'wrist extensors':'伸腕肌群', 'wrist flexors':'屈腕肌群' }
const extras = { landmine:'地雷管', 'weight plate':'杠铃片', sandbag:'沙袋', macebell:'训练锤铃', 'suspension trainer':'悬挂训练带', 'massage ball':'按摩球' }
const chinese = key => muscleLabels[key] || key
const hash = buffer => crypto.createHash('sha256').update(buffer).digest('hex')
function stage(file, kind, extension) {
  const buffer = fs.readFileSync(file), sha = hash(buffer)
  if (!buffer.length || buffer.length > 20 * 1024 * 1024) throw Error('Invalid media size: ' + file)
  const relative = kind + '/' + sha + '.' + extension
  const destination = path.join(output, 'media', relative)
  if (!fs.existsSync(destination)) fs.writeFileSync(destination, buffer)
  return [relative, sha, buffer.length]
}
async function main() {
  if (!source || !output || !ffmpeg || !path.relative(root, output).startsWith('..' + path.sep)) throw Error('Use a staging directory outside the workspace')
  for (const name of ['media/still', 'media/clip', 'results']) fs.mkdirSync(path.join(output, name), { recursive: true })
  const zh = JSON.parse(fs.readFileSync(path.join(source, 'i18n/zh.json'), 'utf8'))
  const all = fs.readdirSync(path.join(source, 'exercises')).filter(file => /^\d+\.json$/.test(file)).sort().map(file => JSON.parse(fs.readFileSync(path.join(source, 'exercises', file), 'utf8')))
  const candidates = all.filter(item => !item.variantOf && !existing.has(item.id))
  if (candidates.length !== 4308) throw Error('Source inventory changed, expected 4308 candidates')
  const rows = [], details = {}, assets = {}, motion = []
  let next = 0, done = 0
  async function worker() {
    while (next < candidates.length) {
      const index = next++, item = candidates[index], id = 'og_' + item.id
      const still = path.join(source, 'media/still', item.id + '.webp'), clip = path.join(source, 'media/clip', item.id + '.mp4')
      const localResult = path.join(output, 'results', item.id + '.json')
      let animated
      if (fs.existsSync(localResult)) animated = JSON.parse(fs.readFileSync(localResult, 'utf8')).animated
      else {
        const { stdout } = await exec(ffmpeg, ['-hide_banner', '-v', 'error', '-threads', '1', '-filter_threads', '1', '-i', clip, '-an', '-vf', 'mpdecimate', '-frames:v', '2', '-f', 'framemd5', '-'], { timeout: 30000, windowsHide: true })
        const frames = stdout.split(/\r?\n/).filter(line => /^\d+,/.test(line)).length
        if (!frames) throw Error('Cannot decode ' + item.id)
        animated = frames > 1
        fs.writeFileSync(localResult, JSON.stringify({ animated }))
      }
      const image = fs.readFileSync(still)
      if (image.toString('ascii', 0, 4) !== 'RIFF' || image.toString('ascii', 8, 12) !== 'WEBP') throw Error('Invalid WebP ' + item.id)
      const poster = stage(still, 'still', 'webp')
      assets[id] = animated ? { poster, clip: stage(clip, 'clip', 'mp4') } : { poster }
      const equipment = item.equipment || 'unknown', label = filters.equipmentTypes.find(type => type.id === equipment)?.name || extras[equipment] || equipment
      const name = zh[item.id]?.name
      const instructions = Array.isArray(zh[item.id]?.instructions) && zh[item.id].instructions.length ? zh[item.id].instructions : item.instructions
      if (!name || typeof item.name !== 'string' || !Array.isArray(instructions) || instructions.length > 30 || instructions.some(step => typeof step !== 'string' || step.length > 4000)) throw Error('Invalid exercise ' + item.id)
      rows[index] = [id, name, item.name, item.bodyPart.replace(/ /g, '_'), equipment, label, [chinese(item.target)], animated ? 1 : 0]
      details[id] = { instructions, secondaryMuscles: (item.secondaryMuscles || []).map(chinese), exerciseType: item.category === 'stretching' ? '拉伸' : item.category === 'cardio' ? '有氧' : '' }
      motion[index] = { id, animated }
      if (++done % 500 === 0) console.log('Validated', done, '/', candidates.length)
    }
  }
  await Promise.all(Array.from({ length: 12 }, worker))
  const counts = { source: all.length, aliases: all.filter(item => item.variantOf).length, retained: existing.size, added: rows.length, animated: motion.filter(item => item.animated).length }
  counts.stillOnly = rows.length - counts.animated
  const catalog = { revision, rows, details }
  const manifest = { revision, prefix, assets }
  fs.writeFileSync(path.join(output, 'opengym-catalog.json'), JSON.stringify(catalog))
  fs.writeFileSync(path.join(output, 'opengym-assets.json'), JSON.stringify(manifest))
  fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(counts, null, 2))
  console.log(JSON.stringify(counts))
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
