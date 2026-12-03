const storage = require('./storage')
const units = require('./training-units')
const adjustments = require('./training-adjustments')
const weightInput = require('./training-weight')
const setTypes = require('./training-sets')
const flow = require('./training-flow')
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
  if (!setTypes.values.includes(ex.kind) || ex.setKinds !== undefined && (!Array.isArray(ex.setKinds) || ex.setKinds.length !== ex.sets || ex.setKinds.some(kind => !setTypes.values.includes(kind)))) throw Error('请为每组选择正式组、热身组或整理活动。')
  if (['betweenRestSeconds', 'roundRestSeconds'].some(field => ex[field] !== undefined && (!Number.isInteger(ex[field]) || ex[field] < 0 || ex[field] > 600))) throw Error('超级组休息需为 0–600 秒的整数。')
  return copy(ex)
}
function start(spec) {
  const state = read(), current = state.sessions.find(item => item.status === 'active')
  if (current) return { session: current, resumed: true }
  if (!spec || !Array.isArray(spec.exercises) || !spec.exercises.length || spec.exercises.length > 40) throw Error('课表需要 1–40 个动作。')
  spec.exercises.forEach(validateExercise); validateGroups(spec.exercises, false)
  const exercises = spec.exercises.map(input => {
    const ex = validateExercise(input), kinds = setTypes.planned(ex), previous = {}, positions = {}
    for (const kind of new Set(kinds)) previous[kind] = weightInput.reference(state.sessions, { ...ex, kind })
    return { id: id('entry'), exerciseId: ex.id, name: ex.name, equipment: ex.equipment || 'unknown',
      weightMeaning: ex.weightMeaning || 'external', repsMeaning: units.repsMeaning(ex), kind: ex.kind || 'work', group: ex.group || '',
      restSeconds: ex.restSeconds, targetReps: ex.targetReps || '', mediaId: ex.mediaId || '', cue: ex.cue || '',
      ...(ex.betweenRestSeconds === undefined ? {} : { betweenRestSeconds: ex.betweenRestSeconds }), ...(ex.roundRestSeconds === undefined ? {} : { roundRestSeconds: ex.roundRestSeconds }),
      lastText: Object.entries(previous).filter(([, ref]) => ref).map(([kind, ref]) => setTypes.label(kind) + '：' + ref.rows.map(row => (row.weight === null ? '' : row.weight + 'kg × ') + (row.reps === null ? '未记次数' : row.reps + '次') + (row.seconds === null ? '' : ' / ' + row.seconds + '秒')).join('，')).join('；'),
      rows: Array.from({ length: ex.sets }, (_, index) => {
        const kind = kinds[index], ref = previous[kind], position = positions[kind] || 0
        positions[kind] = position + 1
        const candidate = ref && ref.entry.rows.filter(row => setTypes.kind(ref.entry, row) === kind)[position], last = candidate && setTypes.done(candidate) ? candidate : null
        return { id: id('set'), kind, done: false, weight: last ? last.weight : null, reps: last ? last.reps : null,
          seconds: last ? last.seconds : null, rir: null }
      }) }
  })
  const result = stamp({ id: id('workout'), status: 'active', startedAt: Date.now(), finishedAt: null,
    title: String(spec.title || '本次训练').slice(0, 100), source: spec.source || null, exercises,
    feedback: null, recovery: null, adjustment: null, restState: { schemaVersion: 1, active: null }, revision: null, updatedAt: 0 })
  if (spec.appliedAdjustment) {
    const applied = spec.appliedAdjustment, past = state.sessions.find(item => item.id === applied.sourceSessionId), decision = past && past.adjustment
    if (!decision || decision.id !== applied.decisionId || decision.ruleVersion !== adjustments.RULE_VERSION || decision.choice !== 'apply' || adjustments.used(past) || adjustments.proposal(past)?.kind !== 'lighter' ||
      applied.basedOn !== adjustments.evidenceKey(past) || decision.basedOn !== applied.basedOn || JSON.stringify(decision.targetSource) !== JSON.stringify(spec.source)) throw Error('建议依据或课表已变化，请重新查看后再开始。')
    result.appliedAdjustment = { decisionId: decision.id, sourceSessionId: past.id, basis: copy(decision.basis), changes: copy(decision.changes), ruleVersion: decision.ruleVersion, appliedAt: Date.now() }
    past.adjustment.usedBy = result.id; past.consumedEvidenceKey = applied.basedOn
    adjustments.event(past, 'consume', { decisionId: decision.id, usedBy: result.id, targetSource: decision.targetSource, basis: decision.basis, changes: decision.changes })
    stamp(past)
  }
  state.sessions.push(result); write(state)
  return { session: copy(result), resumed: false }
}
function update(sid, edit) {
  const current = session(sid)
  if (!current) throw Error('未找到这次训练，请返回重新打开。')
  if (edit(current) === false) return copy(current)
  return commit('sessions', current)
}
function number(value, maximum, integer) {
  if (value === '' || value === null || value === undefined) return null
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0 || amount > maximum || integer && !Number.isInteger(amount)) throw Error('请输入有效范围内的数值。')
  return amount
}
function editRow(sid, entryId, rowId, field, value) {
  if (!['weight', 'reps', 'seconds', 'rir', 'done', 'kind'].includes(field)) throw Error('记录字段无效。')
  return update(sid, current => {
    const ex = current.exercises.find(row => row.id === entryId), row = ex && ex.rows.find(item => item.id === rowId)
    if (!row) throw Error('这组记录已变动，请重新打开。')
    if (field === 'kind' && !setTypes.values.includes(value)) throw Error('请选择有效的组类型。')
    const next = field === 'kind' ? value : field === 'done' ? value === true : number(value, { weight: 2000, reps: 1000, seconds: 86400, rir: 10 }[field], field !== 'weight')
    if ((field === 'kind' ? setTypes.kind(ex, row) : row[field]) === next) return false
    if (current.status === 'finished') adjustments.invalidate(current, '实际训练记录已纠正')
    row[field] = next
    if (field === 'done' && next) row.skipped = false
    if (field === 'done' && current.status === 'active') flow.transition(current, entryId, rowId, () => id('rest'))
  })
}
function setSkipped(sid, entryId, rowId, skipped) {
  if (typeof skipped !== 'boolean') throw Error('跳过状态无效。')
  return update(sid, current => {
    const ex = current.exercises.find(ex => ex.id === entryId), row = ex && ex.rows.find(row => row.id === rowId)
    if (!row) throw Error('这组记录已变动，请重新打开。')
    if ((row.skipped === true) === skipped) return false
    if (current.status === 'finished') adjustments.invalidate(current, '训练组的跳过状态已纠正')
    row.skipped = skipped; row.done = false
    if (current.status === 'active') flow.transition(current, entryId, rowId, () => id('rest'))
  })
}
function readRest(sid, now = Date.now()) {
  const current = session(sid), state = current && current.restState
  if (!state) return null
  if (state.schemaVersion !== 1) throw Error('休息状态版本无法识别，原记录已保留。')
  if (!state.active) return null
  if (!flow.validRest(current, state.active) || state.active.deadline <= now) { update(sid, item => { item.restState.active = null }); return null }
  return { ...copy(state.active), remaining: Math.min(state.active.totalSeconds, Math.ceil((state.active.deadline - now) / 1000)) }
}
function setRest(sid, restId, detail) {
  return update(sid, current => {
    const active = current.restState && current.restState.active
    if (!active || active.id !== restId || current.status !== 'active') return false
    if (!detail.running) { current.restState.active = null; return }
    if (!flow.validRest(current, { ...active, deadline: detail.deadline, totalSeconds: detail.totalSeconds })) throw Error('休息状态无效，原截止时间已保留。')
    if (detail.deadline > Date.now() + detail.totalSeconds * 1000 + 1000) throw Error('休息截止时间超出范围，原时间已保留。')
    if (active.deadline === detail.deadline && active.totalSeconds === detail.totalSeconds) return false
    active.deadline = detail.deadline; active.totalSeconds = detail.totalSeconds
  })
}
function importLegacyRest(sid, saved) {
  return update(sid, current => {
    if (current.restState) return false
    const ex = saved && current.exercises.find(ex => ex.rows.some(row => row.id === saved.rowId))
    const next = ex ? { ...copy(saved), id: id('rest'), phase: 'legacy', entryId: ex.id } : null
    current.restState = { schemaVersion: 1, active: next && flow.validRest(current, next) ? next : null }
  })
}
function copyPreviousRow(sid, entryId, rowId, clear = false) {
  return update(sid, current => {
    const ex = current.exercises.find(row => row.id === entryId), index = ex && ex.rows.findIndex(row => row.id === rowId)
    if (!ex || index < 0 || !clear && index === 0) throw Error('没有可复制的上一组。')
    const row = ex.rows[index], previous = ex.rows[index - 1]
    const before = JSON.stringify(row)
    if (clear) { row.weight = null; row.reps = null; row.seconds = null; row.rir = null; row.done = false; row.skipped = false }
    else { row.weight = previous.weight; row.reps = previous.reps; row.seconds = previous.seconds }
    if (JSON.stringify(row) === before) return false
    if (current.status === 'finished') adjustments.invalidate(current, '实际训练记录已纠正')
    if (clear && current.status === 'active') flow.transition(current, entryId, rowId, () => id('rest'))
  })
}
function appendSet(sid, entryId) {
  return update(sid, current => {
    if (current.status !== 'active') throw Error('只能为进行中的训练增加组。')
    const ex = current.exercises.find(ex => ex.id === entryId)
    if (!ex) throw Error('动作不存在，请重新打开训练。')
    const members = ex.group ? current.exercises.filter(part => part.group === ex.group) : [ex]
    if (members.some(part => part.rows.length >= 20)) throw Error('每个动作最多 20 组；超级组两个动作需同时增加一轮。')
    if (members.some(part => part.rows.length !== ex.rows.length)) throw Error('超级组轮数不一致，已保留原记录。')
    const kind = setTypes.kind(ex, ex.rows[ex.rows.length - 1])
    if (!setTypes.values.includes(kind)) throw Error('请先明确最后一组的类型，再增加一组。')
    for (const part of members) {
      const last = part.rows[part.rows.length - 1]
      part.rows.push({ id: id('set'), kind, done: false, skipped: false, weight: last.weight, reps: last.reps, seconds: last.seconds, rir: null })
    }
  })
}
function swapExercise(sid, entryId, replacement) {
  if (!replacement || typeof replacement.id !== 'string' || !replacement.id || !replacement.name) {
    throw Error('请选择有效替代动作。')
  }
  const pastSessions = read().sessions
  return update(sid, current => {
    if (current.status !== 'active') throw Error('只能替换进行中训练里的动作。')
    const ex = current.exercises.find(item => item.id === entryId)
    if (!ex) throw Error('动作不存在，请重新打开训练。')
    if (replacement.id === ex.exerciseId) throw Error('请选择与当前不同的替代动作。')
    const equipment = replacement.equipment || 'unknown'
    const weightMeaning = replacement.weightMeaning || 'external'
    const repsMeaning = replacement.repsMeaning && units.repsValues.includes(replacement.repsMeaning) ? replacement.repsMeaning : 'total'
    const kinds = [...new Set(ex.rows.map(row => setTypes.kind(ex, row)).filter(k => setTypes.values.includes(k)))]
    const previous = {}
    for (const kind of kinds) {
      previous[kind] = weightInput.reference(pastSessions, { id: replacement.id, equipment, weightMeaning, repsMeaning, kind })
    }
    const positions = {}
    ex.swappedFrom = ex.swappedFrom || ex.name
    ex.exerciseId = replacement.id
    ex.name = replacement.name
    ex.equipment = equipment
    ex.weightMeaning = weightMeaning
    ex.repsMeaning = repsMeaning
    ex.mediaId = replacement.mediaId || ''
    ex.cue = replacement.cue || ''
    ex.lastText = Object.entries(previous).filter(([, ref]) => ref).map(([kind, ref]) =>
      setTypes.label(kind) + '：' + ref.rows.map(row => (row.weight === null ? '' : row.weight + 'kg × ') + (row.reps === null ? '未记次数' : row.reps + '次') + (row.seconds === null ? '' : ' / ' + row.seconds + '秒')).join('，')
    ).join('；')
    ex.rows = ex.rows.map(row => {
      if (setTypes.done(row) || row.skipped) return row
      const kind = setTypes.kind(ex, row)
      const ref = previous[kind]
      const pos = positions[kind] || 0
      positions[kind] = pos + 1
      const candidate = ref && ref.entry.rows.filter(r => setTypes.kind(ref.entry, r) === kind)[pos]
      const last = candidate && setTypes.done(candidate) ? candidate : null
      return { id: row.id, kind, done: false, skipped: false, weight: last ? last.weight : null, reps: last ? last.reps : null, seconds: last ? last.seconds : null, rir: null }
    })
  })
}
function finish(sid) {
  return update(sid, current => {
    if (current.status !== 'active') throw Error('这次训练已经结束。')
    if (!current.exercises.some(ex => ex.rows.some(setTypes.done))) throw Error('至少记录一组后再结束；没有训练可选择放弃。')
    current.status = 'finished'; current.finishedAt = Date.now()
    current.restState = { schemaVersion: 1, active: null }
  })
}
function abandon(sid) { return update(sid, current => { if (current.status !== 'active') throw Error('训练已结束。'); current.status = 'abandoned'; current.finishedAt = Date.now(); current.restState = { schemaVersion: 1, active: null } }) }
function answerAt(current) {
  const answers = [...(current.feedbackHistory || []), ...(current.recoveryHistory || []), current.feedback, current.recovery].filter(Boolean)
  return Math.max(Date.now(), ...answers.map(answer => Number.isFinite(answer.at) ? answer.at + 1 : 0))
}
function feedback(sid, value, target = 'all', reason = '') {
  if (!['easy', 'right', 'hard', 'discomfort', 'skipped'].includes(value)) throw Error('反馈选项无效。')
  if (typeof reason !== 'string' || reason.trim().length > 160) throw Error('原因请控制在 160 字以内。')
  reason = reason.trim()
  if (value === 'skipped') { target = 'all'; reason = '' }
  return update(sid, current => {
    if (current.status !== 'finished') throw Error('请先结束本次训练。')
    if (target !== 'all' && !current.exercises.some(ex => ex.id === target)) throw Error('反馈动作不存在。')
    if (current.feedback && current.feedback.value === value && current.feedback.target === target && (current.feedback.reason || '') === reason) return false
    adjustments.invalidate(current, '难度反馈已修改')
    if (current.feedback) current.feedbackHistory = [...(current.feedbackHistory || []), copy(current.feedback)]
    current.feedback = { value, target, reason, at: answerAt(current) }
  })
}
function recovery(sid, value) {
  if (!['good', 'some', 'poor', 'discomfort', 'cleared', 'skipped'].includes(value)) throw Error('恢复选项无效。')
  return update(sid, current => {
    if (current.status !== 'finished') throw Error('训练尚未结束。')
    if (current.recovery && current.recovery.value === value) return false
    adjustments.invalidate(current, '恢复回答已修改')
    if (current.recovery) current.recoveryHistory = [...(current.recoveryHistory || []), current.recovery]
    current.recovery = { value, at: answerAt(current) }
  })
}
function proposal(past) {
  return adjustments.proposal(past)
}
function decision(sid, choice, spec) {
  if (!['apply', 'keep', 'undo'].includes(choice)) throw Error('选择无效。')
  if (choice !== 'undo' && (!spec || !spec.source || !Array.isArray(spec.exercises) || !spec.exercises.length)) throw Error('请重新选择有效课表。')
  return update(sid, current => {
    if (current.status !== 'finished') throw Error('请先结束来源训练。')
    if (adjustments.used(current)) throw Error('建议已经用于一场训练，不能改写已开始的安排；请手动编辑以后的课表。')
    if (choice === 'undo') {
      if (!current.adjustment) return false
      const old = current.adjustment
      adjustments.event(current, 'undo', { decisionId: old.id || 'legacy', targetSource: old.targetSource, basis: old.basis || null, changes: old.changes || [] })
      current.adjustment = null; return
    }
    const hint = proposal(current), changes = adjustmentPreview(spec, current), basedOn = adjustments.evidenceKey(current)
    if (choice === 'apply' && (!hint || hint.kind !== 'lighter' || !changes.length)) throw Error('当前没有可应用的较轻安排。')
    const old = current.adjustment
    if (old && old.id && old.ruleVersion === adjustments.RULE_VERSION && old.choice === choice && old.basedOn === basedOn && JSON.stringify(old.targetSource) === JSON.stringify(spec.source)) return false
    if (old) adjustments.invalidate(current, '用户重新选择安排')
    const next = { id: id('decision'), choice, at: Date.now(), targetSource: copy(spec.source), basedOn, basis: adjustments.basis(current), changes, targetTitle: spec.title, ruleVersion: adjustments.RULE_VERSION }
    adjustments.event(current, choice, { decisionId: next.id, targetSource: next.targetSource, basis: next.basis, changes, targetTitle: spec.title })
    current.adjustment = next
  })
}
function adjustmentPreview(spec, past) {
  return adjustments.preview(spec, past)
}
function adjustedSpec(spec, past) {
  return adjustments.adjustedSpec(spec, past)
}
function validateGroups(exercises, matchKinds) {
  const groups = {}
  exercises.forEach(ex => { if (ex.group) (groups[ex.group] || (groups[ex.group] = [])).push(ex) })
  Object.values(groups).forEach(items => {
    if (items.length !== 2 || items[0].sets !== items[1].sets) throw Error('每个超级组需要两个动作，且轮数相同。')
    if (matchKinds && JSON.stringify(setTypes.planned(items[0])) !== JSON.stringify(setTypes.planned(items[1]))) throw Error('超级组的两个动作每一轮需要使用相同的记录类型。')
    if (['betweenRestSeconds', 'roundRestSeconds'].some(field => items[0][field] !== items[1][field])) throw Error('超级组的两个动作需要相同的动作间与轮间休息设置。')
    const positions = items.map(ex => exercises.indexOf(ex))
    if (positions[1] !== positions[0] + 1) throw Error('超级组的两个动作需要相邻。')
  })
}
function saveRoutine(routine) {
  if (!routine.title || !Array.isArray(routine.exercises) || !routine.exercises.length || routine.exercises.length > 40) throw Error('请填写名称并加入 1–40 个动作。')
  routine.exercises.forEach(validateExercise); validateGroups(routine.exercises, true)
  const existing = read().routines.find(row => row.id === routine.id)
  return commit('routines', { ...(existing || {}), ...copy(routine), id: routine.id || id('routine'), revision: existing ? existing.revision : null, updatedAt: existing ? existing.updatedAt : 0 })
}
function deleteRoutine(routineId) {
  const state = read(), index = state.routines.findIndex(row => row.id === routineId)
  if (index < 0) throw Error('未找到这份课表，可能已被删除。')
  state.routines.splice(index, 1)
  write(state)
  return true
}
function duplicateRoutine(routineId) {
  const source = read().routines.find(row => row.id === routineId)
  if (!source) throw Error('未找到要复制的课表。')
  const { id: _oldId, revision: _rev, updatedAt: _upd, programmeId: _pid, programmeDay: _pday, schedule: _sched, pending: _pend, ...rest } = copy(source)
  const item = {
    ...rest,
    id: id('routine'),
    title: String((source.title || '未命名课表') + '（副本）').slice(0, 100),
    revision: null,
    updatedAt: 0
  }
  return commit('routines', item)
}
function addRoutines(routines) {
  const state = read(), result = []
  for (const routine of routines) {
    if (!routine.title || !routine.exercises || !routine.exercises.length || routine.exercises.length > 40) throw Error('模板课表内容无效。')
    routine.exercises.forEach(validateExercise); validateGroups(routine.exercises, true)
    const existing = routine.programmeId && state.routines.find(r => r.programmeId === routine.programmeId && r.programmeDay === routine.programmeDay)
    if (existing) { result.push(copy(existing)); continue }
    const item = stamp({ ...copy(routine), id: id('routine'), revision: null, updatedAt: 0 })
    state.routines.push(item); result.push(copy(item))
  }
  write(state); return result
}
function summary(item) {
  return setTypes.summary(item)
}
function nextRow(item) { return flow.nextRow(item) }
function afterRest(item, entryId, rowId) {
  const next = flow.restAfter(item, entryId, rowId); return next ? next.totalSeconds : 0
}
module.exports = { owner, key, read, write, adoptGuest, start, active, session, finished, editRow, setSkipped, readRest, setRest, importLegacyRest, copyPreviousRow, appendSet, swapExercise, finish, abandon, feedback, recovery, proposal, decision, adjustedSpec, adjustmentPreview, saveRoutine, deleteRoutine, duplicateRoutine, addRoutines, summary, nextRow, afterRest }
