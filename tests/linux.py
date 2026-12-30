"""Launch the actual GTK host with an isolated state directory and exercise its JS bridge."""
import json
import os
import sqlite3
import sys
import tempfile
from pathlib import Path

temp = tempfile.TemporaryDirectory()
for key in ["XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_CONFIG_HOME"]:
    os.environ[key] = temp.name + "/" + key
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from desktop import linux as app
# Keep the regular UI test offline even on machines with working networking.
app.market = lambda path, settings: json.dumps(dict(summary={}, pairs=[]))

# Capture the URLs passed to the OS without opening any real trade searches.
trade_links = []
app.Gtk.show_uri_on_window = lambda window, uri, when: trade_links.append(uri)

state = {"success":False}
def check():
    def on_result(web, task, _data):
        value = web.evaluate_javascript_finish(task)
        if value.to_boolean():
            state["success"] = True
            app.Gtk.main_quit()
    app.view.evaluate_javascript("""
      (() => {
        if (!window.sequenceChecked) {
            const modes = document.querySelectorAll('.searchModes button')
            if (!modes.length) return false
            if (!document.querySelector('.deep')) {
                modes[1].click()
                return false
            }
            if (!document.querySelector('.runCard')) return false
            window.sequenceChecked = true
            modes[0].click()
            return false
        }
        if (window.attemptedSave) {
          if (!window.editedTiers) {
            if (!document.body.innerText.includes('Plan saved locally')) return false
            window.editedTiers = 0
          }
          const families = ['ColdResistance', 'LightningResistance']
          const steps = families.flatMap(family => [
            '[data-family="' + family + '"]', '#tiers-' + family + ' .tierChoice[data-rank="3"]'
          ])
          if (window.editedTiers < steps.length) {
            const button = document.querySelector(steps[window.editedTiers])
            if (!button || button.disabled) return false
            window.editedTiers++
            button.click()
            return false
          }
          const left = document.querySelector('aside .shelf').getBoundingClientRect()
          const center = document.querySelector('.choices').getBoundingClientRect()
          const editor = document.querySelector('.finals .builder').getBoundingClientRect()
          return left.top === center.top && left.bottom === center.bottom &&
            left.right <= center.left && center.right <= editor.left &&
            document.querySelectorAll('.finalCard').length === 0 &&
            families.every(family => {
              const tiers = document.getElementById('tiers-' + family)
              return tiers && Array.from(tiers.querySelectorAll('.tierChoice.included'),n=>n.dataset.rank).join() === '1,2,3' &&
                tiers.querySelector('.tierChoice[aria-pressed=true]')?.dataset.rank === '3'
            }) &&
            document.querySelector('.poolHeading.Suffix span').textContent === '3 / 3' &&
            document.querySelector('[data-family="ChaosResistance"]').disabled &&
            Number(document.querySelector('.methods .count')?.textContent) > 100 &&
            Number(document.querySelector('.attemptsGlance b')?.textContent.replaceAll(',','')) > 1
        }
        const option = document.querySelector('.choice[aria-label="Greater Essence of the Body"]')
        if (option?.querySelector('.pending')?.textContent !== '—') return false
        const [leftEdge, rightEdge] = document.querySelectorAll('[role="separator"]')
        const bases = document.querySelector('aside').getBoundingClientRect()
        const picker = document.querySelector('.finals').getBoundingClientRect()
        const grip = edge => {
            const rect = edge.getBoundingClientRect()
            return rect.left + rect.width / 2
        }
        if (!leftEdge || !rightEdge || grip(leftEdge) !== bases.right || grip(rightEdge) !== picker.left) return false
        if (!window.initialWidths) {
            window.initialWidths = [bases.width, picker.width]
            leftEdge.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))
            return false
        }
        if (!window.checkedWidths) {
            if (bases.width !== window.initialWidths[0] + 10 || picker.width !== window.initialWidths[1]) return false
            window.checkedWidths = true
            rightEdge.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))
            return false
        }
        if (bases.width !== window.initialWidths[0]) return false
        if (document.querySelectorAll('.lockedMod').length !== 2) return false
        if (document.querySelector('.find')) return false
        if (document.querySelectorAll('.lockedMod .goalLine:disabled').length !== 2) return false
        if (document.querySelectorAll('.modOption.fromBase:disabled').length !== 2) return false
        if (!document.querySelector('[data-family="FireResistance"]:disabled')?.textContent.includes('34%')) return false
        if (!document.querySelector('[data-family="MovementVelocity"]:disabled')?.textContent.includes('30%')) return false
        if (!document.querySelector('.wanted .goalMin')?.textContent.includes('100')) return false
        if (document.querySelector('.wanted .goalTier')?.textContent !== 'T3+') return false
        if (document.querySelector('.modPool select, .modifierFields select, [data-family="AnyT1Resistance"], [data-family="AnyT1Attribute"]')) return false
        if (option.querySelector('.attemptsGlance b')?.textContent !== '1') return false
        const craft = option.closest('.craft')
        const costs = craft.querySelectorAll('.averageGlance td')
        if (costs.length !== 6 || !Array.from(costs).every(cell => cell.textContent === '—')) return false
        if (!craft.querySelector('.costPanel')) { craft.querySelector('.costToggle').click(); return false }
        if (craft.querySelector('.costEquation strong')?.textContent !== '—') return false
        if (craft.querySelector('.costPanel tbody td:nth-child(3)')?.textContent !== '1') return false
        if (craft.querySelector('.averageMetric strong')?.textContent !== '—') return false
        if (craft.querySelector('.trialLine strong')?.textContent !== '100%') return false
        if (!window.checkedTrade) {
            window.checkedTrade = true
            document.querySelector('.baseCard .jump').click()
            document.querySelector('.targetActions .tradeResult').click()
            return false
        }
        if (!window.checkedHelp) {
            const info = craft.querySelector('.averageMetric .metricInfo')
            if (info.getAttribute('aria-pressed') !== 'true') { info.click(); return false }
            if (!document.querySelector('.metricTip')?.innerText.includes('first base')) return false
            window.checkedHelp = true
            info.click()
            return false
        }
        const selected = document.querySelector('aside .base.selected')
        if (selected?.querySelector('.modTier')?.textContent !== 'P2') return false
        if (selected.querySelector('.itemLevel')?.textContent !== 'Item Level: 82') return false
        if (selected.querySelector('.rollRange')?.getClientRects().length) return false
        if (selected.querySelector('.rollRange')?.textContent !== '(31–35)') return false
        if (!Array.from(document.images).every(image => image.complete && image.naturalWidth)) return false
        if (!Array.from(document.fonts).some(font => font.family.includes('SmallCaps') && font.status === 'loaded')) return false
        if (!document.querySelector('dialog')) { option.click(); return false }
        const finished = document.querySelector('dialog .finishedItem')
        if (finished.querySelectorAll('.explicitLine').length !== 3) return false
        if (finished.querySelector('.added .modTier')?.textContent !== 'P3') return false
        if (finished.querySelector('.added .tierLabel')?.textContent !== 'T3') return false
        if (finished.querySelector('.added .rollRange')?.textContent !== '(100–119)') return false
        const save = Array.from(document.querySelectorAll('dialog button')).find(node => node.innerText.includes('Save plan'))
        if (!save || save.disabled) return false
        window.attemptedSave = true
        save.click()
        return false
      })()
    """, -1, None, None, None, on_result, None)
    return True

