"""Rebuild local reference data from a directory of saved public pages. See DATA_SOURCES.md."""
import html
import json
import re
import sys
from pathlib import Path

cache = Path(sys.argv[1])
output = Path(__file__).resolve().parents[1] / "src/data"
base_types = {}
by_id = {}
trade = {}
by_text = {}
essences = []
tiers = []
pools = {}

def normalize(s):
    return re.sub(r"\s+", " ", s.strip().replace("—", "-").replace("–", "-"))

def plural(name):
    return {"Staff": "Staves", "Quarterstaff": "Quarterstaves", "Focus": "Foci",
            "Body Armour": "Body_Armours", "Boots": "Boots", "Gloves": "Gloves"}.get(name, name.replace(" ", "_") + "s")

for file in sorted(cache.glob("*.lua")):
    for block in file.read_text().split('itemBases["Metadata/Items/')[1:]:
        name = re.search(r'\n\s*name = "(.*?)"', block)
        kind = re.search(r'\n\s*type = "(.*?)"', block)
        if not (name and kind):
            continue
        name, kind = name[1], kind[1]
        pool = plural(kind)
        if kind in ["Helmet", "Gloves", "Boots", "Body Armour"]:
            tags = re.search(r'tags = \{ (.*?) \}', block)[1]
            attr = re.search(r'\b((?:str_|dex_|int_)+)armour = true', tags)
            if not attr:
                continue
            pool += "_" + attr[1][:-1]
        if len(name) > 4 and not name.startswith("Runeforged "):
            base_types[name] = pool

for line in (cache / "ModItem.lua").read_text().splitlines():
    match = re.match(r'\s*\["(.+?)"\] = \{ type = "(Prefix|Suffix)", affix = "(.*?)", (.+?)statOrder = .*?level = (\d+), group = "(.+?)",', line)
    if not match:
        continue
    key, side, name, desc, level, family = match.groups()
    text = normalize(" ".join(re.findall(r'"([^"]+)"',desc)))
    hashes = re.findall(r'\[(\d+)\] = \{', line.split("tradeHashes = ")[-1])
    if len(hashes) == 1:
        trade[(name, family, text)] = hashes[0]
        by_text.setdefault((name,text),set()).add(hashes[0])
    by_id[key] = (name, family, int(level), text)

for line in (cache / "Essence.lua").read_text().splitlines():
    match = re.search(r'Currency/(Currency(?:Lesser|Greater)?Essence\w+)"] = \{ name = "(.*?)".*?mods = (.+)',line)
    if not match:
        continue
    code, label, pairs = match.groups()
    for kind, mod in re.findall(r'\["(.+?)"\] = "(.+?)"', pairs):
        if mod in by_id:
            name, family, level, text = by_id[mod]
            kind = {"TowerShield": "Tower Shield", "CrestShield": "Crest Shield"}.get(kind, kind)
            essences.append(dict(code=code, label=label, kind=plural(kind), name=name, family=family, level=level, text=text))

for pool in sorted(set(base_types.values())):
    file = cache / (pool + ".html")
    if not file.exists():
        print("Missing",pool)
        continue
    page = file.read_text()
    raw = json.JSONDecoder().raw_decode(page[page.index('"normal":[')+9:])[0]
    rows = []
    for row in raw:
        assert len(row["ModFamilyList"]) == 1
        family = row["ModFamilyList"][0]
        side = {"1": "Prefix", "2": "Suffix"}[str(row["ModGenerationTypeID"])]
        name = row["Name"]
        text = normalize(html.unescape(re.sub(r"<[^>]+>", "", re.sub(r"<br\s*/?>"," ",row["str"]))))
        weight = int(row["DropChance"])
        assert weight > 0
        alternates = by_text.get((name,text), set())
        stat = trade.get((name, family, text))
        if not stat and len(alternates) == 1:
            stat = next(iter(alternates))
        record = dict(side=side, name=name, family=family, level=int(row["Level"]), weight=weight, text=text,
                      stat=stat)
        if record not in tiers:
            tiers.append(record)
        rows.append(tiers.index(record))
    pools[pool] = rows

essences = [e for e in essences if any(t["family"] == e["family"] and t["text"] == e["text"] and t["name"] == e["name"] for t in tiers)]
for name, data in [("bases", base_types), ("tiers", tiers), ("pools", pools), ("essences", essences)]:
    path = output / (name + ".json")
    # Keep one record per line to make snapshot changes reviewable.
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",",":"))
    if isinstance(data, list):
        path.write_text("[\n" + ",\n".join(map(dump, data)) + "\n]\n")
    else:
        path.write_text("{\n" + ",\n".join(dump(k)+":"+dump(v) for k,v in sorted(data.items())) + "\n}\n")
    print(name,len(data))
print("Single-stat trade mappings", sum(t["stat"] is not None for t in tiers))
