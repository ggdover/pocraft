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
async function market(db, { client, contact }) {
  if (
    !/^[a-zA-Z0-9._-]{1,80}$/.test(client) ||
    !/^[\w.+@-]{3,120}$/.test(contact) ||
    typeof client !== 'string' ||
    typeof contact !== 'string'
  )
    throw Error('Check the developer ID and contact.')
  const hour = reserve(db, Date.now())
  const response = await fetch('https://web.poecdn.com/api/currency-exchange/poe2/' + hour, {
    redirect: 'error',
    headers: { 'User-Agent': 'OAuth ' + client + '/' + version + ' (contact: ' + contact + ')' },
    signal: AbortSignal.timeout(20000),
  })
  const until = delay(response.headers, Date.now())
  if (until)
    db.prepare("UPDATE state SET value=? WHERE key='exchangeAfter' AND CAST(value AS INTEGER)<?").run(
      String(until),
      until,
    )
  if (!response.ok) throw Error('Exchange responded ' + response.status)
  return response.text()
}
const permitted =
  /^https:\/\/(?:poe\.ninja\/poe2\/economy(?:\/[a-z0-9]{1,70}\/currency)?|poe2scout\.com\/(?:poe2\/(?:standard|conquerors)\/economy\/currencies\/currency)?|web\.poecdn\.com\/api\/currency-exchange\/poe2\/\d{10})$/
module.exports = { market, permitted, delay, reserve }
