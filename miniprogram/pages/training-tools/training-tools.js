const { plateMath } = require('../../utils/training-insights')
Page({
  data: { totalWeight: '60', barWeight: '20', result: null, errorText: '', inventory: [25, 20, 15, 10, 5, 2.5, 1.25, .5].map(weight => ({ weight, pairs: 2 })) },
  onLoad() { require('../../utils/experience-mode').applyPage(this) },
  onField(event) { this.setData({ [event.currentTarget.dataset.field]: event.detail.value, result: null, errorText: '' }) },
  onPairs(event) { this.setData({ ['inventory[' + event.currentTarget.dataset.index + '].pairs']: event.detail.value, result: null, errorText: '' }) },
  onCalculate() {
    try { this.setData({ result: plateMath(this.data.totalWeight, this.data.barWeight, this.data.inventory), errorText: '' }) }
    catch (error) { this.setData({ errorText: error.message, result: null }) }
  }
})