app.GLib.timeout_add(350, check)
app.GLib.timeout_add_seconds(28, app.Gtk.main_quit)
app.run()
from urllib.parse import urlparse, parse_qs, unquote
assert len(trade_links)==2, trade_links
for url in trade_links:
    parsed = urlparse(url)
    assert unquote(parsed.path) == '/trade2/search/poe2/Conquerors of Wraeclast'
    assert json.loads(parse_qs(parsed.query)['q'][0])['query']['status']['option'] == 'securable'
print("Native base and finished-item searches use Conquerors and Instant Buyout")
assert state["success"], "Linux host did not load, calculate and save the sample"
with sqlite3.connect(app.storage / 'pocraft.sqlite') as db:
    assert 'Vaal Greaves' in db.execute("SELECT value FROM state WHERE key='plans'").fetchone()[0]
    assert 'Ruby Ring' in db.execute("SELECT value FROM state WHERE key='bases'").fetchone()[0]
    current = json.loads(db.execute("SELECT value FROM state WHERE key='bases'").fetchone()[0])
    assert {w['family']:w['min'] for w in current['bases'][0]['target']} == {'IncreasedLife':100, 'ColdResistance':31, 'LightningResistance':31}
print("Native GTK/WebKit launch, background search, resizable columns, locked affixes, live crafting, pinned help and SQLite save passed")

