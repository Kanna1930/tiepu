const journal = require('../../../utils/training-store')
const taxonomy = require('../../../skills/lzheng-fitness/rules/exercise-taxonomy')
const plans = require('../../../utils/training-plan')
const templates = require('../../../utils/routine-templates')
const units = require('../../../utils/training-units')
const setTypes = require('../../../utils/training-sets')
const flow = require('../../../utils/training-flow')

const EQUIPMENT_LABELS = {
  machine: '固定器械',
  pin_loaded_machine: '插销器械',
  plate_loaded_machine: '挂片器械',
  assisted_machine: '助力器械',
  barbell: '杠铃',
  dumbbell: '哑铃',
  cable: '绳索',
  bodyweight: '徒手',
  resistance_band: '弹力带',
  stability_ball: '瑞士球'
}
const MUSCLE_LABELS = {
  chest: '胸部', triceps: '肱三头肌', biceps: '肱二头肌', front_deltoid: '肩前侧', front_shoulder: '肩前侧',
  rear_deltoid: '肩后侧', side_deltoid: '肩中侧', shoulders: '肩部', upper_back: '上背', lats: '背阔肌',
  quadriceps: '股四头肌', glutes: '臀部', hamstrings: '腿后侧', calves: '小腿',
  ankle_stabilizers: '踝稳定', hip_flexors: '髋屈肌', lower_back: '下背', core: '核心', external_rotators: '肩外旋'
}

function buildAllChoices() {
  return taxonomy.EXERCISES.map(ex => {
    const equipmentLabel = EQUIPMENT_LABELS[ex.equipment] || ex.equipment || ''
    const musclesLabel = (ex.targetMuscles || []).map(m => MUSCLE_LABELS[m] || m).join(' / ')
    const searchText = [ex.name, ex.id, equipmentLabel, musclesLabel].join(' ').toLowerCase()
    return { id: ex.id, name: ex.name, equipmentLabel, musclesLabel, searchText }
  })
}

function collectRecentIds() {
  const validSet = new Set(taxonomy.EXERCISES.map(ex => ex.id))
  const seen = []
  const seenSet = new Set()
  for (const s of journal.finished()) {
    for (const ex of (s.exercises || [])) {
      const id = ex.exerciseId
      if (id && validSet.has(id) && !seenSet.has(id)) {
        seenSet.add(id)
        seen.push(id)
        if (seen.length >= 15) return seen
      }
    }
  }
  return seen
}

function filterPickerItems(choices, recentIds, exercises, pickerTab, pickerQuery) {
  const addedSet = new Set((exercises || []).map(e => e.id))
  const q = String(pickerQuery || '').trim().toLowerCase()
  let pool
  if (q) {
    pool = choices.filter(item => item.searchText.includes(q))
  } else if (pickerTab === 'recent' && recentIds.length) {
    const byId = new Map(choices.map(c => [c.id, c]))
    pool = recentIds.map(id => byId.get(id)).filter(Boolean)
  } else {
    pool = choices
  }
  return pool.map(item => ({ ...item, added: addedSet.has(item.id) }))
}

