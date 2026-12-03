// Keep the first render dependency-free. Some Android remote-debug sessions stop
// rendering the whole page when a required module fails before Page registers.
var DEFAULT_FORM = {
  gender: 'male',
  height: '175',
  weight: '70',
  fitnessLevel: 'beginner',
  primaryGoal: 'posture_correction',
  durationMinutes: 45,
  daysPerWeek: 3,
  trainingMode: 'full_body',
  trainingEnvironment: 'gym',
  dailyActivity: 'mixed',
  postureIssues: []
}

var POSTURE_OPTIONS = [
  { value: 'hunchback', label: '驼背 / 圆肩' },
  { value: 'forward_head', label: '头前伸 / 颈肩紧张' },
  { value: 'anterior_pelvic_tilt', label: '骨盆前倾' },
  { value: 'hip_stiffness', label: '久坐后腰髋僵硬' },
  { value: 'knee_control', label: '下蹲时膝盖容易内扣' },
  { value: 'ankle_stability', label: '足踝稳定 / 足弓支撑' },
  { value: 'asymmetry', label: '左右发力或活动不太对称' }
]

function copyDefaultForm() {
  return {
    gender: DEFAULT_FORM.gender,
    height: DEFAULT_FORM.height,
    weight: DEFAULT_FORM.weight,
    fitnessLevel: DEFAULT_FORM.fitnessLevel,
    primaryGoal: DEFAULT_FORM.primaryGoal,
    durationMinutes: DEFAULT_FORM.durationMinutes,
    daysPerWeek: DEFAULT_FORM.daysPerWeek,
    trainingMode: DEFAULT_FORM.trainingMode,
    trainingEnvironment: DEFAULT_FORM.trainingEnvironment,
    dailyActivity: DEFAULT_FORM.dailyActivity,
    postureIssues: []
  }
}

function buildPostureOptions(selectedIssues) {
  var selected = Array.isArray(selectedIssues) ? selectedIssues : []
  return POSTURE_OPTIONS.map(function (option) {
    return {
      value: option.value,
      label: option.label,
      checked: selected.indexOf(option.value) !== -1
    }
  })
}

function firstDefined(primary, secondary, fallback) {
  if (primary !== undefined && primary !== null) return primary
  if (secondary !== undefined && secondary !== null) return secondary
  return fallback
}

function normalizeSavedForm(profile) {
  if (!profile || typeof profile !== 'object') return copyDefaultForm()

  var postureIssues = firstDefined(profile.posture_issues, profile.postureIssues, [])
  var savedTrainingMode = firstDefined(profile.training_mode, profile.trainingMode, DEFAULT_FORM.trainingMode)
  var trainingMode = ['full_body', 'push_pull_legs'].indexOf(savedTrainingMode) !== -1
    ? savedTrainingMode
    : DEFAULT_FORM.trainingMode
  return {
    gender: profile.gender || DEFAULT_FORM.gender,
    height: String(firstDefined(profile.height, profile.heightCm, DEFAULT_FORM.height)),
    weight: String(firstDefined(profile.weight, profile.weightKg, DEFAULT_FORM.weight)),
    fitnessLevel: firstDefined(profile.fitness_level, profile.fitnessLevel, DEFAULT_FORM.fitnessLevel),
    primaryGoal: firstDefined(profile.primary_goal, profile.primaryGoal, DEFAULT_FORM.primaryGoal),
    durationMinutes: Number(firstDefined(profile.duration_minutes, profile.durationMinutes, DEFAULT_FORM.durationMinutes)) || DEFAULT_FORM.durationMinutes,
    daysPerWeek: trainingMode === 'push_pull_legs' ? 3 : Number(firstDefined(profile.days_per_week, profile.daysPerWeek, DEFAULT_FORM.daysPerWeek)) || DEFAULT_FORM.daysPerWeek,
    trainingMode: trainingMode,
    trainingEnvironment: ['gym', 'home_dumbbells_bands', 'home_dumbbells', 'home_bands', 'home_bodyweight'].indexOf(firstDefined(profile.training_environment, profile.trainingEnvironment, DEFAULT_FORM.trainingEnvironment)) !== -1
      ? firstDefined(profile.training_environment, profile.trainingEnvironment, DEFAULT_FORM.trainingEnvironment)
      : DEFAULT_FORM.trainingEnvironment,
    dailyActivity: ['mostly_sitting', 'mixed', 'active'].indexOf(firstDefined(profile.daily_activity, profile.dailyActivity, DEFAULT_FORM.dailyActivity)) !== -1
      ? firstDefined(profile.daily_activity, profile.dailyActivity, DEFAULT_FORM.dailyActivity)
      : DEFAULT_FORM.dailyActivity,
    postureIssues: Array.isArray(postureIssues) ? postureIssues.slice() : []
  }
}

