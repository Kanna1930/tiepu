Component({
  properties: {
    steps: { type: Array, value: [] },
    diagram: { type: Object, value: null },
    selectedIndex: { type: Number, value: 0 }
  },
  data: { activeIndex: 0, activeStep: null, activePart: '', expanded: true, locating: false, diagramFailed: false, scrollTarget: 'teaching-step-0' },
  observers: {
    'steps, selectedIndex': function (steps, selected) {
      var index = Math.max(0, Math.min(Number(selected) || 0, Math.max(0, steps.length - 1)))
      this.setData({ activeIndex: index, activeStep: steps[index] || null, activePart: steps[index] && steps[index].part || '', scrollTarget: 'teaching-step-' + index })
    },
    'diagram': function () { this.setData({ diagramFailed: false }) }
  },
  lifetimes: {
    detached: function () { clearTimeout(this._locateTimer) }
  },
  methods: {
    select: function (index) {
      if (!Number.isInteger(index) || !this.data.steps[index]) return
      var step = this.data.steps[index]
      this.setData({ activeIndex: index, activeStep: step, activePart: step.part || '', expanded: true, scrollTarget: 'teaching-step-' + index })
      this.triggerEvent('select', { index: index })
      this.locate()
    },
    onStepTap: function (event) { this.select(Number(event.currentTarget.dataset.index)) },
    onPartTap: function (event) {
      var parts = this.data.diagram && this.data.diagram.parts || []
      var part = parts.filter(function (item) { return item.id === event.currentTarget.dataset.part })[0]
      if (part) this.select(part.stepIndex)
    },
    onToggle: function () { this.setData({ expanded: !this.data.expanded }) },
    onLocate: function () { this.locate() },
    locate: function () {
      clearTimeout(this._locateTimer)
      if (!this.data.diagram || !this.data.activePart || this.data.diagramFailed) {
        this.setData({ locating: false }); return
      }
      var component = this
      this.setData({ locating: true })
      this._locateTimer = setTimeout(function () { component.setData({ locating: false }) }, 3000)
    },
    onDiagramError: function () {
      clearTimeout(this._locateTimer)
      this.setData({ diagramFailed: true, locating: false })
    }
  }
})
