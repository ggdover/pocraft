"""Launch the actual GTK host with an isolated state directory and exercise its JS bridge."""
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

state = {"success":False}
def check():
    def on_result(web, task, _data):
        value = web.evaluate_javascript_finish(task)
        if value.to_boolean():
            state["success"] = True
            app.Gtk.main_quit()
    app.view.evaluate_javascript("""
      (() => {
        if (window.attemptedSave) return document.body.innerText.includes('Plan saved locally')
        const option = document.querySelector('.choice[aria-label="Greater Essence of the Body"]')
        if (!option || !option.innerText.includes('Set prices')) return false
        if (option.querySelectorAll('.explicitLine').length !== 3) return false
        if (option.querySelector('.added .modTier')?.textContent !== 'P3') return false
        if (option.querySelector('.added .tierLabel')?.textContent !== 'T3') return false
        if (option.querySelector('.attemptsGlance b')?.textContent !== '1') return false
        if (getComputedStyle(option.querySelector('.added .modText')).color !== getComputedStyle(document.querySelector('.newLegend')).color) return false
        if (option.querySelector('.added .rollRange')?.textContent !== '(100–119)') return false
        const craft = option.closest('.craft')
        if (!craft.querySelector('.costPanel')) { craft.querySelector('.costToggle').click(); return false }
        if (craft.querySelector('.costEquation strong')?.textContent !== '—') return false
        if (craft.querySelector('tbody td:nth-child(3)')?.textContent !== '1') return false
        if (craft.querySelector('.averageMetric strong')?.textContent !== '—') return false
        if (craft.querySelector('.trialLine strong')?.textContent !== '100%') return false
        if (!window.checkedHelp) {
            const info = craft.querySelector('.averageMetric .metricInfo')
            if (info.getAttribute('aria-pressed') !== 'true') { info.click(); return false }
            if (!document.querySelector('.metricTip')?.innerText.includes('first base')) return false
            window.checkedHelp = true
            info.click()
            return false
        }
        const selected = document.querySelector('.base.selected')
        if (selected?.querySelector('.modTier')?.textContent !== 'P2') return false
        if (selected.querySelector('.itemLevel')?.textContent !== 'Item Level: 82') return false
        if (selected.querySelector('.rollRange')?.getClientRects().length) return false
        if (selected.querySelector('.rollRange')?.textContent !== '(31–35)') return false
        if (!Array.from(document.images).every(image => image.complete && image.naturalWidth)) return false
        if (!Array.from(document.fonts).some(font => font.family.includes('SmallCaps') && font.status === 'loaded')) return false
        if (!document.querySelector('dialog')) { option.click(); return false }
        const save = Array.from(document.querySelectorAll('dialog button')).find(node => node.innerText.includes('Save plan'))
        if (!save || save.disabled) return false
        window.attemptedSave = true
        save.click()
        return false
      })()
    """, -1, None, None, None, on_result, None)
    return True

app.GLib.timeout_add(350, check)
app.GLib.timeout_add_seconds(18, app.Gtk.main_quit)
app.run()
assert state["success"], "Linux host did not load, calculate and save the sample"
with sqlite3.connect(app.storage / 'pocraft.sqlite') as db:
    assert 'Vaal Greaves' in db.execute("SELECT value FROM state WHERE key='plans'").fetchone()[0]
    assert 'Ruby Ring' in db.execute("SELECT value FROM state WHERE key='bases'").fetchone()[0]
print("Native GTK/WebKit launch, item calculation, pinned help and SQLite save passed")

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
