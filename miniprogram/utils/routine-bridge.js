const journal = require('./training-store')
const plans = require('./training-plan')
const sync = require('./training-sync')
const taxonomy = require('../skills/lzheng-fitness/rules/exercise-taxonomy')
const planMedia = require('../skills/lzheng-fitness/rules/plan-media')

function atlasToTaxonomyId(atlasId) {
  if (!atlasId || typeof atlasId !== 'string') return ''
  if (taxonomy.getExerciseById(atlasId)) return atlasId
  const map = planMedia.ATLAS_IDS || {}
  const keys = Object.keys(map).filter(k => map[k] === atlasId)
  if (!keys.length) return ''
  return keys.find(k => !/^warmup_/.test(k)) || keys[0]
}

function mapAtlasEquipment(equipmentType) {
  const raw = String(equipmentType || '').toLowerCase()
  if (!raw) return 'machine'
  if (/barbell|olympic|ez barbell/.test(raw)) return 'barbell'
  if (/dumbbell/.test(raw)) return 'dumbbell'
  if (/cable|pulley/.test(raw)) return 'cable'
  if (/body\s*weight|bodyweight/.test(raw)) return 'bodyweight'
  if (/assist/.test(raw)) return 'assisted_machine'
  if (/band/.test(raw)) return 'resistance_band'
  if (/ball/.test(raw)) return 'stability_ball'
  if (/plate/.test(raw)) return 'plate_loaded_machine'
  return 'machine'
}

function buildRoutineExercise(info) {
  const taxId = atlasToTaxonomyId(info && info.atlasId)
  const ex = taxId ? taxonomy.getExerciseById(taxId) : null
  if (ex) {
    const p = ex.prescription || {}
    return {
      id: ex.id,
      name: ex.name,
      equipment: ex.equipment,
      weightMeaning: plans.meaning(ex),
      sets: Math.min(20, p.sets || 3),
      targetReps: String(p.reps || (p.durationSeconds ? p.durationSeconds + ' 秒' : '8-12')),
      restSeconds: 90,
      kind: 'work',
      group: ''
    }
  }
  const id = String((info && info.atlasId) || '').trim()
  if (!id) throw Error('未找到动作标识。')
  const equipment = mapAtlasEquipment(info && info.equipmentType)
  return {
    id,
    name: String((info && info.name) || id).slice(0, 60),
    equipment,
    weightMeaning: plans.meaning({ equipment }),
    sets: 3,
    targetReps: '8-12',
    restSeconds: 90,
    kind: 'work',
    group: '',
    mediaId: id
  }
}

function routineQueryUrl(info) {
  const taxId = atlasToTaxonomyId(info && info.atlasId)
  if (taxId) return '/pkg-training/pages/routine/routine?add=' + encodeURIComponent(taxId)
  return '/pkg-training/pages/routine/routine?add=' + encodeURIComponent(info.atlasId) +
    '&addName=' + encodeURIComponent(info.name || info.atlasId) +
    '&addEquip=' + encodeURIComponent(mapAtlasEquipment(info.equipmentType)) +
    '&addMedia=' + encodeURIComponent(info.atlasId)
}

function appendToRoutine(routineId, info) {
  const routines = journal.read().routines
  const target = routines.find(r => r.id === routineId)
  if (!target) throw Error('未找到目标课表。')
  const nextEx = buildRoutineExercise(info)
  if (target.exercises.length >= 40) throw Error('「' + target.title + '」已有 40 个动作，无法继续添加。')
  if (target.exercises.some(e => e.id === nextEx.id)) return { duplicate: true, routine: target }
  const saved = journal.saveRoutine({
    ...target,
    exercises: [...target.exercises, nextEx]
  })
  sync.syncNow()
  return { duplicate: false, routine: saved }
}

function addExerciseFlow(wxApi, info) {
  if (!wxApi) return
  const routines = journal.read().routines
  if (!routines.length) {
    if (wxApi.navigateTo) wxApi.navigateTo({ url: routineQueryUrl(info) })
    return
  }
  const candidates = routines.slice(0, 5)
  const itemList = ['新建课表并加入', ...candidates.map(r => '加入「' + r.title + '」')]
  if (typeof wxApi.showActionSheet !== 'function') {
    if (wxApi.navigateTo) wxApi.navigateTo({ url: routineQueryUrl(info) })
    return
  }
  wxApi.showActionSheet({
    itemList,
    success: res => {
      if (res.tapIndex === 0) {
        if (wxApi.navigateTo) wxApi.navigateTo({ url: routineQueryUrl(info) })
        return
      }
      const target = candidates[res.tapIndex - 1]
      if (!target) return
      try {
        const result = appendToRoutine(target.id, info)
        if (wxApi.showToast) {
          wxApi.showToast({
            title: result.duplicate ? '该动作已在「' + target.title + '」中' : '已加入「' + target.title + '」',
            icon: 'none'
          })
        }
      } catch (err) {
        if (wxApi.showToast) wxApi.showToast({ title: err.message || '添加失败', icon: 'none' })
      }
    }
  })
}

module.exports = {
  atlasToTaxonomyId,
  mapAtlasEquipment,
  buildRoutineExercise,
  appendToRoutine,
  addExerciseFlow
}
