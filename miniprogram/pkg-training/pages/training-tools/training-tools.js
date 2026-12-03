const { plateMath } = require('../../../utils/training-insights')
const storage = require('../../../utils/storage')
const PREF_KEY = 'PLATE_CALC_PREF_V1'
function defaultInventory() { return [25, 20, 15, 10, 5, 2.5, 1.25, .5].map(weight => ({ weight, pairs: 2 })) }
Page({
  data: { totalWeight: '60', barWeight: '20', barPresets: [20, 15, 10], result: null, errorText: '', inventory: defaultInventory() },
  onLoad(options = {}) {
    require('../../../utils/experience-mode').applyPage(this)
    const saved = storage.safeGet(PREF_KEY, null)
    const weightArg = options.weight && Number.isFinite(Number(options.weight)) && Number(options.weight) > 0 ? String(options.weight) : ''
    if (saved || weightArg) {
      this.setData({
        totalWeight: weightArg || (saved && saved.totalWeight) || '60',
        barWeight: (saved && saved.barWeight) || '20',
        inventory: saved && Array.isArray(saved.inventory) && saved.inventory.length === 8 ? saved.inventory : defaultInventory()
      })
    }
  },
  savePrefs(data = this.data) {
    storage.safeSet(PREF_KEY, { totalWeight: data.totalWeight, barWeight: data.barWeight, inventory: data.inventory })
  },
  onBarPreset(event) {
    const barWeight = String(event.currentTarget.dataset.weight || '20')
    this.setData({ barWeight, result: null, errorText: '' })
    this.savePrefs({ ...this.data, barWeight })
  },
  onField(event) {
    this.setData({ [event.currentTarget.dataset.field]: event.detail.value, result: null, errorText: '' })
    this.savePrefs()
  },
  onPairs(event) {
    this.setData({ ['inventory[' + event.currentTarget.dataset.index + '].pairs']: event.detail.value, result: null, errorText: '' })
    this.savePrefs()
  },
  onCalculate() {
    try {
      this.savePrefs()
      this.setData({ result: plateMath(this.data.totalWeight, this.data.barWeight, this.data.inventory), errorText: '' })
    } catch (error) { this.setData({ errorText: error.message, result: null }) }
  }
})
