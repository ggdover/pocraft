#!/usr/bin/env python3
"""Small Linux webview host. All planner logic lives in the shared React build."""
import json
from pathlib import Path
import re
import sqlite3
from concurrent.futures import ThreadPoolExecutor
if __package__:
    from .exchange import market, PERMITTED
else:
    from exchange import market, PERMITTED
import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gtk, Gdk, WebKit2, GLib

GLib.set_application_name("PoCraft")
dist = Path(__file__).resolve().parents[1] / "dist"
index = (dist / "index.html").as_uri()
storage = Path(GLib.get_user_data_dir()) / "pocraft"
storage.mkdir(exist_ok=True, parents=True)
db = sqlite3.connect(storage / "pocraft.sqlite")
db.execute("CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
worker = ThreadPoolExecutor(max_workers=1)

def answer(number, value=None, error=None):
    args = json.dumps([number, value, error])
    view.evaluate_javascript(f"window.receive(...{args})", -1, None, None, None, None, None)
    return False

def remote(number, settings):
    try:
        GLib.idle_add(answer, number, market(storage / "pocraft.sqlite", settings))
    except Exception as exc:
        GLib.idle_add(answer, number, None, str(exc))

def on_request(manager, message):
    if view.get_uri() != index:
        return
    number, op, arg = json.loads(message.get_js_value().to_string())
    try:
        if op in ("load","loadBases"):
            key = "bases" if op=="loadBases" else "plans"
            row = db.execute("SELECT value FROM state WHERE key=?", (key,)).fetchone()
            answer(number, row[0] if row else ("null" if key=="bases" else "[]"))
        elif op in ("save","saveBases"):
            if not isinstance(arg, str) or len(arg)>8_000_000:
                raise ValueError("Plan library too large")
            with db:
                db.execute("INSERT OR REPLACE INTO state VALUES (?,?)", ("bases" if op=="saveBases" else "plans",arg))
            answer(number, True)
        elif op == "paste":
            text = Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).wait_for_text()
            answer(number, (text or "")[:32001])
        elif op == "trade" and re.match(r"https://www\.pathofexile\.com/trade2/search/poe2/[^?#]+\?q=",arg):
            Gtk.show_uri_on_window(window, arg, Gdk.CURRENT_TIME)
            answer(number, True)
        elif op == "external" and PERMITTED.fullmatch(arg):
            Gtk.show_uri_on_window(window, arg, Gdk.CURRENT_TIME)
            answer(number, True)
        elif op == "market":
            worker.submit(remote, number, arg)
        else:
            answer(number, None, "Unsupported operation")
    except Exception as exc:
        answer(number, None, str(exc))

def navigate(web, decision, kind):
    if kind == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION or (
        kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION and
        decision.get_navigation_action().get_request().get_uri() != index):
        decision.ignore()
        return True
    return False

window = Gtk.Window(title="PoCraft")
window.set_default_size(1340, 900)
window.set_size_request(880, 630)
window.set_icon_from_file(str(dist / "icon.png"))
window.connect("destroy", Gtk.main_quit)
manager = WebKit2.UserContentManager()
manager.register_script_message_handler("pocraft")
manager.connect("script-message-received::pocraft", on_request)
view = WebKit2.WebView.new_with_user_content_manager(manager)
view.get_settings().set_enable_write_console_messages_to_stdout(True)
view.connect("decide-policy", navigate)
view.connect("permission-request", lambda web, req: (req.deny(), True)[1])
window.add(view)

def run():
    view.load_uri(index)
    window.show_all()
    Gtk.main()
    db.close()

if __name__ == "__main__":
    run()