function editor(ex) {
  const kinds = Number.isInteger(ex.sets) && ex.sets > 0 && ex.sets <= 20 ? setTypes.planned(ex) : []
  return { ...units.editorExercise(ex), kindIndex: setTypes.values.indexOf(ex.kind), mixedKinds: new Set(kinds).size > 1, setRows: kinds.map((kind, index) => ({ index, label: setTypes.label(kind), kindIndex: Math.max(0, setTypes.values.indexOf(kind)) })) }
}
function editList(exercises) { return exercises.map((ex, index) => {
  const first = ex.group && exercises.findIndex(part => part.group === ex.group) === index, rest = ex.group ? flow.groupRest(exercises, ex.group) : null
  return { ...editor(ex), groupLead: !!first, groupBetween: rest ? rest.between : 0, groupRound: rest ? rest.round : 0 }
}) }
Page({
  data: { title: '', exercises: [], choices: [], pickerOpen: false, pickerTab: 'all', pickerQuery: '', pickerItems: [], recentIds: [], prefillNote: '', errorText: '', meaningOptions: ['器械显示重量／杠铃总重', '每只哑铃重量', '额外负重（徒手为 0）', '助力重量（越大越省力）'], kindOptions: ['正式组', '热身组', '整理活动'] },
  onLoad(options = {}) {
    require('../../../utils/experience-mode').applyPage(this)
    this._owner = journal.owner(); this._id = options.id || ''
    const choices = buildAllChoices()
    const recentIds = collectRecentIds()
    const pickerTab = recentIds.length ? 'recent' : 'all'
    const existing = this._id && journal.read().routines.find(row => row.id === this._id)
    if (this._id && !existing) { this.setData({ errorText: '课表不存在，请返回重新打开。' }); return }
    const exercises = existing ? editList(existing.exercises) : []
    this.setData({
      isEditing: !!existing,
      choices,
      recentIds,
      pickerTab,
      pickerOpen: false,
      pickerQuery: '',
      pickerItems: filterPickerItems(choices, recentIds, exercises, pickerTab, ''),
      prefillNote: '',
      repsOptions: units.repsOptions,
      templates: options.templates ? templates.list() : [],
      title: existing ? existing.title : '',
      exercises
    })
    if (options.add) {
      const addId = decodeURIComponent(options.add)
      const fallback = options.addName ? {
        id: addId,
        name: decodeURIComponent(options.addName),
        equipment: options.addEquip ? decodeURIComponent(options.addEquip) : 'machine',
        mediaId: options.addMedia ? decodeURIComponent(options.addMedia) : addId
      } : null
      this.addExerciseById(addId, fallback, true)
    }
  },
  onShow() { require('../../../utils/experience-mode').applyPage(this) },
  refreshPickerItems(nextExercises, nextTab, nextQuery) {
    const exercises = nextExercises !== undefined ? nextExercises : this.data.exercises
    const pickerTab = nextTab !== undefined ? nextTab : this.data.pickerTab
    const pickerQuery = nextQuery !== undefined ? nextQuery : this.data.pickerQuery
    this.setData({
      pickerTab,
      pickerQuery,
      pickerItems: filterPickerItems(this.data.choices, this.data.recentIds, exercises, pickerTab, pickerQuery)
    })
  },
  onTogglePicker() {
    this.setData({ pickerOpen: !this.data.pickerOpen })
    this.refreshPickerItems()
  },
  onPickerTab(event) {
    const tab = event.currentTarget.dataset.tab
    if (tab === 'recent' || tab === 'all') this.refreshPickerItems(undefined, tab, undefined)
  },
  onPickerSearch(event) {
    this.refreshPickerItems(undefined, undefined, event.detail.value || '')
  },
  onPickerClear() {
    this.refreshPickerItems(undefined, undefined, '')
  },
  onPickExercise(event) {
    const id = event.currentTarget.dataset.id
    if (id) this.addExerciseById(id)
  },
  addExerciseById(exId, fallbackMeta, isPrefill = false) {
    try {
      this.guard()
      if (this.data.exercises.length >= 40) throw Error('一张课表最多 40 个动作。')
      const ex = taxonomy.getExerciseById(exId)
      if (!ex && !fallbackMeta) throw Error('未找到指定的动作。')
      const targetId = ex ? ex.id : fallbackMeta.id
      if (this.data.exercises.some(row => row.id === targetId)) throw Error('这个动作已在课表中。')
      const exercise = ex ? (() => {
        const p = ex.prescription || {}, meaning = plans.meaning(ex)
        return {
          id: ex.id, name: ex.name, equipment: ex.equipment, weightMeaning: meaning,
          sets: Math.min(20, p.sets || 3), targetReps: String(p.reps || (p.durationSeconds ? p.durationSeconds + ' 秒' : '')),
          restSeconds: 90, kind: 'work', group: '',
          meaningIndex: Math.max(0, ['external', 'per_dumbbell', 'bodyweight_added', 'assistance'].indexOf(meaning)), kindIndex: 0
        }
      })() : (() => {
        const eq = fallbackMeta.equipment || 'machine'
        const meaning = plans.meaning({ equipment: eq })
        return {
          id: fallbackMeta.id, name: fallbackMeta.name, equipment: eq, weightMeaning: meaning,
          sets: 3, targetReps: '8-12', restSeconds: 90, kind: 'work', group: '', mediaId: fallbackMeta.mediaId || '',
          meaningIndex: Math.max(0, ['external', 'per_dumbbell', 'bodyweight_added', 'assistance'].indexOf(meaning)), kindIndex: 0
        }
      })()
      const nextExercises = editList([...this.data.exercises, exercise])
      this.setData({
        exercises: nextExercises,
        errorText: '',
        ...(isPrefill ? { prefillNote: '已预选「' + exercise.name + '」，填写课表名称并保存即可。', templates: [] } : {})
      })
      this.refreshPickerItems(nextExercises)
      if (!isPrefill && typeof wx !== 'undefined' && wx.showToast) {
        wx.showToast({ title: '已添加 ' + exercise.name, icon: 'none' })
      }
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onAdvanced(event) { const index = Number(event.currentTarget.dataset.index); if (this.data.exercises[index]) this.setData({ ['exercises[' + index + '].advancedOpen']: !this.data.exercises[index].advancedOpen }) },
  guard() { if (journal.owner() !== this._owner) throw Error('账号已切换，请返回重新打开。') },
  onTemplate(event) {
    try {
      this.guard()
      // The chooser is only present on a fresh, empty editor; never replace an unsaved draft.
      if (this._id || this.data.title || this.data.exercises.length) throw Error('请先保存当前课表，再新建模板。')
      const draft = templates.create(event.currentTarget.dataset.id)
      const nextExercises = editList(draft.exercises)
      this.setData({ ...draft, exercises: nextExercises, templates: [], fromTemplate: true, errorText: '' })
      this.refreshPickerItems(nextExercises)
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onTitle(event) { this.setData({ title: event.detail.value }) },
  onAdd(event) {
    const choice = this.data.choices[Number(event.detail.value)]
    if (choice) this.addExerciseById(choice.id)
  },
  onField(event) {
    const { index, field } = event.currentTarget.dataset
    if (!['sets', 'targetReps', 'restSeconds'].includes(field)) return
    const exercises = this.data.exercises.map(ex => ({ ...ex })), ex = exercises[index]
    if (!ex) return
    ex[field] = field === 'targetReps' ? event.detail.value : Number(event.detail.value)
    if (field === 'sets' && ex.setKinds !== undefined && Number.isInteger(ex.sets) && ex.sets >= 1 && ex.sets <= 20) ex.setKinds = Array.from({ length: ex.sets }, (_, position) => ex.setKinds[position] || ex.kind)
    this.setData({ exercises: editList(exercises), errorText: '' })
  },
  onGroupRest(event) {
    try {
      this.guard(); const { index, field } = event.currentTarget.dataset
      if (!['betweenRestSeconds', 'roundRestSeconds'].includes(field)) return
      const list = this.data.exercises.map(ex => ({ ...ex })), ex = list[Number(index)]
      if (!ex || !ex.group) throw Error('请先选择有效超级组。')
      const value = String(event.detail.value).trim() === '' ? '' : Number(event.detail.value)
      for (const part of list.filter(part => part.group === ex.group)) part[field] = value
      this.setData({ exercises: editList(list), errorText: '' })
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onMeaning(event) {
    const index = event.currentTarget.dataset.index, value = Number(event.detail.value)
    this.setData({ ['exercises[' + index + '].weightMeaning']: ['external', 'per_dumbbell', 'bodyweight_added', 'assistance'][value], ['exercises[' + index + '].meaningIndex']: value })
  },
  onKind(event) {
    try {
      this.guard()
      const index = Number(event.currentTarget.dataset.index), value = Number(event.detail.value), exercises = this.data.exercises.map(ex => ({ ...ex })), ex = exercises[index]
      if (!ex || !setTypes.values[value]) throw Error('请选择有效组类型。')
      for (const item of exercises.filter(item => item === ex || ex.group && item.group === ex.group)) {
        item.kind = setTypes.values[value]; delete item.setKinds
      }
      this.setData({ exercises: editList(exercises), errorText: '' })
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onSetTypes(event) {
    const index = Number(event.currentTarget.dataset.index)
    if (this.data.exercises[index]) this.setData({ ['exercises[' + index + '].showSetTypes']: !this.data.exercises[index].showSetTypes })
  },
  onSetKind(event) {
    try {
      this.guard()
      const { index, position } = event.currentTarget.dataset, value = Number(event.detail.value), exercises = this.data.exercises.map(ex => ({ ...ex })), ex = exercises[Number(index)]
      if (!ex || !Number.isInteger(Number(position)) || !ex.setRows[Number(position)] || !setTypes.values[value]) throw Error('请选择有效的组和类型。')
      for (const item of exercises.filter(item => item === ex || ex.group && item.group === ex.group)) {
        if (item.sets !== ex.sets) throw Error('请先让超级组的两个动作轮数相同。')
        item.setKinds = setTypes.planned(item); item.setKinds[Number(position)] = setTypes.values[value]
      }
      this.setData({ exercises: editList(exercises), errorText: '' })
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onRepsMeaning(event) {
    try {
      this.guard()
      const index = Number(event.currentTarget.dataset.index), value = Number(event.detail.value)
      if (!this.data.exercises[index] || !Number.isInteger(value) || !units.repsValues[value]) throw Error('请选择有效的次数口径。')
      this.setData({ ['exercises[' + index + '].repsMeaning']: units.repsValues[value], ['exercises[' + index + '].repsIndex']: value, errorText: '' })
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onMove(event) {
    const index = Number(event.currentTarget.dataset.index), direction = Number(event.currentTarget.dataset.direction), list = this.data.exercises.slice(), other = index + direction
    if (other < 0 || other >= list.length) return
    if (list[index].group || list[other].group) { this.setData({ errorText: '请先解除超级组再移动动作。' }); return }
    ;[list[index], list[other]] = [list[other], list[index]]
    this.setData({ exercises: editList(list), errorText: '' })
  },
  onRemove(event) {
    const index = Number(event.currentTarget.dataset.index), list = this.data.exercises.slice(), group = list[index].group
    list.splice(index, 1)
    if (group) list.forEach(ex => { if (ex.group === group) { ex.group = ''; delete ex.betweenRestSeconds; delete ex.roundRestSeconds } })
    const nextExercises = editList(list)
    this.setData({ exercises: nextExercises })
    this.refreshPickerItems(nextExercises)
  },
  onGroup(event) {
    const index = Number(event.currentTarget.dataset.index), list = this.data.exercises.map(ex => ({ ...ex })), ex = list[index], next = list[index + 1]
    if (ex.group) { const group = ex.group; list.forEach(row => { if (row.group === group) { row.group = ''; delete row.betweenRestSeconds; delete row.roundRestSeconds } }) }
    else if (!next || next.group || ex.sets !== next.sets) { this.setData({ errorText: '请让相邻两个动作的组数相同，再组成超级组。' }); return }
    else { const group = 'pair_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); ex.group = group; next.group = group }
    this.setData({ exercises: editList(list), errorText: '' })
  },
  onSave() {
    try {
      this.guard()
      journal.saveRoutine({ id: this._id || undefined, title: this.data.title.trim(), exercises: this.data.exercises.map(({ advancedOpen, setRows, showSetTypes, mixedKinds, groupLead, groupBetween, groupRound, meaningIndex, kindIndex, repsIndex, ...ex }) => ex) })
      require('../../../utils/training-sync').syncNow()
      wx.showToast({ title: '课表已保存在本机', icon: 'none' }); wx.navigateBack()
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onDuplicate() {
    if (!this._id) return
    try {
      this.guard()
      const copyRoutine = journal.duplicateRoutine(this._id)
      require('../../../utils/training-sync').syncNow()
      this._id = copyRoutine.id
      const nextExercises = editList(copyRoutine.exercises)
      this.setData({ isEditing: true, title: copyRoutine.title, exercises: nextExercises, errorText: '' })
      this.refreshPickerItems(nextExercises)
      wx.showToast({ title: '已复制课表，可直接修改', icon: 'none' })
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onDelete() {
    if (!this._id) return
    wx.showModal({
      title: '删除整份课表？',
      content: '删除后不影响已完成的历史训练记录；确定删除这份课表吗？',
      confirmText: '删除',
      cancelText: '先保留',
      success: res => {
        if (!res.confirm) return
        try {
          this.guard()
          journal.deleteRoutine(this._id)
          require('../../../utils/training-sync').syncNow()
          wx.showToast({ title: '课表已删除', icon: 'none' }); wx.navigateBack()
        } catch (error) { this.setData({ errorText: error.message }) }
      }
    })
  }
})
