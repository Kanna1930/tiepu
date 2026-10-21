Component({
  properties: { visible: { type: Boolean, value: false } },
  methods: {
    noop: function () {},
    onAgree: function (event) { this.triggerEvent('agree', { buttonId: event.currentTarget.id }) },
    onReject: function () { this.triggerEvent('reject') },
    onOpen: function () { this.triggerEvent('open') }
  }
})
