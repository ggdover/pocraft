"""One public GGG digest request per UTC hour, across restarts and leagues."""
from email.utils import parsedate_to_datetime
import re
import sqlite3
import time
from urllib.request import build_opener, Request, HTTPRedirectHandler
from urllib.error import HTTPError

PERMITTED = re.compile(r'https://(?:poe\.ninja/poe2/economy(?:/[a-z0-9]{1,70}/currency)?|poe2scout\.com/(?:poe2/(?:standard|conquerors)/economy/currencies/currency)?|web\.poecdn\.com/api/currency-exchange/poe2/[0-9]{10})')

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
                if len(fields) == 3 and fields[2].isdigit():
                    until = max(until, now + int(fields[2]))
    return int(until + .999)

def market(path, settings):
    client, contact = settings["client"], settings["contact"]
    if not (re.fullmatch(r"[a-zA-Z0-9._-]{1,80}", client) and re.fullmatch(r"[\w.+@-]{3,120}", contact, re.ASCII)):
        raise ValueError("Check the developer ID and contact.")
    db = sqlite3.connect(path)
    try:
        hour = reserve(db, time.time())
        req = Request(f"https://web.poecdn.com/api/currency-exchange/poe2/{hour}",
                      headers={"User-Agent":f"OAuth {client}/0.11.0 (contact: {contact})"})
        try:
            response = build_opener(NoRedirect()).open(req, timeout=20)
        except HTTPError as exc:
            response = exc
        with response:
            until = delay(response.headers, time.time())
            with db:
                db.execute("UPDATE state SET value=? WHERE key='exchangeAfter' AND CAST(value AS INTEGER)<?", (until,until))
            if response.status != 200:
                raise ValueError(f'Exchange responded {response.status}')
            return response.read(48_000_000).decode("utf-8")
    finally:
        db.close()
