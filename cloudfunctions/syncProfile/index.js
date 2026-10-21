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
    Array.isArray(profile.posture_issues) && profile.posture_issues.length <= 7 && profile.posture_issues.every(x => [
      'hunchback', 'forward_head', 'anterior_pelvic_tilt', 'hip_stiffness', 'knee_control', 'ankle_stability', 'asymmetry'
    ].includes(x))
}

function cleanProfile(profile) {
  const result = {}
  for (const key of ['height', 'weight', 'gender', 'fitness_level', 'primary_goal', 'duration_minutes',
    'days_per_week', 'training_mode', 'training_environment', 'daily_activity']) {
    if (profile[key] !== undefined) result[key] = profile[key]
  }
  result.posture_issues = [...new Set(profile.posture_issues)]
  return result
}
function snapshot(record) {
  return record ? { profile: record.profile, activePlan: record.activePlan, updatedAt: record.updatedAt,
    revision: Number.isSafeInteger(record.revision) ? record.revision : 0 } : null
}
async function readDocument(doc) {
  try {
    const result = await doc.get({ throwOnNotFound: false })
    return Array.isArray(result.data) ? result.data[0] || null : result.data || null
  } catch (error) {
    if (['DATABASE_DOCUMENT_NOT_EXIST', 'DOCUMENT_NOT_FOUND'].includes(error.code || error.errCode) ||
        /document\b.*\b(?:does not exist|not exist|not found)|文档不存在/i.test(error.message || '')) return null
    throw error
  }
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
      return { success: true, snapshot: snapshot(record) }
    }
    if (event.action !== 'save' || !validProfile(event.profile) ||
        Buffer.byteLength(JSON.stringify(event.profile)) > 4096 ||
        !event.activePlan || !Array.isArray(event.activePlan.weeklySchedule) || event.activePlan.weeklySchedule.length !== 4 ||
        // weeklySchedule contains FOUR WEEKS, each with days_per_week sessions.
        event.activePlan.weeklySchedule.some(week => !week || !Array.isArray(week.sessions) || week.sessions.length !== event.profile.days_per_week) ||
        !Number.isSafeInteger(event.updatedAt) || event.updatedAt <= 0 ||
        Buffer.byteLength(JSON.stringify(event.activePlan)) > 300000) {
      return { success: false, code: 'INVALID_PROFILE', message: '档案或训练计划格式无效' }
    }
    const profile = cleanProfile(event.profile)
    const payloadHash = crypto.createHash('sha256').update(JSON.stringify([profile, event.activePlan])).digest('hex')
    return await db.runTransaction(async transaction => {
      const doc = transaction.collection('user_profiles').doc(id)
      const record = await readDocument(doc)
      if (record && record._openid !== openid) throw new Error('PROFILE_OWNER_MISMATCH')
      const revision = record && Number.isSafeInteger(record.revision) ? record.revision : 0
      // An identical retry after a lost response acknowledges the existing
      // revision without making another write or presenting a false conflict.
      if (record && record.updatedAt === event.updatedAt && record.payloadHash === payloadHash &&
          revision === (event.baseRevision == null ? 0 : event.baseRevision) + 1) return { success: true, revision }
      // Revision comparison and write MUST share one transaction. A timestamp
      // check alone can still lose concurrent writes or trust a skewed clock.
      if ((record && (event.baseRevision !== revision || event.updatedAt <= record.updatedAt)) ||
          (!record && event.baseRevision != null && event.baseRevision !== 0)) {
        return { success: false, code: 'PROFILE_CONFLICT', message: '云端计划已更新，本机计划已保留，请选择要使用的版本', snapshot: snapshot(record) }
      }
      await doc.set({ data: { _openid: openid, profile, activePlan: event.activePlan,
        updatedAt: event.updatedAt, revision: revision + 1, payloadHash, savedAt: db.serverDate() } })
      return { success: true, revision: revision + 1 }
    })
  } catch (error) {
    console.error('[syncProfile]', error)
    return { success: false, message: '云端备份暂不可用，请稍后重试' }
  }
}
