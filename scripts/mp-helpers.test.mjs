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

function parseBillingReturnSearch(search) {
  const raw = search.startsWith('?') ? search.slice(1) : search
  const fixed = raw
    .replace(/\?preapproval_id=/gi, '&preapproval_id=')
    .replace(/\?preapprovalId=/gi, '&preapprovalId=')
  const params = new URLSearchParams(fixed)
  const billing = params.get('billing')
  const preapprovalId =
    params.get('preapproval_id') ||
    params.get('preapprovalId') ||
    (billing?.includes('preapproval_id=')
      ? billing.split(/preapproval_id=/i)[1]?.split('&')[0] ?? null
      : null)
  const isReturn =
    billing === 'return' ||
    Boolean(billing?.startsWith('return')) ||
    Boolean(preapprovalId)
  return { isReturn, preapprovalId: preapprovalId?.trim() || null }
}

const broken = parseBillingReturnSearch(
  '?billing=return?preapproval_id=3477a78f380d46898bbd0ad1c827aa09',
)
assertEqual(broken.isReturn, true, 'broken return detects')
assertEqual(broken.preapprovalId, '3477a78f380d46898bbd0ad1c827aa09', 'broken return id')

console.log('mp-helpers.test: ok')
