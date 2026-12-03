var library = require('./exercise-library')
var storage = require('./storage')
var KEY = 'PUBLIC_ATLAS_WATCHED_V2'
var groups = require('../data/atlas-filters').categories
var purchased = require('./purchased-media')
var VIDEO_KEY = 'PUBLIC_TEACHING_WATCHED_V1'
function watchedIds() { var value = storage.safeGet(KEY, []); return Array.isArray(value) ? value.filter(function (id, i) {
  return /^ax_[0-9]+$/.test(id) && !!library.find(id) && value.indexOf(id) === i
}) : [] }
function lessons() { var watched = watchedIds(); return library.list().map(function (item) {
  return Object.assign({}, item, { title: item.name, group: groups.filter(function (x) { return x.id === item.categoryId })[0].name, watched: watched.indexOf(item.id) !== -1 })
}) }
function categories() { var rows = library.list(); return groups.map(function (group) {
  return Object.assign({}, group, { count: rows.filter(function (x) { return group.id === 'all' || x.categoryId === group.id }).length })
}) }
function markWatched(id) { var key = library.canonical(id); if (!key) return false; var ids = watchedIds(); if (ids.indexOf(key) === -1) ids.push(key); return storage.safeSet(KEY, ids) }
function playerUrl(id) { var key = library.canonical(id); return key ? '/pkg-learn/pages/exercise/exercise?id=' + encodeURIComponent(key) : '' }
function watchedVideos() { var saved = storage.safeGet(VIDEO_KEY, []); return Array.isArray(saved) ? saved.filter(function (id, i) { return !!purchased.video(id) && saved.indexOf(id) === i }) : [] }
function videoLessons() { var watched = watchedVideos(); return purchased.videos().map(function (item) { var seconds = Math.round(item.durationSeconds || 0); return { id: item.id, title: item.title, categoryId: item.categoryId, group: item.group, equipmentLabel: '教学视频', posterPath: '/pkg-learn/images/video-posters/' + item.id + '.jpg', durationLabel: Math.floor(seconds / 60) + ':' + ('0' + seconds % 60).slice(-2), watched: watched.indexOf(item.id) !== -1 } }) }
function videoCategories() { var result = [{ id: 'all', name: '全部', count: purchased.videos().length }]; purchased.videos().forEach(function (item) { var group = result.filter(function (row) { return row.id === item.categoryId })[0]; if (!group) { group = { id: item.categoryId, name: item.group, count: 0 }; result.push(group) }; group.count++ }); return result }
function markVideoWatched(id) { if (!purchased.video(id)) return false; var saved = watchedVideos(); if (saved.indexOf(id) === -1) saved.push(id); return storage.safeSet(VIDEO_KEY, saved) }
function videoUrl(id) { return purchased.video(id) ? '/pkg-learn/pages/video/video?id=' + encodeURIComponent(id) : '' }
module.exports = { watchedIds: watchedIds, lessons: lessons, categories: categories, markWatched: markWatched, playerUrl: playerUrl }
module.exports.videoLessons = videoLessons; module.exports.videoCategories = videoCategories; module.exports.markVideoWatched = markVideoWatched; module.exports.watchedVideos = watchedVideos; module.exports.videoUrl = videoUrl
