Component({
  properties: { lessonTitle: { type: String, value: '' }, compact: { type: Boolean, value: false } },
  methods: { onOpen: function () { this.triggerEvent('open') } }
})
