const { setState } = require('../../utils/training-progress')
Component({
  properties: {
    completedSets: { type: Number, value: 0 }, totalSets: { type: Number, value: 1 },
    checkedSets: { type: Array, value: [] }, setDescription: { type: String, value: '' },
    resting: { type: Boolean, value: false }, activeRest: { type: Boolean, value: false },
    remaining: { type: Number, value: 0 }, totalSeconds: { type: Number, value: 60 },
    feedback: { type: Object, value: null }, pulseKey: { type: Number, value: 0 }
  },
  data: { currentSet: 1, complete: false, restPercent: 0, setItems: [] },
  observers: {
    'completedSets, totalSets': function (done, total) {
      this.updateSets(done, total, this.data.checkedSets)
    },
    checkedSets: function (checked) {
      this.updateSets(this.data.completedSets, this.data.totalSets, checked)
    },
    'remaining, totalSeconds': function (remaining, total) {
      this.setData({ restPercent: total > 0 ? Math.min(100, Math.max(0, remaining / total * 100)) : 0 })
    }
  },
  methods: {
    updateSets: function (done, total, checked) {
      const state = setState(Array.isArray(checked) && checked.length ? checked : done, total)
      this.setData({ currentSet: state.nextSetIndex === -1 ? state.total : state.nextSetIndex + 1,
        complete: state.nextSetIndex === -1,
        setItems: state.checkedSets.map((checked, index) => ({ index, number: index + 1, checked })) })
    },
    onToggle: function (event) {
      const index = Number(event.currentTarget.dataset.index)
      const item = this.data.setItems[index]
      if (!item || this.data.resting && !item.checked) return
      this.triggerEvent('toggle', { setIndex: index })
    },
    onComplete: function () {
      if (this.data.resting || this.data.complete) return
      this.triggerEvent('complete')
    }
  }
})
