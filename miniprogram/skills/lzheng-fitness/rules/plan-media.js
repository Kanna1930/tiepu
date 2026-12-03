// Curated identity map, not fuzzy name matching. No URLs, files or network calls.
// Each ID is an existing authorized atlas asset checked against its local image.
const ATLAS_IDS = Object.freeze({
  dead_bug: 'ax_0276', glute_bridge: 'ax_3013',
  chest_press_machine: 'ax_0577', incline_push_up: 'ax_0493',
  seated_row_machine: 'ax_1350', chest_supported_row_machine: 'ax_0588', low_cable_row: 'ax_1323',
  lat_pulldown_machine: 'ax_2616', assisted_pull_up: 'ax_0017', single_arm_cable_pulldown: 'ax_3563',
  leg_press_machine: 'ax_0739', hack_squat_machine: 'ax_0743', goblet_squat: 'ax_1760', leg_curl_machine: 'ax_0599',
  shoulder_press_machine: 'ax_2318', cable_face_pull: 'ax_0203', cable_external_rotation: 'ax_0235',
  cable_pull_through: 'ax_0196', barbell_bench_press: 'ax_0025', incline_dumbbell_press: 'ax_0314',
  assisted_dip: 'ax_0009', lying_triceps_extension: 'ax_0351', neutral_grip_lat_pulldown: 'ax_0818',
  wide_elbow_seated_row: 'ax_0218', cable_biceps_curl: 'ax_0868', single_leg_deadlift: 'ax_1757',
  bulgarian_split_squat: 'ax_0410', front_squat: 'ax_0042', romanian_deadlift: 'ax_0085', back_extension: 'ax_0489',
  cable_triceps_pushdown: 'ax_0200', dumbbell_row: 'ax_0292', resistance_band_row: 'ax_3144',
  dumbbell_pullover: 'ax_0375', resistance_band_overhead_press: 'ax_0997', resistance_band_deadlift: 'ax_1023',
  resistance_band_squat: 'ax_1004', dumbbell_shoulder_press: 'ax_0405', dumbbell_biceps_curl: 'ax_0294',
  dumbbell_triceps_extension: 'ax_0430', dumbbell_romanian_deadlift: 'ax_1459', single_leg_glute_bridge: 'ax_3645',
  calf_raise: 'ax_1373', hamstring_stretch: 'ax_1511', calf_stretch: 'ax_1377', single_arm_machine_row: 'ax_1313',
  band_pull_apart: 'ax_0993', wall_slide: 'ax_3011', bodyweight_squat: 'ax_1004', band_external_rotation: 'ax_0235',
  doorway_chest_stretch: 'ax_1405', child_pose_lat_stretch: 'ax_1346', half_kneeling_hip_flexor_stretch: 'ax_1512',
  warmup_arm_circles: 'ax_1167', warmup_band_external_rotation: 'ax_0235',
  warmup_band_internal_rotation: 'ax_0216', warmup_band_chest_fly: 'ax_0989',
  warmup_cat_cow: 'ax_1346', warmup_band_straight_arm_pulldown: 'ax_0974',
  warmup_bird_dog: 'ax_0489', warmup_ankle_circles: 'ax_1368',
  warmup_side_lunge: 'ax_3655', warmup_frog_squat: 'ax_1004',
  warmup_wrist_mobility: 'ax_0994', warmup_torso_twist: 'ax_3639',
  warmup_jumping_jack: 'ax_3224', warmup_mountain_lunge: 'ax_0630',
  warmup_overhead_squat: 'ax_1471',
  // Curated openGym (og_*) exact matches verified against opengym-catalog.json (clip + Chinese steps).
  incline_chest_press_machine: 'og_2659', cable_leg_curl: 'og_1547', stability_ball_leg_curl: 'og_5036',
  landmine_press: 'og_5074', reverse_pec_deck: 'og_11718', hip_thrust_machine: 'og_2146',
  cable_y_raise: 'og_3342', single_arm_cable_row: 'og_10112',
  resistance_band_pullover: 'og_0905', resistance_band_chest_press: 'og_3780',
  resistance_band_hip_thrust: 'og_2154', resistance_band_biceps_curl: 'og_4063',
  resistance_band_triceps_extension: 'og_4680',
  dumbbell_reverse_fly: 'og_2487', dumbbell_hip_thrust: 'og_4742',
  bodyweight_split_squat: 'og_0781', pike_push_up: 'og_2921',
  prone_y_raise: 'og_5822', prone_w_raise: 'og_11648', prone_t_raise: 'og_3225',
  close_grip_push_up: 'og_5160', single_leg_balance: 'og_3714'
})
// New plans only: conservative, explicitly curated swaps within the same
// apparatus, movement family and target. Never relabel the original image.
const PREFERRED = Object.freeze({
  lying_overhead_triceps_extension: 'lying_triceps_extension',
  shoulder_flexion_cable_curl: 'cable_biceps_curl'
})
const supplemental = require('./supplemental-media-ready')
function atlasId(id) { return Object.prototype.hasOwnProperty.call(ATLAS_IDS, id) ? ATLAS_IDS[id] : '' }
function preferredId(id) { return Object.prototype.hasOwnProperty.call(PREFERRED, id) ? PREFERRED[id] : id }
function allowedEquipment(environment, equipment) {
  const allowed = { home_bodyweight: ['bodyweight'], home_dumbbells: ['bodyweight', 'dumbbell'],
    home_bands: ['bodyweight', 'resistance_band'], home_dumbbells_bands: ['bodyweight', 'dumbbell', 'resistance_band'] }
  return !Object.prototype.hasOwnProperty.call(allowed, environment) || allowed[environment].includes(equipment)
}
function hasMedia(id) { return !!atlasId(id) || supplemental.includes(id) }
module.exports = { ATLAS_IDS, PREFERRED, atlasId, preferredId, allowedEquipment, hasMedia }
