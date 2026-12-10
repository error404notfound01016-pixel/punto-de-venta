function mapMpStatus(raw) {
  const status = String(raw ?? '').toLowerCase()
  if (status === 'authorized' || status === 'active') return 'authorized'
  if (status === 'paused') return 'paused'
  if (status === 'cancelled' || status === 'canceled') return 'cancelled'
  return 'pending'
}

function eventIdForWebhook(input) {
  return [input.topic, input.action ?? '', input.id != null ? String(input.id) : '', input.dataId != null ? String(input.dataId) : '']
    .filter(Boolean)
    .join(':')
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}

assertEqual(mapMpStatus('authorized'), 'authorized', 'authorized')
assertEqual(mapMpStatus('ACTIVE'), 'authorized', 'active')
assertEqual(mapMpStatus('paused'), 'paused', 'paused')
assertEqual(mapMpStatus('canceled'), 'cancelled', 'canceled')
assertEqual(mapMpStatus('pending'), 'pending', 'pending')
assertEqual(
  eventIdForWebhook({ topic: 'subscription_preapproval', id: 1, dataId: 'abc' }),
  'subscription_preapproval:1:abc',
  'event id',
)

console.log('mp-helpers.test: ok')
