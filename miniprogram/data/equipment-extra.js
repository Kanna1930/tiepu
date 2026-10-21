// Teaching images: Free Exercise DB (Unlicense), selected and adapted for this project.
function tutorial(id, name, categoryId, category, sourceId, muscles, steps, warning, cue, safety) {
  var base = '/images/equipment/' + id + '-'
  return {
    id: id, name: name, aliases: [name.replace(/机$/, '')], categoryId: categoryId,
    category: category, subtitle: '先调节，再用轻重量练习控制', difficulty: '入门',
    heroImage: base + '0.jpg', demoImages: [base + '0.jpg', base + '1.jpg'],
    demoCaption: '起始与结束姿势参考，图片不是错误示范', demoVideo: '', targetMuscles: muscles,
    setupSteps: steps.map(function (step) { return { title: step[0], detail: step[1] } }),
    compareCards: [{ correctImage: base + '1.jpg', wrongImage: '', wrongText: warning,
      consequence: '代偿会降低目标肌群参与，并增加关节或腰背的不适风险。', mnemonic: cue }],
    safetyTips: ['先用轻重量熟悉轨迹，动作全程保持控制。', safety, '出现锐痛、麻木或头晕时停止训练，必要时寻求专业评估。'],
    mediaCredits: [{ type: '动作照片', sourceName: 'Free Exercise DB',
      sourceUrl: 'https://github.com/yuhonas/free-exercise-db/tree/main/exercises/' + sourceId,
      author: 'Free Exercise DB contributors', license: 'Unlicense',
      licenseUrl: 'https://github.com/yuhonas/free-exercise-db/blob/main/LICENSE.md', modified: '原始图片；教学文字经整理' }]
  }
}

module.exports = [
  tutorial('eq_seated_cable_row', '坐姿绳索划船', 'back', '背部器械', 'Seated_Cable_Rows', ['背阔肌', '菱形肌', '肱二头肌'], [
    ['选择把手与重量', '选对握把手和轻重量，确认绳索、插销与脚踏固定。'],
    ['坐稳并保持背部自然', '双脚踩稳脚踏、膝盖微屈，握住把手后坐直，不用腰背前后摆动借力。'],
    ['拉向腹部并控制回程', '肘部贴近身体向后拉，把手靠近腹部；慢慢伸臂回程，不耸肩、不猛拉。']
  ], '不要弓背、后仰猛拉或让配重片撞击。', '脚踩稳，背自然，肘向后。', '这份图片适用于低位绳索划船，不等同于胸托式划船机的座椅设置。'),
  tutorial('eq_lat_pulldown', '高位下拉机', 'back', '背部器械', 'Close-Grip_Front_Lat_Pulldown', ['背阔肌', '肱二头肌', '上背肌群'], [
    ['调节压腿垫', '坐稳后将压腿垫贴住大腿，避免身体被拉起；选择轻重量并确认插销。'],
    ['选择舒适握距', '图片为窄握胸前下拉；按器械说明选择舒适握距，身体仅轻微后倾，双脚踩稳，躯干保持稳定。'],
    ['拉至上胸附近', '肘向下带动横杆靠近上胸，控制回放；不要绕到颈后，也不要大幅后仰。']
  ], '避免颈后下拉、甩动身体或耸肩猛拉。', '压腿稳，肘向下，拉胸前。', '不同机型把手和轨迹不同，请以器械标识及舒适无痛的活动范围为准。'),
  tutorial('eq_leg_press', '腿举机', 'leg', '腿部器械', 'Leg_Press', ['股四头肌', '臀大肌', '腘绳肌'], [
    ['确认座椅与安全挡', '调节靠背使腰背和臀部能贴稳，先确认安全挡与解锁方式；不熟悉时请场馆工作人员协助。'],
    ['双脚踩稳踏板', '双脚约与肩同宽，整只脚掌贴住踏板，膝盖与脚尖大致同向。'],
    ['控制下放与推起', '慢慢屈膝下放，只到腰背与臀部仍贴稳的范围；推起不锁死膝盖，结束后重新锁好安全挡。']
  ], '避免膝盖内扣、脚跟离板、臀部卷离靠垫或锁死膝盖。', '脚踩全，膝同向，腰贴垫。', '图片为斜板腿举；卧式或坐式机型的安全装置不同，不要照搬解锁方式。'),
  tutorial('eq_seated_leg_curl', '坐姿腿弯举机', 'leg', '腿部器械', 'Seated_Leg_Curl', ['腘绳肌'], [
    ['对齐膝关节与转轴', '调座椅和靠背，使膝关节与器械转轴大致对齐，腰背贴稳靠垫。'],
    ['调节小腿垫和压腿垫', '小腿后侧贴住滚垫，位置在脚踝上方；压腿垫压住大腿，不直接压膝盖。'],
    ['屈膝向后并缓慢返回', '握住把手，屈膝带动滚垫向后下方，躯干不移动；慢慢返回，不甩腿。']
  ], '避免臀部离座、借腰甩动或压腿垫直接压住膝关节。', '膝对轴，腿固定，慢弯回。', '仅适用于坐姿腿弯举，俯卧腿弯举机需使用该机型独立的设置方法。')
]
