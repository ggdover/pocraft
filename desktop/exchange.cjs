const { version } = require('../package.json')

function reserve(db, now) {
  const hour = Math.floor(now / 3600000)
  const result = db
    .prepare(
      `INSERT INTO state VALUES ('exchangeAfter',?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(value AS INTEGER)<=?`,
    )
    .run(String((hour + 1) * 3600000), now)
  if (!result.changes) {
    const until = db.prepare("SELECT value FROM state WHERE key='exchangeAfter'").get().value
    throw Error('Exchange paused until ' + new Date(+until).toLocaleString())
  }
  return (hour - 1) * 3600
}
function delay(headers, now) {
  const retry = headers.get('retry-after') || ''
  let until = /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry) || 0
  for (const [name, value] of headers) {
    if (!/^x-rate-limit-.*-state$/i.test(name)) continue
    for (const entry of value.split(',')) {
      const seconds = Number(entry.split(':')[2])
      if (seconds > 0) until = Math.max(until, now + seconds * 1000)
    }
  }
  return until
}
const scoutLeagues = new Set([
  'Standard',
  'Hardcore',
  'Conquerors of Wraeclast',
  'HC Conquerors of Wraeclast',
])

async function request(db, url, agent, key) {
  const response = await fetch(url, {
    redirect: 'error',
    headers: { 'User-Agent': agent },
    signal: AbortSignal.timeout(25000),
  })
  const until = delay(response.headers, Date.now())
  if (until)
    db.prepare(
      `INSERT INTO state VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value
    WHERE CAST(value AS INTEGER)<?`,
    ).run(key, String(until), until)
  if (!response.ok) throw Error('Exchange responded ' + response.status)
  return response.text()
}

async function scout(db, league) {
  if (!scoutLeagues.has(league)) throw Error('Choose a supported PoE2 Scout league.')
  const now = Date.now()
  const key = 'scoutAfter'
  const gate = db
    .prepare(
      `INSERT INTO state SELECT ?,? WHERE NOT EXISTS
    (SELECT 1 FROM state WHERE key=? AND CAST(value AS INTEGER)>?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(value AS INTEGER)<=?`,
    )
    .run('scout:' + league, String(now + 300000), key, now, now)
  if (!gate.changes) throw Error('Scout cooldown. Waiting to retry.')
  const url = 'https://api.poe2scout.com/poe2/Leagues/' + encodeURIComponent(league) + '/'
  const get = (path) => request(db, url + path, 'PoCraft/' + version + ' (desktop currency planner)', key)
  const summary = await get('ExchangeSnapshot')
  if (Number(db.prepare('SELECT value FROM state WHERE key=?').get(key)?.value) > Date.now())
    throw Error('Scout cooldown. Waiting to retry.')
  const pairs = await get('SnapshotPairs')
  return '{"summary":' + summary + ',"pairs":' + pairs + '}'
}

async function market(db, { client = '', contact = '', source = 'api', league = '' }) {
  if (source === 'scout') return scout(db, league)
  if (
    !/^[a-zA-Z0-9._-]{1,80}$/.test(client) ||
    !/^[\w.+@-]{3,120}$/.test(contact) ||
    typeof client !== 'string' ||
    typeof contact !== 'string'
  )
    throw Error('Check the developer ID and contact.')
  const hour = reserve(db, Date.now())
  return request(
    db,
    'https://web.poecdn.com/api/currency-exchange/poe2/' + hour,
    'OAuth ' + client + '/' + version + ' (contact: ' + contact + ')',
    'exchangeAfter',
  )
}
const permitted =
  /^https:\/\/(?:poe2db\.tw\/us\/(?:Time-Lost_)?[A-Za-z0-9_]{1,90}(?:#ModifiersCalc)?|poe\.ninja\/poe2\/economy(?:\/[a-z0-9]{1,70}\/currency)?|poe2scout\.com\/(?:poe2\/(?:standard|hardcore|conquerors|conquerorshc)\/economy\/currencies\/currency)?|web\.poecdn\.com\/api\/currency-exchange\/poe2\/\d{10})$/
module.exports = { market, permitted, delay, reserve }
