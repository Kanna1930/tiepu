const cloud = require('wx-server-sdk')
const crypto = require('crypto')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
let collectionReady

async function ensureCollection(db) {
  if (!collectionReady) {
    collectionReady = db.createCollection('user_profiles').catch(error => {
      if (!/exist|already|已存在/i.test(error.message || error.errMsg || '')) {
        collectionReady = null
        throw error
      }
    })
  }
  await collectionReady
}

function validProfile(profile) {
  return profile && Number.isFinite(profile.height) && profile.height >= 100 && profile.height <= 250 &&
    Number.isFinite(profile.weight) && profile.weight >= 30 && profile.weight <= 350 &&
    (profile.gender === undefined || ['male', 'female'].includes(profile.gender)) &&
    ['beginner', 'intermediate'].includes(profile.fitness_level) &&
    ['posture_correction', 'fat_loss', 'general_fitness'].includes(profile.primary_goal) &&
    [20, 30, 40, 45, 50, 60, 75, 90].includes(profile.duration_minutes) && [2, 3, 4].includes(profile.days_per_week) &&
    (profile.training_mode === undefined || ['full_body', 'push_pull_legs'].includes(profile.training_mode)) &&
    (profile.training_environment === undefined || ['gym', 'home_dumbbells_bands', 'home_dumbbells', 'home_bands', 'home_bodyweight'].includes(profile.training_environment)) &&
    (profile.daily_activity === undefined || ['mostly_sitting', 'mixed', 'active'].includes(profile.daily_activity)) &&
    (profile.training_mode !== 'push_pull_legs' || profile.days_per_week === 3) &&
    Array.isArray(profile.posture_issues) && profile.posture_issues.every(x => [
      'hunchback', 'forward_head', 'anterior_pelvic_tilt', 'hip_stiffness', 'knee_control', 'ankle_stability', 'asymmetry'
    ].includes(x))
}

exports.main = async (event = {}) => {
  try {
    const openid = cloud.getWXContext().OPENID
    if (!openid) return { success: false, message: '微信身份不可用' }
    const db = cloud.database()
    await ensureCollection(db)
    const id = crypto.createHash('sha256').update(openid).digest('hex')
    const collection = db.collection('user_profiles')
    if (event.action === 'load') {
      const result = await collection.where({ _id: id, _openid: openid }).limit(1).get()
      const record = result.data[0]
      return { success: true, snapshot: record ? {
        profile: record.profile, activePlan: record.activePlan, updatedAt: record.updatedAt
      } : null }
    }
    if (event.action !== 'save' || !validProfile(event.profile) ||
        !event.activePlan || !Array.isArray(event.activePlan.weeklySchedule) || event.activePlan.weeklySchedule.length !== 4 ||
        !Number.isSafeInteger(event.updatedAt) || event.updatedAt <= 0 ||
        Buffer.byteLength(JSON.stringify(event.activePlan)) > 300000) {
      return { success: false, message: '档案或训练计划格式无效' }
    }
    await collection.doc(id).set({ data: {
      _openid: openid, profile: event.profile, activePlan: event.activePlan,
      updatedAt: event.updatedAt, savedAt: db.serverDate()
    } })
    return { success: true }
  } catch (error) {
    console.error('[syncProfile]', error)
    return { success: false, message: '云端备份暂不可用，请稍后重试' }
  }
}