function validateAssessmentForm(form) {
  var profile = {
    gender: form.gender || DEFAULT_FORM.gender,
    height: Number(form.height),
    weight: Number(form.weight),
    fitness_level: form.fitnessLevel,
    primary_goal: form.primaryGoal,
    duration_minutes: Number(form.durationMinutes),
    days_per_week: Number(form.daysPerWeek),
    training_mode: form.trainingMode || DEFAULT_FORM.trainingMode,
    training_environment: form.trainingEnvironment || DEFAULT_FORM.trainingEnvironment,
    daily_activity: form.dailyActivity || DEFAULT_FORM.dailyActivity,
    posture_issues: Array.isArray(form.postureIssues) ? form.postureIssues.slice() : []
  }

  if (!isFinite(profile.height) || profile.height < 100 || profile.height > 250) {
    return { valid: false, message: '请输入 100–250cm 的有效身高' }
  }
  if (!isFinite(profile.weight) || profile.weight < 30 || profile.weight > 350) {
    return { valid: false, message: '请输入 30–350kg 的有效体重' }
  }
  if (['male', 'female'].indexOf(profile.gender) === -1 ||
      ['beginner', 'intermediate'].indexOf(profile.fitness_level) === -1 ||
      ['posture_correction', 'fat_loss', 'general_fitness'].indexOf(profile.primary_goal) === -1 ||
      [20, 30, 40, 45, 50, 60, 75, 90].indexOf(profile.duration_minutes) === -1 ||
      [2, 3, 4].indexOf(profile.days_per_week) === -1 ||
      ['full_body', 'push_pull_legs'].indexOf(profile.training_mode) === -1 ||
      ['gym', 'home_dumbbells_bands', 'home_dumbbells', 'home_bands', 'home_bodyweight'].indexOf(profile.training_environment) === -1 ||
      ['mostly_sitting', 'mixed', 'active'].indexOf(profile.daily_activity) === -1 ||
      (profile.training_mode === 'push_pull_legs' && profile.days_per_week !== 3) ||
      profile.posture_issues.some(function (issue) {
        return POSTURE_OPTIONS.every(function (option) { return option.value !== issue })
      })) {
    return { valid: false, message: '请检查训练选项后重试' }
  }
  return { valid: true, profile: profile }
}

function getStorage() {
  return require('../../../utils/storage')
}

// These answers stay in this page only, never in USER_PROFILE or cloud backup.
function validateSafetySelection(data) {
  if (data.screeningAge === 'outside') return '本流程仅适配 18–55 岁普通成人，请先获得适合自身情况的专业指导；动作图鉴仍可查看。'
  if (data.screeningRisk === 'restricted') return '当前不自动生成训练计划，请先获得专业评估；如症状紧急，应及时寻求医疗帮助。'
  if (data.screeningAge !== 'adult' || data.screeningRisk !== 'clear') return '请先完成适用范围和训练限制确认。'
  return ''
}

function getFitnessEngine() {
  var app = typeof getApp === 'function' ? getApp() : null
  if (app && app.globalData && app.globalData.fitnessEngine) {
    return app.globalData.fitnessEngine
  }
  return require('../../../skills/lzheng-fitness/index').LzhengFitness
}

