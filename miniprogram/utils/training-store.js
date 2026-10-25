const storage = require('./storage')
const units = require('./training-units')
const copy = value => JSON.parse(JSON.stringify(value))
function owner() { return storage.safeGet('USER_OPENID', '') || 'guest' }
function key() { return 'TRAINING_JOURNAL_V1_' + owner() }
function adoptGuest() {
  const account = owner()
  if (account === 'guest') return true
  const guestKey = 'TRAINING_JOURNAL_V1_guest', guest = storage.safeGet(guestKey, null)
  if (!guest || guest.claimedBy || storage.safeGet(key(), null)) return true
  if (!Array.isArray(guest.sessions) || !Array.isArray(guest.routines)) return false
  if (!storage.safeSet(key(), guest)) return false
  // The original guest copy remains recoverable; only the first explicit account adopts it.
  if (!storage.safeSet(guestKey, { ...guest, claimedBy: account })) return false
  return true
}
function read() {
  const value = storage.safeGet(key(), null)
  if (value === null) return { schemaVersion: 1, sessions: [], routines: [], conflicts: {} }
  if (value.schemaVersion !== 1 || !Array.isArray(value.sessions) || !Array.isArray(value.routines)) throw Error('训练记录格式异常，已保留原数据，请勿清理缓存。')
  return { ...copy(value), conflicts: value.conflicts && typeof value.conflicts === 'object' && !Array.isArray(value.conflicts) ? copy(value.conflicts) : {} }
}
function write(value) {
  if (!storage.safeSet(key(), value)) throw Error('本机记录保存失败，请检查存储空间后重试。')
}
function id(prefix) { return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10) }
function stamp(item) { item.updatedAt = Math.max(Date.now(), (item.updatedAt || 0) + 1); item.pending = true; return item }
function commit(type, item) {
  const state = read(), list = state[type], index = list.findIndex(row => row.id === item.id)
  stamp(item)
  if (index < 0) list.push(item); else list[index] = item
  write(state)
  return copy(item)
}
function session(sid) { return read().sessions.find(row => row.id === sid) || null }
function active() { return read().sessions.find(row => row.status === 'active') || null }
function finished() { return read().sessions.filter(row => row.status === 'finished').sort((a, b) => b.finishedAt - a.finishedAt) }
function validateExercise(ex) {
  if (!ex || typeof ex.id !== 'string' || !ex.id || !ex.name || !Number.isInteger(ex.sets) || ex.sets < 1 || ex.sets > 20 ||
    !Number.isFinite(ex.restSeconds) || ex.restSeconds < 0 || ex.restSeconds > 600) throw Error('请填写有效动作、1–20 组与 0–600 秒休息。')
  if (ex.repsMeaning !== undefined && !units.repsValues.includes(ex.repsMeaning)) throw Error('请选择有效的次数口径。')
  return copy(ex)
}
function lastExercise(ex) {
  // Never carry weights across different equipment/weight meanings.
  for (const past of finished()) {
    const match = past.exercises.find(row => row.exerciseId === ex.id && row.equipment === ex.equipment && row.weightMeaning === ex.weightMeaning && units.repsMeaning(row) === units.repsMeaning(ex))
    if (match && match.rows.some(row => row.done)) return match
  }
  return null
}
function start(spec) {
  const current = active()
  if (current) return { session: current, resumed: true }
  if (!spec || !Array.isArray(spec.exercises) || !spec.exercises.length || spec.exercises.length > 40) throw Error('课表需要 1–40 个动作。')
  const exercises = spec.exercises.map(input => {
    const ex = validateExercise(input), previous = lastExercise(ex)
    return { id: id('entry'), exerciseId: ex.id, name: ex.name, equipment: ex.equipment || 'unknown',
      weightMeaning: ex.weightMeaning || 'external', repsMeaning: units.repsMeaning(ex), kind: ex.kind || 'work', group: ex.group || '',
      restSeconds: ex.restSeconds, targetReps: ex.targetReps || '', mediaId: ex.mediaId || '', cue: ex.cue || '',
      lastText: previous ? previous.rows.filter(row => row.done).map(row => (row.weight === null ? '' : row.weight + 'kg × ') + (row.reps === null ? '未记次数' : row.reps + '次') + (row.seconds === null ? '' : ' / ' + row.seconds + '秒')).join('，') : '',
      rows: Array.from({ length: ex.sets }, (_, index) => {
        const candidate = previous && previous.rows[index], last = candidate && candidate.done ? candidate : null
        return { id: id('set'), done: false, weight: last ? last.weight : null, reps: last ? last.reps : null,
          seconds: last ? last.seconds : null, rir: null }
      }) }
  })
  const result = commit('sessions', { id: id('workout'), status: 'active', startedAt: Date.now(), finishedAt: null,
    title: String(spec.title || '本次训练').slice(0, 100), source: spec.source || null, exercises,
    feedback: null, recovery: null, adjustment: null, revision: null, updatedAt: 0 })
  return { session: result, resumed: false }
}
function update(sid, edit) {
  const current = session(sid)
  if (!current) throw Error('未找到这次训练，请返回重新打开。')
  edit(current)
  return commit('sessions', current)
}
function number(value, maximum, integer) {
  if (value === '' || value === null || value === undefined) return null
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0 || amount > maximum || integer && !Number.isInteger(amount)) throw Error('请输入有效范围内的数值。')
  return amount
}
function editRow(sid, entryId, rowId, field, value) {
  if (!['weight', 'reps', 'seconds', 'rir', 'done'].includes(field)) throw Error('记录字段无效。')
  return update(sid, current => {
    const ex = current.exercises.find(row => row.id === entryId), row = ex && ex.rows.find(item => item.id === rowId)
    if (!row) throw Error('这组记录已变动，请重新打开。')
    row[field] = field === 'done' ? value === true : number(value, { weight: 2000, reps: 1000, seconds: 86400, rir: 10 }[field], field !== 'weight')
  })
}
function copyPreviousRow(sid, entryId, rowId, clear = false) {
  return update(sid, current => {
    const ex = current.exercises.find(row => row.id === entryId), index = ex && ex.rows.findIndex(row => row.id === rowId)
    if (!ex || index < 0 || !clear && index === 0) throw Error('没有可复制的上一组。')
    const row = ex.rows[index], previous = ex.rows[index - 1]
    if (clear) { row.weight = null; row.reps = null; row.seconds = null; row.rir = null; row.done = false }
    else { row.weight = previous.weight; row.reps = previous.reps; row.seconds = previous.seconds }
  })
}
function finish(sid) {
  return update(sid, current => {
    if (current.status !== 'active') throw Error('这次训练已经结束。')
    if (!current.exercises.some(ex => ex.rows.some(row => row.done))) throw Error('至少记录一组后再结束；没有训练可选择放弃。')
    current.status = 'finished'; current.finishedAt = Date.now()
  })
}
function abandon(sid) { return update(sid, current => { if (current.status !== 'active') throw Error('训练已结束。'); current.status = 'abandoned'; current.finishedAt = Date.now() }) }
function feedback(sid, value, target = 'all') {
  if (!['easy', 'right', 'hard', 'discomfort', 'skipped'].includes(value)) throw Error('反馈选项无效。')
  return update(sid, current => {
    if (current.status !== 'finished') throw Error('请先结束本次训练。')
    if (target !== 'all' && !current.exercises.some(ex => ex.id === target)) throw Error('反馈动作不存在。')
    current.feedback = { value, target, at: Date.now() }; current.adjustment = null
  })
}
function recovery(sid, value) {
  if (!['good', 'some', 'poor', 'discomfort', 'cleared', 'skipped'].includes(value)) throw Error('恢复选项无效。')
  return update(sid, current => {
    if (current.status !== 'finished') throw Error('训练尚未结束。')
    if (current.recovery) current.recoveryHistory = [...(current.recoveryHistory || []), current.recovery]
    current.recovery = { value, at: Date.now() }; current.adjustment = null
  })
}
function proposal(past) {
  if (!past || !past.feedback && !past.recovery) return null
  const f = past.feedback || { value: 'skipped', target: 'all' }, r = past.recovery
  if (r && r.value === 'discomfort' || f.value === 'discomfort' && (!r || r.value !== 'cleared')) return { kind: 'stop', text: '你记录了不适，暂不自动调整训练。先确认是否适合继续，必要时寻求专业评估。处理后可在下方重新确认，原不适记录会保留。' }
  if (r && r.value === 'cleared') return { kind: 'hold', text: '已记录你对当前训练条件的重新确认。原不适反馈仍保留，本次不自动增加强度；这项确认不代表医学评估。' }
  if (f.value === 'hard' || r && r.value === 'poor') return { kind: 'lighter', text: '下一次可对相关动作减少一组，重量先保持。准备活动和拉伸不受影响。', target: r && r.value === 'poor' ? 'all' : f.target }
  if (f.value === 'easy') return { kind: 'hold', text: '已记录偏轻松。先结合实际次数、余力与恢复确认进阶条件，本次不自动加重。' }
  return { kind: 'hold', text: '沿用原安排；你可以在训练前调整。' }
}
function decision(sid, choice, targetSource) {
  if (!['apply', 'keep', 'undo'].includes(choice)) throw Error('选择无效。')
  return update(sid, current => { current.adjustment = choice === 'undo' ? null : { choice, at: Date.now(), targetSource: targetSource || current.source, basedOn: JSON.stringify([current.feedback, current.recovery]) } })
}
function lighterSpec(spec, past) {
  const result = copy(spec), hint = proposal(past)
  if (!hint || hint.kind !== 'lighter') return result
  const targets = past.exercises.filter(ex => hint.target === 'all' || ex.id === hint.target).map(ex => ex.exerciseId)
  const groups = result.exercises.filter(ex => targets.includes(ex.id) && ex.group).map(ex => ex.group)
  result.exercises = result.exercises.map(ex => ex.kind === 'work' && (hint.target === 'all' || targets.includes(ex.id) || ex.group && groups.includes(ex.group)) ? { ...ex, sets: Math.max(1, ex.sets - 1) } : ex)
  return result
}
function adjustmentPreview(spec, past) {
  const lighter = lighterSpec(spec, past)
  return lighter.exercises.flatMap((ex, i) => ex.sets !== spec.exercises[i].sets ? [{ name: ex.name, before: spec.exercises[i].sets, after: ex.sets }] : [])
}
function adjustedSpec(spec, past) {
  if (!past || !past.adjustment || past.adjustment.choice !== 'apply' ||
    past.adjustment.basedOn !== JSON.stringify([past.feedback, past.recovery]) ||
    JSON.stringify(past.adjustment.targetSource) !== JSON.stringify(spec.source)) return copy(spec)
  return lighterSpec(spec, past)
}
function saveRoutine(routine) {
  if (!routine.title || !Array.isArray(routine.exercises) || !routine.exercises.length || routine.exercises.length > 40) throw Error('请填写名称并加入 1–40 个动作。')
  routine.exercises.forEach(validateExercise)
  const groups = {}
  routine.exercises.forEach(ex => { if (ex.group) (groups[ex.group] || (groups[ex.group] = [])).push(ex) })
  Object.values(groups).forEach(items => {
    if (items.length !== 2 || items[0].sets !== items[1].sets) throw Error('每个超级组需要两个动作，且轮数相同。')
    if (items[0].kind !== items[1].kind) throw Error('超级组的两个动作需要使用相同的记录类型。')
    const positions = items.map(ex => routine.exercises.indexOf(ex))
    if (positions[1] !== positions[0] + 1) throw Error('超级组的两个动作需要相邻。')
  })
  const existing = read().routines.find(row => row.id === routine.id)
  return commit('routines', { ...copy(routine), id: routine.id || id('routine'), revision: existing ? existing.revision : null, updatedAt: existing ? existing.updatedAt : 0 })
}
function summary(item) {
  const rows = item.exercises.flatMap(ex => ex.rows)
  return { total: rows.length, done: rows.filter(row => row.done).length,
    work: item.exercises.filter(ex => ex.kind === 'work').reduce((n, ex) => n + ex.rows.filter(row => row.done).length, 0) }
}
function nextRow(item) {
  const visited = new Set()
  for (const ex of item.exercises) {
    if (ex.group) {
      if (visited.has(ex.group)) continue
      visited.add(ex.group)
      const group = item.exercises.filter(row => row.group === ex.group)
      for (let i = 0; i < Math.max(...group.map(row => row.rows.length)); i++) {
        for (const part of group) if (part.rows[i] && !part.rows[i].done) return { entryId: part.id, rowId: part.rows[i].id }
      }
    } else {
      const row = ex.rows.find(row => !row.done)
      if (row) return { entryId: ex.id, rowId: row.id }
    }
  }
  return null
}
function afterRest(item, entryId, rowId) {
  const ex = item.exercises.find(row => row.id === entryId), index = ex.rows.findIndex(row => row.id === rowId)
  if (!ex.group) return ex.restSeconds
  const group = item.exercises.filter(row => row.group === ex.group)
  return group.every(part => !part.rows[index] || part.rows[index].done) ? group[group.length - 1].restSeconds : 0
}
module.exports = { owner, key, read, write, adoptGuest, start, active, session, finished, editRow, copyPreviousRow, finish, abandon, feedback, recovery, proposal, decision, adjustedSpec, adjustmentPreview, saveRoutine, summary, nextRow, afterRest }
