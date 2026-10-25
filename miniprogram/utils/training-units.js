const repsOptions = ['未注明，先保留原口径', '每侧次数（左右相同）', '左右合计／完整动作次数']
const repsValues = ['unspecified', 'per_side', 'total']
function repsMeaning(ex) { return ex && repsValues.includes(ex.repsMeaning) ? ex.repsMeaning : 'unspecified' }
function repsLabel(ex) {
  return { unspecified: '次数口径未注明', per_side: '每侧次数（左右相同）', total: '左右合计／完整动作次数' }[repsMeaning(ex)]
}
// Missing legacy fields stay unknown; reading never rewrites or guesses their meaning.
function editorExercise(ex) { return { ...ex, repsIndex: repsValues.indexOf(repsMeaning(ex)) } }
module.exports = { repsOptions, repsValues, repsMeaning, repsLabel, editorExercise }
