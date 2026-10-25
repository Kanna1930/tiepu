const journal = require('../../utils/training-store')
const plans = require('../../utils/training-plan')
require('../../utils/tab-panel-definition').register('advanced', typeof Page === 'function' ? Page : null, {
  data: { activeWorkout: null, nextTitle: '', nextLocation: null, routines: [], recent: [], errorText: '' },
  onShow() {
    try {
      const location = plans.nextLocation(), spec = location && plans.fromPlan(location.weekIndex, location.sessionIndex)
      this.setData({ activeWorkout: journal.active(), nextLocation: location, nextTitle: spec ? spec.title : '',
        routines: journal.read().routines, recent: journal.finished().slice(0, 3).map(item => ({ id: item.id, title: item.title, ...journal.summary(item) })), errorText: '' })
    } catch (error) { this.setData({ activeWorkout: null, nextLocation: null, nextTitle: '', routines: [], recent: [], errorText: error.message }) }
  },
  onResume() { wx.navigateTo({ url: '/pages/workout/workout?id=' + this.data.activeWorkout.id }) },
  onNext() { const loc = this.data.nextLocation; if (loc) wx.navigateTo({ url: '/pages/workout/workout?week=' + loc.weekIndex + '&session=' + loc.sessionIndex }) },
  onCreate() { wx.navigateTo({ url: '/pages/routine/routine' }) },
  onTemplate() { wx.navigateTo({ url: '/pages/routine/routine?templates=1' }) },
  onRoutine(event) { wx.navigateTo({ url: '/pages/workout/workout?routine=' + event.currentTarget.dataset.id }) },
  onEdit(event) { wx.navigateTo({ url: '/pages/routine/routine?id=' + event.currentTarget.dataset.id }) },
  onHistory() { wx.navigateTo({ url: '/pages/history/history' }) },
  onOpen(event) { wx.navigateTo({ url: '/pages/workout/workout?id=' + event.currentTarget.dataset.id }) },
  onPlan() { require('../../utils/tab-router').open(1, wx) },
  onTools() { wx.navigateTo({ url: '/pages/training-tools/training-tools' }) }
})
