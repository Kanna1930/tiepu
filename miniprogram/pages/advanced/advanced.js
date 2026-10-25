const entry = require('../../utils/training-entry')
require('../../utils/tab-panel-definition').register('advanced', typeof Page === 'function' ? Page : null, {
  data: { activeWorkout: null, nextTitle: '', nextLocation: null, planComplete: false, routines: [], recent: [], errorText: '' },
  onShow() { this.refreshTrainingEntry() },
  refreshTrainingEntry() {
    try {
      this.setData(entry.read())
    } catch (error) { this.setData({ activeWorkout: null, nextLocation: null, nextTitle: '', planComplete: false, routines: [], recent: [], errorText: error.message }) }
  },
  onResume() { try { entry.openCurrent() } catch (error) { this.setData({ errorText: error.message }) } },
  onNext() { this.onResume() },
  onCreate() { wx.navigateTo({ url: '/pages/routine/routine' }) },
  onTemplate() { wx.navigateTo({ url: '/pages/routine/routine?templates=1' }) },
  onRoutine(event) { wx.navigateTo({ url: '/pages/workout/workout?routine=' + event.currentTarget.dataset.id }) },
  onEdit(event) { wx.navigateTo({ url: '/pages/routine/routine?id=' + event.currentTarget.dataset.id }) },
  onHistory() { wx.navigateTo({ url: '/pages/history/history' }) },
  onOpen(event) { wx.navigateTo({ url: '/pages/workout/workout?id=' + event.currentTarget.dataset.id }) },
  onPlan() { require('../../utils/tab-router').open(1, wx) },
  onTools() { wx.navigateTo({ url: '/pages/training-tools/training-tools' }) }
})