# The native exchange gate survives a restart and obeys longer server cooldowns.
from desktop import exchange
from email.message import Message
path = os.path.join(temp.name, 'gate.sqlite')
with sqlite3.connect(path) as db:
    db.execute("CREATE TABLE state (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    assert exchange.reserve(db, 7210) == 3600
with sqlite3.connect(path) as db:
    try:
        exchange.reserve(db, 10799)
        raise AssertionError('Repeated request was allowed')
    except ValueError:
        pass
    assert exchange.reserve(db, 10800) == 7200
headers = Message()
headers['Retry-After'] = '800'
headers['X-Rate-Limit-IP-State'] = '1:60:500,8:3600:900'
assert exchange.delay(headers, 10) == 910
assert exchange.PERMITTED.fullmatch('https://poe2scout.com/poe2/conquerors/economy/currencies/currency')
assert not exchange.PERMITTED.fullmatch('https://poe2scout.com/other')
print('Linux exchange cooldown, SQLite and external link checks passed')

# Exercise the exact request and 429 handling without sending anything to GGG.
from unittest.mock import patch, MagicMock
response = MagicMock(status=429, headers={'Retry-After':'7200'})
with patch.object(exchange, 'build_opener') as make, patch.object(exchange.time,'time',return_value=14401):
    make.return_value.open.return_value = response
    try:
        exchange.market(path, {'client':'offline-test','contact':'test@example.invalid'})
        raise AssertionError('429 was accepted')
    except ValueError as exc:
        assert '429' in str(exc)
    request = make.return_value.open.call_args[0][0]
    assert request.full_url == 'https://web.poecdn.com/api/currency-exchange/poe2/10800'
    assert request.get_header('User-agent').startswith('OAuth offline-test/')
    assert not request.has_header('Authorization')
with sqlite3.connect(path) as db:
    assert int(db.execute("SELECT value FROM state WHERE key='exchangeAfter'").fetchone()[0]) >= 21601
print('Linux offline API request and rate-limit test passed')

# Scout reads only public pairs for the selected league. A second connection
# inherits the first one's cooldown, including a server-wide Retry-After.
scout = dict(source='scout', league='Conquerors of Wraeclast', client='unused', contact='unused')
with patch.object(exchange, 'build_opener') as make, patch.object(exchange.time,'time',return_value=20000):
    summary = MagicMock(status=200, headers={'X-Rate-Limit-IP-State':'1:60:0'})
    summary.read.return_value = b'{"Epoch":3600}'
    pairs = MagicMock(status=200, headers={})
    pairs.read.return_value = b'[]'
    make.return_value.open.side_effect = [summary, pairs, response]
    assert json.loads(exchange.market(path, scout)) == {'summary':{'Epoch':3600}, 'pairs':[]}
    for call, endpoint in zip(make.return_value.open.call_args_list, ['ExchangeSnapshot','SnapshotPairs']):
        req = call[0][0]
        assert req.full_url == 'https://api.poe2scout.com/poe2/Leagues/Conquerors%20of%20Wraeclast/'+endpoint
        assert 'unused' not in req.get_header('User-agent')
        assert req.get_header('User-agent').startswith('PoCraft/')
    for league, reason in [(scout['league'],'cooldown'), ('../Other','supported'), ('Standard','429'), ('Hardcore','cooldown')]:
        try:
            exchange.market(path, dict(scout,league=league))
            raise AssertionError('Unexpected Scout reply')
        except ValueError as exc:
            assert reason in str(exc)
    assert make.return_value.open.call_count == 3
assert exchange.PERMITTED.fullmatch('https://poe2db.tw/us/Boots_str#ModifiersCalc')
assert not exchange.PERMITTED.fullmatch('https://poe2db.tw/us/Boots_str#untrusted')
print('Linux automatic pricing, league isolation and cooldown tests passed')
