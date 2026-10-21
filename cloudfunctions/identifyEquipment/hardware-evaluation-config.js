// Explicitly authorized comparison is complete. No token/key values are stored here.
// Closed by default; a future test needs separate authorization and a bounded gate.
module.exports = Object.freeze({
  enabled: false,
  expiresAt: 0,
  gateHash: '',
  samples: ['bench', 'lat'],
  reservedCostCny: 0,
  budgetCny: 5
})
