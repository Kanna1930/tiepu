// Public catalogue and a bounded sample only. No cloud upload or production catalogue replacement.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const reference = 'e9a303877d02e4237b183f96a9a6603990e8fafb'
const root = path.resolve(__dirname, '..')
const cache = path.join(root, '.codex-remote-attachments/opengym-audit')
const reportFolder = path.join(root, 'docs/opengym-material-audit')
const local = require('../cloudfunctions/getPurchasedMedia/manifest.json').animations
const atlas = require('../miniprogram/data/atlas-index')
const bodyParts = ['back', 'cardio', 'chest', 'full-body', 'lower-arms', 'lower-legs', 'neck', 'shoulders', 'upper-arms', 'upper-legs', 'waist']
const base = `https://raw.githubusercontent.com/DuarteSantos8/openGym/${reference}/`
async function download(relative, target) {
  if (fs.existsSync(target)) return fs.readFileSync(target)
  const response = await fetch(base + relative, { signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw Error(`${response.status}: ${relative}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, buffer)
  return buffer
}
function normalized(name) { return name.toLowerCase().replace(/\((?:female|male)\)|\b(?:female|male)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim() }
async function main() {
  fs.mkdirSync(cache, { recursive: true }); fs.mkdirSync(reportFolder, { recursive: true })
  const rows = []
  await Promise.all(bodyParts.map(async bodyPart => {
    const markdown = (await download(`catalogue/browse/${bodyPart}.md`, path.join(cache, reference, 'browse', bodyPart + '.md'))).toString('utf8')
    const pattern = /^\| \[([^\]]+)\]\(\.\.\/exercises\/[^)]+\) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|/gm
    for (const match of markdown.matchAll(pattern)) rows.push({ id: match[1], name: match[2].trim(), equipment: match[3].trim(), target: match[4].trim(), bodyPart })
  }))
  const remote = [...new Map(rows.map(row => [row.id, row])).values()].sort((a, b) => a.id.localeCompare(b.id))
  const inventoryCache = path.join(cache, reference, 'exercise-tree.json'), aliasCache = path.join(cache, reference, 'non-browse-entries.json')
  const inventory = JSON.parse(fs.readFileSync(fs.existsSync(inventoryCache) ? inventoryCache : path.join(reportFolder, 'source-inventory.json')))
  const aliases = fs.existsSync(aliasCache) ? JSON.parse(fs.readFileSync(aliasCache)) : JSON.parse(fs.readFileSync(path.join(reportFolder, 'aliases.json'))).aliases
  if (aliases.length !== inventory.ids.length - remote.length || aliases.some(row => !row.variantOf || row.name)) throw Error('源目录与浏览目录差异需要重新核对。')
  const zh = JSON.parse((await download('catalogue/i18n/zh.json', path.join(cache, reference, 'zh.json'))).toString('utf8'))
  const localIds = new Set(local.map(item => item.atlasId)), localNames = new Set(atlas.map(row => normalized(row[2])))
  const remoteIds = new Set(remote.map(row => row.id))
  const missing = remote.filter(row => !localIds.has(row.id)).map(row => ({ ...row, nameZh: zh[row.id]?.name || '',
    nameAlreadyPresent: localNames.has(normalized(row.name)), picture: `https://github.com/DuarteSantos8/openGym/blob/${reference}/catalogue/media/still/${row.id}.webp`,
    clip: `https://github.com/DuarteSantos8/openGym/blob/${reference}/catalogue/media/clip/${row.id}.mp4` }))
  const equipment = Object.fromEntries([...new Set(missing.map(row => row.equipment))].sort().map(name => [name, missing.filter(row => row.equipment === name).length]))
  const priorityPatterns = [/hip thrust/i, /hack squat/i, /bulgarian/i, /landmine/i, /face pull/i, /smith.*squat/i, /reverse.*(pec|fly)/i, /cable.*y.?raise/i, /pallof/i, /dead bug/i, /single.*leg.*press/i, /suitcase.*carry/i]
  const selected = []
  for (const pattern of priorityPatterns) {
    const candidate = missing.find(row => pattern.test(row.name) && !/female/i.test(row.name) && !selected.some(old => old.id === row.id))
    if (candidate) selected.push(candidate)
  }
  for (const candidate of selected.slice(0, 8)) {
    const exercise = JSON.parse((await download(`catalogue/exercises/${candidate.id}.json`, path.join(cache, reference, 'exercises', candidate.id + '.json'))).toString('utf8'))
    candidate.metadata = { category: exercise.category, femaleVariant: exercise.femaleVariant || null, variantOf: exercise.variantOf || null, instructionCount: exercise.instructions?.length || 0 }
    candidate.files = []
    for (const [kind, ext] of [['still', 'webp'], ['clip', 'mp4']]) {
      const target = path.join(cache, reference, 'samples', candidate.id + '.' + ext)
      const buffer = await download(`catalogue/media/${kind}/${candidate.id}.${ext}`, target)
      candidate.files.push({ kind, path: target, bytes: buffer.length, sha256: crypto.createHash('sha256').update(buffer).digest('hex') })
    }
  }
  const summary = { reference, source: `https://github.com/DuarteSantos8/openGym/tree/${reference}/catalogue`,
    localAnimations: local.length, sourceJsonFiles: inventory.ids.length, aliasFiles: aliases.length,
    remoteEntries: remote.length, matchingIds: remote.filter(row => localIds.has(row.id)).length,
    missingEntries: missing.length, localIdsNotFound: [...localIds].filter(id => !remoteIds.has(id)),
    missingWithExistingNormalizedName: missing.filter(row => row.nameAlreadyPresent).length,
    sourceMedia: { clips: inventory.clipCount, stills: inventory.stillCount, bytes: inventory.totalMediaBytes, missingPairedMedia: inventory.withoutBothMedia },
    note: '6554 个 JSON 中有 922 个 variantOf 别名，实际可浏览条目 5632。差集包含新动作、细分变式及人物示范版本，不等于同数量全新训练动作；未改动现有云端或教学映射。', equipment, selected }
  const motionFile = path.join(cache, reference, 'samples/clip-motion-report.json'), decodeFile = path.join(cache, reference, 'samples/clip-decode-report.json')
  if (fs.existsSync(motionFile) && fs.existsSync(decodeFile)) {
    const motion = JSON.parse(fs.readFileSync(motionFile)), decode = JSON.parse(fs.readFileSync(decodeFile))
    summary.sampleReview = { samples: motion.length, decoded: decode.every(row => row.decoded), dimensions: '180 × 180',
      samplePositions: motion[0].samplePositions, samplesWithDifferentFrames: motion.filter(row => row.uniqueSampleFrames > 1).length,
      conclusion: '8 个候选 MP4 可解码，但每个视频四处抽样帧内容相同；暂作为静态图片候选，不标为已核验的动态动作教学。该结果不外推到全部源素材。' }
    fs.writeFileSync(path.join(reportFolder, 'sample-validation.json'), JSON.stringify({ reference, decode, motion, conclusion: summary.sampleReview.conclusion }, null, 2))
  }
  fs.writeFileSync(path.join(reportFolder, 'missing-entries.json'), JSON.stringify({ reference, missing }, null, 2))
  fs.writeFileSync(path.join(reportFolder, 'summary.json'), JSON.stringify(summary, null, 2))
  fs.writeFileSync(path.join(reportFolder, 'aliases.json'), JSON.stringify({ reference, aliases: aliases.sort((a, b) => a.id.localeCompare(b.id)) }, null, 2))
  fs.writeFileSync(path.join(reportFolder, 'source-inventory.json'), JSON.stringify(inventory, null, 2))
  console.log(JSON.stringify({ local: summary.localAnimations, remote: summary.remoteEntries, common: summary.matchingIds, missing: summary.missingEntries,
    existingNameVariants: summary.missingWithExistingNormalizedName, samples: selected.map(row => ({ id: row.id, name: row.name, nameZh: row.nameZh, files: row.files?.length || 0 })), reports: reportFolder }))
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
