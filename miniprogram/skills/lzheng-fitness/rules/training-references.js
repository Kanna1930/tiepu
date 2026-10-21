// Pinned public references, adapted to GymGuide's own catalog and safety limits.
// No remote calls, creator endorsements, copied images, or automatic log writes.
const SOURCES = Object.freeze([
  { id: 'tanchengyi', name: '谭成义健身知识库', url: 'https://github.com/Brave-Maker/tanchengyi-fitness', permission: '项目所有者已确认引用授权' },
  { id: 'kaisheng_tanchengyi', name: '凯圣王 × 谭成义三分化实操手册', url: 'https://github.com/Jmdyy/KaishengwangXTanchengyi', revision: 'b7acb655fd48c31171319b3838e53db0ab3fe261', permission: '项目所有者于 2026-10-12 确认引用授权；仓库说明声明 MIT' },
  { id: 'healthy_coach', name: '健康健身教练训练规则', url: 'https://github.com/Surge-Dan/healthy-fitness-coach-skill', revision: '5b65fa0604e9917ca8ee9161d694a5c517e40cde', permission: 'MIT；许可声明随项目保留' }
])

// These are instructional adaptations, not the source's failure/rest-pause prescription.
const SPLIT_LESSONS = Object.freeze({
  barbell_bench_press: '推日主动作。先用空杆或轻重量确认轨迹；使用保护杆或同伴保护，不测试极限重量。',
  incline_dumbbell_press: '上斜推作为胸部辅项。先掌握稳定下放，再考虑增加次数，不以最后一组力竭为任务。',
  assisted_dip: '双杠臂屈伸采用助力退阶。肩部无痛、动作可控才逐步降低助力，不强求达到固定深度。',
  lying_overhead_triceps_extension: '仰卧肩屈位臂屈伸。上臂保持舒适的过顶角度、肘部稳定；轻重量练习，不能用普通下压的图片代替。',
  cable_y_raise: '推日的肩部辅助。轻重量沿舒适的斜上方轨迹抬臂，不采用短休息追加力竭次数。',
  single_arm_cable_pulldown: '单侧垂直拉。左右分别完成，保持躯干稳定；先找到可重复的轨迹，再考虑负荷。',
  neutral_grip_lat_pulldown: '对握下拉作为垂直拉主项。稳定肩胛和躯干，手柄拉向上胸，不用大幅后仰换重量。',
  single_arm_machine_row: '有支撑的单臂固定器械划船，与绳索划船分别记录；左右分别练习，胸部和躯干保持稳定。',
  wide_elbow_seated_row: '开肘划船补充上背部控制。轻重量平顺后拉，不追求甩动、肩痛或夸张夹背。',
  shoulder_flexion_cable_curl: '肩屈位绳索弯举是特定变式，不等同于站姿弯举；固定上臂、缓慢屈肘，以肩肘舒适为前提。',
  single_leg_deadlift: '先练单腿髋铰链和平衡，可扶稳支撑物。左右分别完成，不用旋转骨盆换取更大幅度。',
  bulgarian_split_squat: '后脚只作支撑，前脚踩稳。先徒手练习，可扶稳支撑；膝盖随脚尖方向，深度按控制能力决定。',
  front_squat: '颈前深蹲需要持杠与躯干控制基础。不将其一概称为新手更安全；腕肩不适时换为可耐受的蹲类。',
  romanian_deadlift: '从站立位练髋铰链，杠铃贴近身体。先掌握可控下放，不因为想触地而继续弯腰。',
  back_extension: '山羊挺身控制到身体自然成线，不做过度反弓；先徒手练习，不承诺治疗驼背或腰痛。'
})

function splitLesson(id, mode) {
  return mode === 'push_pull_legs' ? SPLIT_LESSONS[id] || '' : ''
}
module.exports = { SOURCES, SPLIT_LESSONS, splitLesson }
