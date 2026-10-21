Component({
  properties: {
    match: { type: Object, value: null },
    confidenceText: { type: String, value: '' },
    photoSize: { type: String, value: '' },
    photoPath: { type: String, value: '' },
    busy: { type: Boolean, value: false },
    confirming: { type: Boolean, value: false },
    errorText: { type: String, value: '' }
  },
  data: { expanded: false, photoUnavailable: false },
  observers: {
    match: function () { this.setData({ expanded: false }) },
    photoPath: function () { this.setData({ photoUnavailable: false }) }
  },
  methods: {
    onPhotoError: function () { this.setData({ photoUnavailable: true }) },
    onToggleDetails: function () { this.setData({ expanded: !this.data.expanded }) },
    onConfirm: function () {
      if (!this.data.busy && !this.data.confirming) this.triggerEvent('confirm')
    },
    onReject: function () {
      if (!this.data.busy && !this.data.confirming) this.triggerEvent('reject')
    }
  }
})
