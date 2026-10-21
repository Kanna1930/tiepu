// Local text fallback only. Not a clinical assessment or an image substitute.
const STEPS = {
  wall_slide: ['背部靠近墙面，双脚站稳，不强迫腰背完全贴平。', '手臂在舒适范围内贴近墙面缓慢上滑，保持颈部放松。', '缓慢回到起点；肩部不适时缩小幅度或停止，不追求抬高。'],
  band_pull_apart: ['检查弹力带完好，选择轻阻力，双手在胸前握住。', '躯干稳定，缓慢将双手向两侧打开，不耸肩或后仰。', '控制弹力带回程，避免突然松手；感觉疼痛时停止。'],
  bodyweight_squat: ['双脚站稳，初次可在稳固支撑物旁练习。', '缓慢屈髋屈膝下蹲，脚掌保持稳定，膝盖大致跟随脚尖。', '只做到可控且舒适的深度，再平稳站起，不弹震或憋气。'],
  doorway_chest_stretch: ['站在稳固门框旁，前臂轻靠门框，肩部保持舒适。', '身体轻微前移，出现温和牵拉即可，不强压肩关节。', '保持平稳呼吸，缓慢退出；出现锐痛或麻木立即停止。'],
  half_kneeling_hip_flexor_stretch: ['一膝跪在软垫上，另一脚踩稳；必要时轻扶支撑。', '躯干保持自然，髋部轻轻向前移动，不用腰部后仰换幅度。', '轻微牵拉即可，保持呼吸并缓慢退出，两侧分别完成。'],
  child_pose_lat_stretch: ['在垫上跪坐，只采用膝髋舒适的位置。', '双手缓慢向前伸，躯干下沉到舒适范围，不强压身体。', '保持呼吸并缓慢回起；膝、肩或腰不适时停止。'],
  single_leg_balance: ['站在稳固支撑物旁，保持随时能扶稳的位置。', '轻扶支撑，缓慢抬起一脚，目视前方，不追求摇晃挑战。', '按目标时间练习并换侧；失稳时先放下脚，不闭眼增加难度。']
}
function steps(exercise) {
  if (Object.prototype.hasOwnProperty.call(STEPS, exercise.id)) return STEPS[exercise.id].slice()
  return ['先确认器材、支撑与周围空间安全，从轻阻力或小幅度开始。',
    exercise.coachingCue || '保持呼吸，在能稳定控制的舒适范围内缓慢练习；不确定姿势时先寻求现场指导。',
    '按上方次数或时长完成，控制还原并按处方休息；疼痛、麻木或明显不适时停止。']
}
module.exports = { steps }