Page({
  data: {
    screeningAge: '', screeningRisk: '', screeningError: '', heightError: '', weightError: '',
    currentStep: 0,
    stepTitles: ['基础体貌', '训练情况', '体态诉求', '训练频率'],
    genders: [{ value: 'male', label: '男' }, { value: 'female', label: '女' }],
    form: copyDefaultForm(),
    submitting: false,
    fitnessLevels: [
      { value: 'beginner', label: '新手' },
      { value: 'intermediate', label: '有训练基础' }
    ],
    goals: [
      { value: 'posture_correction', label: '体态改善' },
      { value: 'fat_loss', label: '减脂体能' },
      { value: 'general_fitness', label: '综合提升' }
    ],
    durations: [20, 30, 40, 45, 50, 60, 75, 90],
    trainingDays: [2, 3, 4],
    trainingModes: [
      { value: 'full_body', label: '全身均衡' },
      { value: 'push_pull_legs', label: '推拉腿分化' }
    ],
    trainingEnvironments: [
      { value: 'gym', label: '健身房器械' },
      { value: 'home_dumbbells_bands', label: '哑铃 + 弹力带' },
      { value: 'home_dumbbells', label: '仅家用哑铃' },
      { value: 'home_bands', label: '仅弹力带' },
      { value: 'home_bodyweight', label: '徒手训练' }
    ],
    dailyActivities: [
      { value: 'mostly_sitting', label: '多数时间坐着' },
      { value: 'mixed', label: '坐站活动各半' },
      { value: 'active', label: '日常走动较多' }
    ],
    postureOptions: buildPostureOptions([])
  },

  onLoad: function () {
    try {
      var savedProfile = getStorage().safeGet('USER_PROFILE', null)
      var form = normalizeSavedForm(savedProfile)
      this.setData({
        form: form,
        trainingDays: form.trainingMode === 'push_pull_legs' ? [3] : [2, 3, 4],
        postureOptions: buildPostureOptions(form.postureIssues)
      })
    } catch (error) {
      console.warn('[assessment] 恢复本地画像失败，已使用默认值', error)
    }
  },

  onOpenLibrary: function () {
    require('../../../utils/tab-router').open(2, wx)
  },

  validateHeightWeightFields: function (form) {
    var height = Number(form.height), weight = Number(form.weight)
    var heightError = !isFinite(height) || height < 100 || height > 250 ? '请输入 100–250cm 的有效身高' : ''
    var weightError = !isFinite(weight) || weight < 30 || weight > 350 ? '请输入 30–350kg 的有效体重' : ''
    this.setData({ heightError: heightError, weightError: weightError })
    return !heightError && !weightError
  },

  onNumberInput: function (event) {
    var field = event.currentTarget.dataset.field
    var patch = {}
    patch['form.' + field] = event.detail.value
    if (field === 'height') patch.heightError = ''
    if (field === 'weight') patch.weightError = ''
    this.setData(patch)
  },

  onNumberBlur: function (event) {
    var field = event.currentTarget.dataset.field
    var form = this.data.form
    if (field === 'height') {
      var h = Number(form.height)
      this.setData({ heightError: !isFinite(h) || h < 100 || h > 250 ? '请输入 100–250cm 的有效身高' : '' })
    } else if (field === 'weight') {
      var w = Number(form.weight)
      this.setData({ weightError: !isFinite(w) || w < 30 || w > 350 ? '请输入 30–350kg 的有效体重' : '' })
    }
  },

  onNext: function () {
    if (this.data.currentStep === 0) {
      var safetyError = validateSafetySelection(this.data)
      this.setData({ screeningError: safetyError })
      if (safetyError) return
      if (!this.validateHeightWeightFields(this.data.form)) return
    }
    var result = validateAssessmentForm(this.data.form)
    if (!result.valid) {
      wx.showToast({ title: result.message, icon: 'none' })
      return
    }
    wx.hideKeyboard()
    this.setData({ currentStep: Math.min(3, this.data.currentStep + 1) })
  },

  onPrevious: function () {
    this.setData({ currentStep: Math.max(0, this.data.currentStep - 1) })
  },

  onSafetySelect: function (event) {
    var field = event.currentTarget.dataset.field, value = event.currentTarget.dataset.value
    if (field === 'screeningAge' && ['adult', 'outside'].indexOf(value) === -1) return
    if (field === 'screeningRisk' && ['clear', 'restricted'].indexOf(value) === -1) return
    if (['screeningAge', 'screeningRisk'].indexOf(field) === -1) return
    var patch = { screeningError: '' }; patch[field] = value; this.setData(patch)
    if (this.data.screeningAge === 'outside' || this.data.screeningRisk === 'restricted') this.setData({ screeningError: validateSafetySelection(this.data) })
  },

  onSelectOption: function (event) {
    var field = event.currentTarget.dataset.field
    var value = event.currentTarget.dataset.value
    var numericFields = ['durationMinutes', 'daysPerWeek']
    var patch = {}
    if (field === 'trainingMode') {
      patch['form.trainingMode'] = value
      if (value === 'push_pull_legs') {
        patch['form.daysPerWeek'] = 3
        patch.trainingDays = [3]
      } else {
        patch.trainingDays = [2, 3, 4]
      }
    } else {
      patch['form.' + field] = numericFields.indexOf(field) !== -1 ? Number(value) : value
    }
    this.setData(patch)
  },

  onPostureChange: function (event) {
    var postureIssues = event.detail.value
    this.setData({
      'form.postureIssues': postureIssues,
      postureOptions: buildPostureOptions(postureIssues)
    })
  },

  onReset: function () {
    var page = this
    wx.showModal({
      title: '清空并恢复示例数据？',
      content: '当前已填写的身高、体重与体态选择都会重置为示例值，确定继续吗？',
      confirmText: '恢复示例',
      cancelText: '先不恢复',
      success: function (res) {
        if (!res.confirm) return
        page.setData({
          screeningAge: '', screeningRisk: '', screeningError: '', heightError: '', weightError: '',
          currentStep: 0,
          form: copyDefaultForm(),
          trainingDays: [2, 3, 4],
          postureOptions: buildPostureOptions([])
        })
      }
    })
  },

  onSubmit: function () {
    if (this.data.submitting) return
    var safetyError = validateSafetySelection(this.data)
    if (safetyError) { this.setData({ currentStep: 0, screeningError: safetyError }); return }

    var validation = validateAssessmentForm(this.data.form)
    if (!validation.valid) {
      this.validateHeightWeightFields(this.data.form)
      wx.showToast({ title: validation.message, icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    try {
      var profile = validation.profile
      var plan = getFitnessEngine().generatePersonalizedPlan(profile)
      plan.planId = 'plan_' + Date.now()
      var profileSync = require('../../../utils/profile-sync')

      if (!profileSync.saveLocal(profile, plan)) {
        wx.showToast({ title: '本地缓存写入失败，请重试', icon: 'none' })
        return
      }

      wx.showToast({ title: '四周计划已生成', icon: 'success' })
      require('../../../utils/tab-router').open(1, wx)
      profileSync.syncNow()
    } catch (error) {
      console.warn('[assessment] 生成计划失败', error)
      wx.showToast({ title: error.message || '计划生成失败', icon: 'none' })
    } finally {
      this.setData({ submitting: false })
    }
  }
})
