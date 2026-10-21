// UI-only schematic mapping. Never infer hardware controls for unknown exercises.
var weightStep = {
  title: '选择轻重量', part: 'weight',
  detail: '若是插销配重型，先停下并让配重片完全落稳，再选轻重量并把原配插销插到底。其他负重方式请看机身说明，不熟悉时请工作人员帮忙。'
}
var maps = {
  eq_chest_press: {
    parts: [
      { id: 'seat', label: '座椅', x: 42, y: 68, stepIndex: 0 },
      { id: 'weight', label: '配重', x: 80, y: 57, stepIndex: 1 },
      { id: 'back', label: '靠垫', x: 28, y: 37, stepIndex: 2 },
      { id: 'handle', label: '握把', x: 58, y: 30, stepIndex: 3 }
    ], stepParts: ['seat', 'back', 'handle'], addWeight: 1
  },
  eq_butterfly: {
    parts: [
      { id: 'seat', label: '座椅', x: 48, y: 72, stepIndex: 0 },
      { id: 'weight', label: '配重', x: 84, y: 62, stepIndex: 1 },
      { id: 'arm', label: '摆臂', x: 20, y: 34, stepIndex: 2 }
    ], stepParts: ['seat', 'arm', 'arm'], addWeight: 1
  },
  eq_seated_cable_row: {
    parts: [
      { id: 'weight', label: '配重', x: 84, y: 38, stepIndex: 0 },
      { id: 'foot', label: '脚踏', x: 58, y: 65, stepIndex: 1 },
      { id: 'handle', label: '握把', x: 52, y: 40, stepIndex: 2 }
    ], stepParts: ['weight', 'foot', 'handle']
  },
  eq_lat_pulldown: {
    parts: [
      { id: 'pad', label: '压腿垫', x: 40, y: 61, stepIndex: 0 },
      { id: 'handle', label: '握把', x: 44, y: 17, stepIndex: 1 }
    ], stepParts: ['pad', 'handle', 'handle']
  },
  eq_leg_press: {
    parts: [
      { id: 'safety', label: '安全挡', x: 51, y: 61, stepIndex: 0 },
      { id: 'plate', label: '踏板', x: 72, y: 25, stepIndex: 1 },
      { id: 'back', label: '靠垫', x: 21, y: 72, stepIndex: 2 }
    ], stepParts: ['safety', 'plate', 'back']
  },
  eq_seated_leg_curl: {
    parts: [
      { id: 'axis', label: '膝转轴', x: 53, y: 50, stepIndex: 0 },
      { id: 'pad', label: '腿垫', x: 74, y: 67, stepIndex: 1 },
      { id: 'weight', label: '配重', x: 86, y: 36, stepIndex: 2 }
    ], stepParts: ['axis', 'pad', 'pad'], addWeight: 2
  }
}
function getGuide(equipment) {
  if (!equipment) return { steps: [], diagram: null }
  var map = maps[equipment.id]
  var steps = equipment.setupSteps.map(function (step, i) {
    return { title: step.title, detail: step.detail, part: map ? map.stepParts[i] : '' }
  })
  if (map && map.addWeight !== undefined) steps.splice(map.addWeight, 0, Object.assign({}, weightStep))
  return {
    steps: steps,
    diagram: map ? {
      image: '/images/equipment/diagrams/' + equipment.id + '.svg',
      parts: map.parts,
      note: '简化部位示意，非精确机型；卡扣、插销及安全装置请以现场器械说明为准。'
    } : null
  }
}
function instructionSteps(instructions) {
  return (instructions || []).map(function (detail, i) { return { title: '步骤 ' + (i + 1), detail: detail, part: '' } })
}
module.exports = { getGuide: getGuide, instructionSteps: instructionSteps }
