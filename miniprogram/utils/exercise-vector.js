// Original, code-native motion sketches. Exact IDs only: never match by muscle/name substring.
// These are preview illustrations, not anatomical models or coach-reviewed prescriptions.
var definitions = {
  eq_chest_press: { title: '坐姿推胸机', view: '侧视', cue: '握把向前推，躯干保持稳定', phase: ['屈肘起始', '向前推至肘微屈'], sourceIds: ['eq_chest_press', 'chest_press_machine'], kind: 'press' },
  eq_butterfly: { title: '蝴蝶机夹胸', view: '俯视', cue: '双臂沿弧线向胸前合拢，不是向前推举', phase: ['双臂打开', '向胸前合拢'], sourceIds: ['eq_butterfly', 'fx_Butterfly'], kind: 'fly' },
  eq_seated_cable_row: { title: '坐姿绳索划船', view: '侧视', cue: '握把拉向腹部，不靠后仰甩动', phase: ['手臂前伸', '拉向腹部'], sourceIds: ['eq_seated_cable_row', 'fx_Seated_Cable_Rows'], kind: 'row' },
  eq_lat_pulldown: { title: '窄握高位下拉', view: '正视', cue: '握把拉向上胸，回程保持控制', phase: ['手臂上伸', '拉向上胸'], sourceIds: ['eq_lat_pulldown', 'fx_Close-Grip_Front_Lat_Pulldown', 'lat_pulldown_machine'], kind: 'pulldown' },
  eq_leg_press: { title: '斜板腿举', view: '侧视', cue: '沿导轨推起踏板，末端膝盖微屈', phase: ['屈膝起始', '沿导轨推起'], sourceIds: ['eq_leg_press', 'fx_Leg_Press', 'leg_press_machine'], kind: 'legpress' },
  eq_seated_leg_curl: { title: '坐姿腿弯举', view: '侧视', cue: '大腿固定，屈膝带动滚垫向下后方', phase: ['小腿前伸', '屈膝向下后方'], sourceIds: ['eq_seated_leg_curl', 'fx_Seated_Leg_Curl', 'leg_curl_machine'], kind: 'legcurl' }
}
var aliases = {}
Object.keys(definitions).forEach(function (id) { definitions[id].sourceIds.forEach(function (alias) { aliases[alias] = id }) })
function get(id) {
  var key = Object.prototype.hasOwnProperty.call(aliases, id) && aliases[id]
  if (!key) return null
  var value = definitions[key]
  return { id: key, title: value.title, view: value.view, cue: value.cue, phase: value.phase.slice(), kind: value.kind,
    poster: '/images/exercise-vector/' + key + '.svg', endPoster: '/images/exercise-vector/' + key + '-end.svg',
    status: 'preview', note: '简笔轨迹预览，非精确机型或解剖图；尚未经过专业教练审核。' }
}
function clamp(value) { return Math.min(1, Math.max(0, Number(value) || 0)) }
function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
function radial(origin, length, degrees) {
  var r = degrees * Math.PI / 180
  return [origin[0] + length * Math.cos(r), origin[1] + length * Math.sin(r)]
}
// Two-bone inverse kinematics keeps limb length constant throughout the motion.
function joint(a, b, first, second, side) {
  var dx = b[0] - a[0], dy = b[1] - a[1], distance = Math.sqrt(dx * dx + dy * dy)
  if (distance < 0.001 || distance > first + second + 0.001 || distance < Math.abs(first - second) - 0.001) throw Error('Unreachable pose')
  var along = (first * first - second * second + distance * distance) / (2 * distance)
  var height = Math.sqrt(Math.max(0, first * first - along * along))
  return [a[0] + dx * along / distance - side * dy * height / distance, a[1] + dy * along / distance + side * dx * height / distance]
}
var colors = { ink: '#202B33', skin: '#F1F3F5', accent: '#FF5E1E', machine: '#A8B1BA', cable: '#7A8194' }
function frame(id, amount) {
  var meta = get(id)
  if (!meta) return null
  var t = clamp(amount), shapes = []
  function line(points, width, stroke) { shapes.push({ type: 'line', points: points, width: width || 4, stroke: stroke || colors.machine }) }
  function circle(center, radius, fill, stroke) { shapes.push({ type: 'circle', center: center, radius: radius, fill: fill || colors.skin, stroke: stroke || colors.ink, width: 3 }) }
  function poly(points, fill) { shapes.push({ type: 'polygon', points: points, fill: fill, stroke: colors.ink, width: 3 }) }
  function limb(points, highlight) {
    line(points, 13, colors.ink); line(points, 8, highlight ? colors.accent : colors.skin)
    points.slice(1, -1).forEach(function (p) { circle(p, 4, colors.skin) })
  }
  function handle(p) { line([[p[0], p[1] - 7], [p[0], p[1] + 7]], 5, colors.ink) }
  function sideBody(head, shoulder, hip, chest) {
    line([hip, shoulder], 32, colors.ink); line([hip, shoulder], 26, colors.skin)
    if (chest) line([lerp(shoulder, hip, 0.08), lerp(shoulder, hip, 0.36)], 19, colors.accent)
    circle(head, 13); line([hip, radial(hip, 22, 0)], 16, colors.ink)
  }
  function chair(x, y) { line([[x - 18, y - 78], [x - 18, y + 8], [x + 58, y + 8]], 8); line([[x - 4, y + 8], [x - 4, 252]], 6) }
  line([[34, 254], [326, 254]], 2, '#DCE1E6')
  if (meta.kind === 'press' || meta.kind === 'row') {
    var hip = [133, 194], shoulder = [137, 126], head = [137, 99]
    if (meta.kind === 'press') {
      chair(133, 194); line([[302, 90], [302, 240]], 6)
      line([[302, 105], [276, 105]], 5)
      var hand = lerp([168, 130], [241, 131], t)
      var elbow = joint(shoulder, hand, 55, 51, 1)
      line([[276, 105], hand], 3)
      sideBody(head, shoulder, hip, true)
      limb([hip, [193, 202], [204, 247]], false); line([[197, 249], [221, 249]], 8, colors.ink)
      limb([shoulder, elbow, hand], false); handle(hand)
    } else {
      line([[95, 205], [161, 205]], 8); line([[261, 50], [290, 50], [290, 252]], 5)
      line([[238, 234], [250, 210]], 9); circle([278, 160], 8, '#E6E9EC', colors.machine)
      var rowHand = lerp([239, 151], [166, 173], t), rowElbow = joint(shoulder, rowHand, 55, 51, 1)
      line([rowHand, [278, 160]], 2, colors.cable)
      sideBody(head, shoulder, hip, false)
      limb([hip, [192, 202], [239, 230]], false); line([[233, 231], [244, 222]], 9, colors.ink)
      limb([shoulder, rowElbow, rowHand], true); handle(rowHand)
    }
  } else if (meta.kind === 'fly') {
    // Top view preserves horizontal adduction; front-view pushing is not substituted.
    line([[152, 194], [208, 194]], 12); line([[180, 192], [180, 248]], 6)
    poly([[153, 147], [207, 147], [204, 180], [156, 180]], colors.skin)
    line([[158, 151], [202, 151]], 12, colors.accent); circle([180, 170], 15)
    for (var sign = -1; sign <= 1; sign += 2) {
      var shoulderFly = [180 + sign * 24, 143]
      var angle = sign < 0 ? 192 + 81 * t : -12 - 81 * t
      var elbowFly = radial(shoulderFly, 53, angle)
      var handFly = radial(elbowFly, 43, angle + (sign < 0 ? 24 : -24))
      circle([180 + sign * 40, 198], 7, '#E6E9EC', colors.machine)
      line([[180 + sign * 40, 198], handFly], 3)
      limb([shoulderFly, elbowFly, handFly], false); circle(handFly, 5, colors.ink)
    }
  } else if (meta.kind === 'pulldown') {
    line([[80, 236], [80, 42], [280, 42], [280, 236]], 5)
    chair(158, 188)
    var y = 41 + 99 * t
    line([[180, 42], [180, y]], 2, colors.cable)
    line([[163, y], [197, y]], 5, colors.ink)
    poly([[157, 115], [203, 115], [196, 191], [164, 191]], colors.skin)
    line([[164, 140], [196, 140]], 10, colors.accent); circle([180, 91], 14)
    for (var s = -1; s <= 1; s += 2) {
      var origin = [180 + s * 24, 121], grip = [180 + s * 11, y]
      limb([origin, joint(origin, grip, 43, 39, -s), grip], false)
      limb([[180 + s * 14, 190], [180 + s * 26, 211], [180 + s * 27, 248]], false)
    }
    line([[148, 203], [212, 203]], 10)
  } else if (meta.kind === 'legpress') {
    line([[232, 238], [321, 107]], 5); line([[210, 229], [299, 98]], 5)
    line([[94, 155], [153, 218], [177, 218]], 10); line([[113, 212], [113, 251]], 7)
    var hipLeg = [151, 201], sh = [112, 159], foot = lerp([229, 164], [257, 123], t)
    var knee = joint(hipLeg, foot, 73, 65, -1)
    line([[foot[0] - 22, foot[1] - 19], [foot[0] + 22, foot[1] + 19]], 11)
    line([[foot[0] + 12, foot[1] + 10], [foot[0] + 28, foot[1] + 35]], 5)
    sideBody([95, 139], sh, hipLeg, false)
    limb([sh, [112, 193], [142, 210]], false)
    limb([hipLeg, knee, foot], true); line([[foot[0] - 7, foot[1] - 8], [foot[0] + 7, foot[1] + 8]], 8, colors.ink)
  } else if (meta.kind === 'legcurl') {
    chair(133, 169)
    sideBody([137, 75], [137, 102], [133, 169], false)
    var kneeCurl = [203, 171], ankle = radial(kneeCurl, 64, 8 + 94 * t)
    limb([[137, 102], [161, 137], [143, 174]], false)
    limb([[133, 169], kneeCurl, ankle], true)
    line([[156, 161], [187, 161]], 12)
    circle(kneeCurl, 7, colors.machine, colors.machine)
    line([kneeCurl, [ankle[0] - 2, ankle[1] - 8]], 3)
    circle([ankle[0] - 2, ankle[1] - 8], 11, colors.machine, colors.ink)
    line([ankle, [ankle[0] + 17, ankle[1]]], 8, colors.ink)
  }
  return { width: 360, height: 280, shapes: shapes, amount: t }
}
function paint(context, scene) {
  context.clearRect(0, 0, 360, 280); context.fillStyle = '#FFFFFF'; context.fillRect(0, 0, 360, 280)
  scene.shapes.forEach(function (shape) {
    context.beginPath(); context.lineWidth = shape.width; context.lineCap = 'round'; context.lineJoin = 'round'
    context.strokeStyle = shape.stroke
    if (shape.type === 'circle') context.arc(shape.center[0], shape.center[1], shape.radius, 0, 2 * Math.PI)
    else { shape.points.forEach(function (p, i) { if (!i) context.moveTo(p[0], p[1]); else context.lineTo(p[0], p[1]) }); if (shape.type === 'polygon') context.closePath() }
    if (shape.fill) { context.fillStyle = shape.fill; context.fill() }
    context.stroke()
  })
}
function motion(elapsed, speed) {
  var progress = Math.max(0, elapsed) * (speed === 0.5 ? 0.5 : 1) / 4000
  var local = progress % 1
  // Pause briefly at both poses, smooth transition, controlled return.
  var travel = local < 0.1 ? 0 : local < 0.45 ? (local - 0.1) / 0.35 : local < 0.55 ? 1 : local < 0.95 ? 1 - (local - 0.55) / 0.4 : 0
  return { amount: (1 - Math.cos(Math.PI * travel)) / 2, cycles: Math.floor(progress) }
}
// User chose detailed anatomical artwork, not these line sketches. Keep the technical
// prototype out of normal teaching until the new asset style + exact motion are approved.
function presentation() { return null }
module.exports = { get: get, presentation: presentation, frame: frame, paint: paint, motion: motion, ids: function () { return Object.keys(definitions) }, joint: joint }
