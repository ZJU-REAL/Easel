import test from 'node:test'
import assert from 'node:assert/strict'
import { readLocale, saveLocale, translate } from '../../web/frontend/src/lib/locale.ts'

test('Chinese default, English survives reload, Chinese can be restored', () => {
  const values = new Map()
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) }
  assert.equal(readLocale(storage), 'zh-CN')
  saveLocale(storage, 'en')
  assert.equal(readLocale(storage), 'en')
  saveLocale(storage, 'zh-CN')
  assert.equal(readLocale(storage), 'zh-CN')
})

test('interpolation leaves user content intact', () => {
  assert.equal(translate('en', '删除{0}', '设置 $& {1}'), 'Delete 设置 $& {1}')
  assert.equal(translate('zh-CN', '删除{0}', 'Settings'), '删除Settings')
})

test('blocked storage keeps Chinese available and reports failed persistence', () => {
  const storage = { getItem() { throw Error() }, setItem() { throw Error() } }
  assert.equal(readLocale(storage), 'zh-CN')
  assert.equal(saveLocale(storage, 'en'), false)
})

test('localized messages keep the same substitutions and contain English copy', async () => {
  const { english } = await import('../../web/frontend/src/lib/english.ts')
  const slots = text => (text.match(/\{\d+\}/g) ?? []).sort()
  for (const [source, target] of Object.entries(english)) {
    assert.ok(target.trim(), source)
    assert.doesNotMatch(target, /\p{Script=Han}/u)
    assert.deepEqual(slots(target), slots(source), source)
  }
})

test('collection failures, settings and navigation use English while unknown values pass through', () => {
  assert.equal(translate('en', '工作台'), 'Dashboard')
  assert.equal(translate('en', '设置'), 'Settings')
  assert.equal(translate('en', '数据源采集失败，请检查采集配置'), 'Collection failed. Check source settings.')
  assert.equal(translate('en', 'constructor'), 'constructor')
})

test('trend data stays intact even when a headline matches a translation key', async () => {
  const { parseTrends } = await import('../../web/frontend/src/lib/trendValidation.ts')
  const row = { platform: 'custom', label: '设置', items: [{ id: 'item', title: '工作台' }] }
  const [trend] = parseTrends({ version: 1, trends: [row] }).trends
  assert.equal(trend.items[0].title, '工作台')
  assert.equal(trend.label, '设置')
  assert.equal(trend.platform, 'custom')
})
