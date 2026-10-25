const journal = require('../../utils/training-store')
const taxonomy = require('../../skills/lzheng-fitness/rules/exercise-taxonomy')
const plans = require('../../utils/training-plan')
const templates = require('../../utils/routine-templates')
const units = require('../../utils/training-units')
Page({
  data: { title: '', exercises: [], choices: [], errorText: '', meaningOptions: ['器械显示重量／杠铃总重', '每只哑铃重量', '额外负重（徒手为 0）', '助力重量（越大越省力）'], kindOptions: ['正式组', '热身组', '整理活动'] },
  onLoad(options) {
    require('../../utils/experience-mode').applyPage(this)
    this._owner = journal.owner(); this._id = options.id || ''
    const choices = taxonomy.EXERCISES.map(ex => ({ id: ex.id, name: ex.name }))
    const existing = this._id && journal.read().routines.find(row => row.id === this._id)
    if (this._id && !existing) { this.setData({ errorText: '课表不存在，请返回重新打开。' }); return }
    this.setData({ choices, repsOptions: units.repsOptions, templates: options.templates ? templates.list() : [], title: existing ? existing.title : '', exercises: existing ? existing.exercises.map(units.editorExercise) : [] })
  },
  onShow() { require('../../utils/experience-mode').applyPage(this) },
  guard() { if (journal.owner() !== this._owner) throw Error('账号已切换，请返回重新打开。') },
  onTemplate(event) {
    try {
      this.guard()
      // The chooser is only present on a fresh, empty editor; never replace an unsaved draft.
      if (this._id || this.data.title || this.data.exercises.length) throw Error('请先保存当前课表，再新建模板。')
      const draft = templates.create(event.currentTarget.dataset.id)
      this.setData({ ...draft, exercises: draft.exercises.map(units.editorExercise), templates: [], fromTemplate: true, errorText: '' })
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onTitle(event) { this.setData({ title: event.detail.value }) },
  onAdd(event) {
    try {
      this.guard()
      if (this.data.exercises.length >= 40) throw Error('一张课表最多 40 个动作。')
      const choice = this.data.choices[Number(event.detail.value)], ex = taxonomy.getExerciseById(choice.id)
      if (this.data.exercises.some(row => row.id === ex.id)) throw Error('这个动作已在课表中。')
      const p = ex.prescription || {}, meaning = plans.meaning(ex)
      const exercise = { id: ex.id, name: ex.name, equipment: ex.equipment, weightMeaning: meaning, sets: Math.min(20, p.sets || 3),
        targetReps: String(p.reps || ''), restSeconds: 90, kind: 'work', group: '',
        meaningIndex: Math.max(0, ['external', 'per_dumbbell', 'bodyweight_added', 'assistance'].indexOf(meaning)), kindIndex: 0 }
      this.setData({ exercises: [...this.data.exercises, units.editorExercise(exercise)], errorText: '' })
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onField(event) {
    const { index, field } = event.currentTarget.dataset
    if (!['sets', 'targetReps', 'restSeconds'].includes(field)) return
    this.setData({ ['exercises[' + index + '].' + field]: field === 'targetReps' ? event.detail.value : Number(event.detail.value), errorText: '' })
  },
  onMeaning(event) {
    const index = event.currentTarget.dataset.index, value = Number(event.detail.value)
    this.setData({ ['exercises[' + index + '].weightMeaning']: ['external', 'per_dumbbell', 'bodyweight_added', 'assistance'][value], ['exercises[' + index + '].meaningIndex']: value })
  },
  onKind(event) {
    const index = event.currentTarget.dataset.index, value = Number(event.detail.value)
    this.setData({ ['exercises[' + index + '].kind']: ['work', 'warmup', 'cooldown'][value], ['exercises[' + index + '].kindIndex']: value })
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
    this.setData({ exercises: list, errorText: '' })
  },
  onRemove(event) {
    const index = Number(event.currentTarget.dataset.index), list = this.data.exercises.slice(), group = list[index].group
    list.splice(index, 1)
    if (group) list.forEach(ex => { if (ex.group === group) ex.group = '' })
    this.setData({ exercises: list })
  },
  onGroup(event) {
    const index = Number(event.currentTarget.dataset.index), list = this.data.exercises.map(ex => ({ ...ex })), ex = list[index], next = list[index + 1]
    if (ex.group) { const group = ex.group; list.forEach(row => { if (row.group === group) row.group = '' }) }
    else if (!next || next.group || ex.sets !== next.sets) { this.setData({ errorText: '请让相邻两个动作的组数相同，再组成超级组。' }); return }
    else { const group = 'pair_' + Date.now(); ex.group = group; next.group = group }
    this.setData({ exercises: list, errorText: '' })
  },
  onSave() {
    try {
      this.guard()
      journal.saveRoutine({ id: this._id || undefined, title: this.data.title.trim(), exercises: this.data.exercises })
      require('../../utils/training-sync').syncNow()
      wx.showToast({ title: '课表已保存在本机', icon: 'none' }); wx.navigateBack()
    } catch (error) { this.setData({ errorText: error.message }) }
  }
})
