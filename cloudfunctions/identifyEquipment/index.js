const cloud = require('wx-server-sdk')
const crypto = require('crypto')
const vision = require('./vision')
const catalog = require('./catalog')
const quota = require('./recognition-quota')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const MAX_BYTES = 2 * 1024 * 1024
let ready

function failure(code, message) { return { success: false, code, message } }
function digest(data) { return crypto.createHash('sha256').update(data).digest('hex') }
function validImage(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length > 3 && buffer.length <= MAX_BYTES &&
    (buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
      buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
}
async function ensureCollections(db) {
  if (!ready) ready = Promise.all(['recognition_requests', 'training_dataset', quota.COLLECTION].map(name =>
    db.createCollection(name).catch(error => {
      if (!/exist|already|已存在/i.test(error.message || error.errMsg || '')) throw error
    }))).catch(error => { ready = null; throw error })
  await ready
}
async function removePhoto(fileID) {
  if (fileID) { try { await cloud.deleteFile({ fileList: [fileID] }) } catch (_) {} }
}

const ERROR_MESSAGES = {
  MODEL_TIMEOUT: '识别超时，请稍后重试',
  MODEL_BUSY: '识别服务繁忙，请稍后重试',
  MODEL_AUTH_OR_SERVICE: '智谱服务或密钥不可用，请检查云端配置',
  MODEL_FORMAT: '识别结果不可靠，请重新拍照',
  IMAGE_CHANGED: '照片已变化，请重新拍照',
  MODEL_NETWORK: '识别服务连接失败，请稍后重试',
  RATE_LIMITED: '操作过于频繁，请一分钟后重试；也可以在器械库搜索',
  USER_QUOTA_EXCEEDED: '今天的识别次数已用完，请明天重试；器械库仍可使用',
  GLOBAL_QUOTA_EXCEEDED: '今天的识别服务额度已用完，请明天重试；器械库仍可使用',
  QUOTA_UNAVAILABLE: '识别额度暂时无法核对，请稍后重试；器械库仍可使用'
}
const QUOTA_CODES = new Set(['RATE_LIMITED', 'USER_QUOTA_EXCEEDED', 'GLOBAL_QUOTA_EXCEEDED', 'QUOTA_UNAVAILABLE'])
const DIAGNOSTIC_ISSUES = new Set(['json', 'schema', 'truncated', 'envelope', 'content_size', 'response_size'])
const DIAGNOSTIC_FIELDS = new Set([
  'object', 'apparatus', 'resistance_path', 'is_clear', 'subject_count', 'features_count',
  'features_value', 'features_duplicate', 'is_matched', 'confidence', 'reason', 'equipment_id',
  'candidates_count', 'candidate_id', 'candidate_duplicate', 'candidate_confidence'
])

function handleCatalog() {
  return {
    success: true,
    catalogVersion: vision.CATALOG_VERSION,
    promptVersion: vision.PROMPT_VERSION,
    model: vision.MODEL,
    equipmentCount: catalog.length,
    actionCount: catalog.reduce((sum, item) => sum + item.exerciseIds.length, 0),
    maxBytes: MAX_BYTES
  }
}

async function handlePrepare(db, requests, openid, event) {
  if (event.consent !== true) return failure('CONSENT_REQUIRED', '请先同意照片识别及样本用途')
  if (!process.env.ZHIPU_API_KEY) return failure('NOT_CONFIGURED', '拍照识别尚未配置智谱密钥，请先使用器械库')
  await quota.reserve(db, openid, 'prepare')
  // Server-issued path binds uploaded media to the current WeChat account.
  const id = crypto.randomBytes(16).toString('hex')
  const path = 'recognition_uploads/' + digest(openid).slice(0, 24) + '/' + id + '.jpg'
  const bodyArea = vision.normalizeBodyArea(event.bodyArea)
  await requests.doc(id).set({
    data: {
      _openid: openid,
      uploadPath: path,
      bodyArea,
      status: 'pending',
      expiresAt: Date.now() + 10 * 60 * 1000,
      createdAt: db.serverDate(),
      consentVersion: '2026-09-28',
      catalogVersion: vision.CATALOG_VERSION,
      promptVersion: vision.PROMPT_VERSION
    }
  })
  return {
    success: true,
    ticketId: id,
    uploadPath: path,
    bodyArea,
    catalogVersion: vision.CATALOG_VERSION,
    promptVersion: vision.PROMPT_VERSION,
    equipmentCount: catalog.length,
    maxBytes: MAX_BYTES
  }
}

async function recoverConfirmingTicket(db, requests, openid, ticket) {
  // Recover an acknowledgement lost after the dataset write, without duplicating a sample.
  const saved = await db.collection('training_dataset').where({ _id: ticket._id, _openid: openid }).limit(1).get()
  if (saved.data[0]) {
    await requests.doc(ticket._id).update({ data: { status: 'confirmed', verifiedLabel: saved.data[0].verified_label } })
    await removePhoto(ticket.fileID)
    return { ticket, response: { success: true, sampleId: ticket._id, equipment_id: saved.data[0].verified_label } }
  }
  if (Date.now() - (ticket.confirmingAt || 0) < 30000) {
    return { ticket, response: failure('PROCESSING', '正在保存，请稍后重试') }
  }
  const released = await requests.where({ _id: ticket._id, status: 'confirming', confirmingAt: ticket.confirmingAt }).update({ data: { status: 'recognized' } })
  if (!released.stats.updated) {
    return { ticket, response: failure('PROCESSING', '正在保存，请稍后重试') }
  }
  ticket.status = 'recognized'
  return { ticket, response: null }
}

async function handleCancel(requests, openid, ticket) {
  if (!['pending', 'processing', 'recognized'].includes(ticket.status)) return failure('INVALID_STATE', '该记录已处理')
  const cancelled = await requests.where({ _id: ticket._id, _openid: openid, status: ticket.status }).update({ data: { status: 'cancelled' } })
  if (!cancelled.stats.updated) return failure('PROCESSING', '该记录正在处理')
  await removePhoto(ticket.fileID)
  return { success: true }
}

async function releaseStaleProcessing(requests, ticket) {
  if (Date.now() - (ticket.processingAt || 0) < 30000) return failure('PROCESSING', '正在识别，请稍后重试，不要重复上传')
  const released = await requests.where({ _id: ticket._id, status: 'processing', processingAt: ticket.processingAt }).update({ data: { status: 'pending' } })
  if (!released.stats.updated) return failure('PROCESSING', '正在识别，请稍后重试')
  ticket.status = 'pending'
  return null
}

function isValidUploadFileId(fileID, uploadPath) {
  return typeof fileID === 'string' && fileID.length <= 1024 &&
    /^cloud:\/\/[^/]+\//.test(fileID) && fileID.split('/').slice(3).join('/') === uploadPath
}

async function handleIdentify(db, requests, openid, ticket, event, state) {
  if (ticket.status === 'recognized') return { success: true, result: ticket.result, ticketId: ticket._id }
  if (ticket.status === 'processing') {
    const busy = await releaseStaleProcessing(requests, ticket)
    if (busy) return busy
  }
  if (ticket.status !== 'pending') return failure('INVALID_STATE', '请重新拍照')
  if (!process.env.ZHIPU_API_KEY) return failure('NOT_CONFIGURED', '拍照识别尚未配置智谱密钥')
  // Never accept arbitrary external URLs or another account's storage path.
  if (!isValidUploadFileId(event.fileID, ticket.uploadPath)) return failure('INVALID_FILE', '照片路径无效')
  const image = await cloud.downloadFile({ fileID: event.fileID })
  if (!validImage(image.fileContent)) return failure('INVALID_IMAGE', '请上传不超过2MB的真实JPEG或PNG照片')
  const imageHash = digest(image.fileContent)
  const cachedSample = await db.collection('training_dataset').where({ _openid: openid, imageHash }).limit(1).get()
  const prior = cachedSample.data && cachedSample.data[0]
  const priorEntry = prior && catalog.find(item => item.id === prior.verified_label)
  if (priorEntry) {
    const cachedResult = {
      is_matched: true,
      equipment_id: priorEntry.id,
      equipment_name: priorEntry.name,
      confidence: 0.99,
      resistance_path: priorEntry.resistancePath,
      reason: 'clear',
      clue: '命中本账号已确认的同款照片缓存',
      candidates: [{ equipment_id: priorEntry.id, equipment_name: priorEntry.name, confidence: 0.99 }],
      selection_required: true,
      selection_mode: 'top4-user-confirmed',
      cache_hit: true
    }
    const cachedUpdate = await requests.where({ _id: ticket._id, _openid: openid, status: 'pending' }).update({
      data: {
        status: 'recognized',
        fileID: event.fileID,
        imageHash,
        imageBytes: image.fileContent.length,
        result: cachedResult,
        elapsedMs: 0,
        cacheHit: true,
        bodyArea: ticket.bodyArea || 'auto',
        catalogVersion: vision.CATALOG_VERSION,
        promptVersion: vision.PROMPT_VERSION,
        model: vision.MODEL
      }
    })
    if (!cachedUpdate.stats.updated) return failure('PROCESSING', '识别正在处理或已取消')
    return { success: true, ticketId: ticket._id, result: cachedResult, elapsedMs: 0, cacheHit: true }
  }
  const mime = image.fileContent[0] === 255 ? 'image/jpeg' : 'image/png'
  const imageInput = 'data:' + mime + ';base64,' + image.fileContent.toString('base64')
  // Claim before the billed model request; concurrent retries must not issue another call.
  const processing = await requests.where({ _id: ticket._id, _openid: openid, status: 'pending' })
    .update({ data: { status: 'processing', processingAt: Date.now(), fileID: event.fileID } })
  if (!processing.stats.updated) return failure('PROCESSING', '识别正在处理或已取消')
  state.recognizing = true
  await quota.reserve(db, openid, 'identify')
  const started = Date.now()
  const bodyArea = vision.normalizeBodyArea(ticket.bodyArea)
  const result = await vision.identify(imageInput, process.env.ZHIPU_API_KEY, { bodyArea })
  const elapsedMs = Date.now() - started
  const updated = await requests.where({ _id: ticket._id, _openid: openid, status: 'processing' }).update({
    data: {
      status: 'recognized',
      fileID: event.fileID,
      imageHash,
      imageBytes: image.fileContent.length,
      result,
      elapsedMs,
      cacheHit: false,
      bodyArea,
      catalogVersion: vision.CATALOG_VERSION,
      promptVersion: vision.PROMPT_VERSION,
      model: vision.MODEL
    }
  })
  state.recognizing = false
  if (!updated.stats.updated) return failure('INVALID_STATE', '识别已取消，请重新拍照')
  return { success: true, ticketId: ticket._id, result, elapsedMs }
}

async function handleConfirm(db, requests, openid, ticket, event, state) {
  const entry = catalog.find(item => item.id === event.equipmentId)
  const allowedLabels = ticket.result ? (ticket.result.candidates || []).map(item => item.equipment_id) : []
  if (ticket.result && ticket.result.is_matched) allowedLabels.push(ticket.result.equipment_id)
  // User confirmation may correct the model's first resistance-path guess.
  // Never accept a fabricated client label: it must be in this ticket's result.
  if (!entry || ticket.status !== 'recognized' || !allowedLabels.includes(entry.id) ||
      ['multiple', 'unsupported'].includes(ticket.result.reason)) {
    return failure('INVALID_LABEL', '只能确认本次识别返回的器械候选，请重新识别并核对')
  }
  const lock = await requests.where({ _id: ticket._id, _openid: openid, status: 'recognized' }).update({ data: { status: 'confirming', confirmingAt: Date.now() } })
  if (!lock.stats.updated) return failure('PROCESSING', '正在保存，请稍后重试')
  state.claimed = true
  const image = await cloud.downloadFile({ fileID: ticket.fileID })
  if (!validImage(image.fileContent) || digest(image.fileContent) !== ticket.imageHash) throw new Error('IMAGE_CHANGED')
  const saved = await cloud.uploadFile({ cloudPath: 'training_datasets/raw/' + entry.id + '/' + ticket._id + '.jpg', fileContent: image.fileContent })
  state.archivedFile = saved.fileID
  await db.collection('training_dataset').doc(ticket._id).set({
    data: {
      _openid: openid,
      fileID: saved.fileID,
      verified_label: entry.id,
      predicted_label: ticket.result.equipment_id,
      confidence: ticket.result.confidence,
      imageBytes: image.fileContent.length,
      imageHash: ticket.imageHash,
      confirmedAt: db.serverDate(),
      consentVersion: ticket.consentVersion,
      source: 'user_confirmed',
      catalogVersion: ticket.catalogVersion || '',
      promptVersion: ticket.promptVersion || '',
      model: ticket.model || '',
      candidateCorrected: entry.id !== ticket.result.equipment_id,
      predictedResistancePath: ticket.result.resistance_path,
      confirmedResistancePath: entry.resistancePath
    }
  })
  state.sampleSaved = true
  await requests.doc(ticket._id).update({ data: { status: 'confirmed', verifiedLabel: entry.id } })
  await removePhoto(ticket.fileID)
  return { success: true, sampleId: ticket._id, equipment_id: entry.id }
}

function buildErrorDiagnostics(error) {
  if (!['observation', 'classification'].includes(error.modelStage)) return null
  const diagnostics = { stage: error.modelStage }
  if (DIAGNOSTIC_ISSUES.has(error.formatIssue)) diagnostics.issue = error.formatIssue
  if (Number.isFinite(error.modelElapsedMs)) diagnostics.elapsedMs = Math.max(0, Math.min(18000, error.modelElapsedMs))
  if (Number.isInteger(error.httpStatus) && error.httpStatus >= 400 && error.httpStatus <= 599) diagnostics.httpStatus = error.httpStatus
  if (/^\d{4}$/.test(error.providerCode || '')) diagnostics.providerCode = error.providerCode
  if (DIAGNOSTIC_FIELDS.has(error.schemaField)) diagnostics.field = error.schemaField
  return diagnostics
}

async function handleMainError(error, state) {
  const { ticket, requests, archivedFile, sampleSaved, claimed, recognizing } = state
  if (recognizing && ticket && requests) {
    try { await requests.where({ _id: ticket._id, status: 'processing' }).update({ data: { status: 'pending' } }) } catch (_) {}
  }
  if (archivedFile && !sampleSaved) await removePhoto(archivedFile)
  if (claimed && !sampleSaved && ticket && requests) {
    try { await requests.where({ _id: ticket._id, status: 'confirming' }).update({ data: { status: 'recognized' } }) } catch (_) {}
  }
  // Do not log API keys, signed photo URLs, photos, or raw provider responses.
  const rawCode = error.message || ''
  const code = /^MODEL_|^IMAGE_CHANGED$/.test(rawCode) ? rawCode : QUOTA_CODES.has(error.code) ? error.code : 'CLOUD_UNAVAILABLE'
  const response = failure(code, ERROR_MESSAGES[code] || '云服务暂不可用，请联网后重试')
  const diagnostics = buildErrorDiagnostics(error)
  if (diagnostics) response.diagnostics = diagnostics
  console.warn('[identifyEquipment]', code, response.diagnostics || '')
  // Keep service failures (429/1305/timeouts) countable apart from wrong answers.
  // Only fixed codes and labels are stored, never model text, URLs or keys.
  if (recognizing && ticket && requests) {
    try { await requests.doc(ticket._id).update({ data: { lastFailure: { code, ...(response.diagnostics || {}), at: Date.now() } } }) } catch (_) {}
  }
  return response
}

exports.main = async (event = {}) => {
  const state = { ticket: null, requests: null, archivedFile: null, sampleSaved: false, claimed: false, recognizing: false }
  try {
    const openid = cloud.getWXContext().OPENID
    if (!openid) return failure('LOGIN_REQUIRED', '请联网完成微信登录后重试')
    if (event.action === 'catalog') return handleCatalog()
    if (event.action === 'translateLibrary') return require('./library-translation').run(event, openid, cloud)
    if (event.action === 'evaluateHardware') return require('./hardware-evaluation').run(event, openid, cloud)
    if (!['prepare', 'identify', 'confirm', 'cancel'].includes(event.action)) return failure('INVALID_REQUEST', '请求格式无效')
    const db = cloud.database()
    await ensureCollections(db)
    const requests = db.collection('recognition_requests')
    state.requests = requests
    if (event.action === 'prepare') return handlePrepare(db, requests, openid, event)
    if (!/^[a-f0-9]{32}$/.test(event.ticketId || '')) return failure('INVALID_REQUEST', '识别凭据无效')
    const found = await requests.where({ _id: event.ticketId, _openid: openid }).limit(1).get()
    const ticket = found.data[0]
    state.ticket = ticket
    if (!ticket) return failure('INVALID_REQUEST', '识别记录不存在或不属于当前账号')
    if (event.action === 'confirm' && ticket.status === 'confirmed') return { success: true, equipment_id: ticket.verifiedLabel, sampleId: ticket._id }
    if (event.action === 'confirm' && ticket.status === 'confirming') {
      const recovered = await recoverConfirmingTicket(db, requests, openid, ticket)
      if (recovered.response) return recovered.response
    }
    if (event.action === 'cancel') return handleCancel(requests, openid, ticket)
    if (ticket.expiresAt < Date.now()) return failure('EXPIRED', '识别结果已过期，请重新拍照')
    if (ticket.catalogVersion !== vision.CATALOG_VERSION || ticket.promptVersion !== vision.PROMPT_VERSION) {
      return failure('CATALOG_CHANGED', '器械识别规则已更新，请取消旧结果并重新拍照')
    }
    if (event.action === 'identify') return handleIdentify(db, requests, openid, ticket, event, state)
    return handleConfirm(db, requests, openid, ticket, event, state)
  } catch (error) {
    return handleMainError(error, state)
  }
}
