"""Desktop exchange retrieval with persistent provider cooldowns."""
from email.utils import parsedate_to_datetime
import re
import gzip
import sqlite3
import time
from urllib.request import build_opener, Request, HTTPRedirectHandler
from urllib.error import HTTPError
from urllib.parse import quote

PERMITTED = re.compile(r'https://(?:poe2db\.tw/us/(?:Time-Lost_)?[A-Za-z0-9_]{1,90}(?:#ModifiersCalc)?|poe\.ninja/poe2/economy(?:/[a-z0-9]{1,70}/currency)?|poe2scout\.com/(?:poe2/(?:standard|hardcore|conquerors|conquerorshc)/economy/currencies/currency)?|web\.poecdn\.com/api/currency-exchange/poe2/[0-9]{10})')

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None

def reserve(db, now):
    hour = int(now // 3600)
    with db:
        cursor = db.execute("""INSERT INTO state VALUES ('exchangeAfter',?)
            ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(value AS INTEGER)<=?""",
            ((hour+1)*3600, now))
        if not cursor.rowcount:
            until = db.execute("SELECT value FROM state WHERE key='exchangeAfter'").fetchone()[0]
            raise ValueError('Exchange paused until ' + time.ctime(float(until)))
    return (hour - 1) * 3600

def delay(headers, now):
    retry = headers.get('Retry-After', '')
    until = 0
    if retry.isdigit():
        until = now + int(retry)
    elif retry:
        try:
            until = parsedate_to_datetime(retry).timestamp()
        except (ValueError, TypeError, OverflowError):
            pass
    for name, value in headers.items():
        if re.fullmatch('x-rate-limit-.*-state', name, re.I):
            for entry in value.split(','):
                fields = entry.strip().split(':')
                if len(fields) == 3 and fields[2].isdigit() and int(fields[2]) > 0:
                    until = max(until, now + int(fields[2]))
    return int(until + .999)

SCOUT_LEAGUES = ('Standard', 'Hardcore', 'Conquerors of Wraeclast', 'HC Conquerors of Wraeclast')

def request(db, url, agent, key):
    req = Request(url, headers={"User-Agent":agent, "Accept-Encoding":"gzip"})
    try:
        response = build_opener(NoRedirect()).open(req, timeout=25)
    except HTTPError as exc:
        response = exc
    with response:
        until = delay(response.headers, time.time())
        if until:
            with db:
                db.execute("""INSERT INTO state VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value
                    WHERE CAST(value AS INTEGER)<?""", (key, until, until))
        if response.status != 200:
            raise ValueError(f'Exchange responded {response.status}')
        body = gzip.GzipFile(fileobj=response) if response.headers.get('Content-Encoding') == 'gzip' else response
        return body.read(48_000_000).decode("utf-8")

def scout(db, league):
    if league not in SCOUT_LEAGUES:
        raise ValueError('Choose a supported PoE2 Scout league.')
    now = time.time()
    with db:
        gate = db.execute("""INSERT INTO state SELECT ?,? WHERE NOT EXISTS
            (SELECT 1 FROM state WHERE key='scoutAfter' AND CAST(value AS INTEGER)>?)
            ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(value AS INTEGER)<=?""",
            ('scout:'+league, int(now)+300, now, now))
        if not gate.rowcount:
            raise ValueError('Scout cooldown. Waiting to retry.')
    url = 'https://api.poe2scout.com/poe2/Leagues/' + quote(league) + '/'
    def get(path):
        return request(db, url+path, 'PoCraft/0.19.0 (desktop currency planner)', 'scoutAfter')
    summary = get('ExchangeSnapshot')
    if db.execute("SELECT 1 FROM state WHERE key='scoutAfter' AND CAST(value AS INTEGER)>?",(time.time(),)).fetchone():
        raise ValueError('Scout cooldown. Waiting to retry.')
    return '{"summary":'+summary+',"pairs":'+get('SnapshotPairs')+'}'

def market(path, settings):
    db = sqlite3.connect(path)
    try:
        if settings.get('source') == 'scout':
            return scout(db, settings['league'])
        client, contact = settings["client"], settings["contact"]
        if not (re.fullmatch(r"[a-zA-Z0-9._-]{1,80}", client) and re.fullmatch(r"[\w.+@-]{3,120}", contact, re.ASCII)):
            raise ValueError("Check the developer ID and contact.")
        hour = reserve(db, time.time())
        return request(db, f"https://web.poecdn.com/api/currency-exchange/poe2/{hour}",
                       f"OAuth {client}/0.19.0 (contact: {contact})", 'exchangeAfter')
    finally:
        db.close()
