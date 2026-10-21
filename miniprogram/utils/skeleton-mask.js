// One viewport-sized overlay masks one shared CSS light band to real placeholders.
// No remote assets, personal information or frame-by-frame JS animation.
function buildMask(rects, width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return ''
  const shapes = (Array.isArray(rects) ? rects : []).filter(rect => rect &&
    [rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) &&
    rect.width > 0 && rect.height > 0 && rect.top < height && rect.top + rect.height > 0 &&
    rect.left < width && rect.left + rect.width > 0).slice(0, 32).map(rect => {
    const w = Math.min(rect.width, width * 2), h = Math.min(rect.height, height * 2)
    const radius = rect.dataset && rect.dataset.shape === 'avatar' ? Math.min(w,h)/2 : parseFloat(rect['border-radius'] || rect.borderRadius) || 16
    const n = value => Math.round(value * 10) / 10
    return '<rect x="' + n(rect.left) + '" y="' + n(rect.top) + '" width="' + n(w) + '" height="' + n(h) + '" rx="' + n(Math.min(radius,w/2,h/2)) + '" fill="white"/>'
  })
  if (!shapes.length) return ''
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(width) + '" height="' + Math.round(height) + '" viewBox="0 0 ' + Math.round(width) + ' ' + Math.round(height) + '">' + shapes.join('') + '</svg>'
  const url = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")'
  return 'mask-image:' + url + ';-webkit-mask-image:' + url + ';'
}
module.exports = { buildMask }
