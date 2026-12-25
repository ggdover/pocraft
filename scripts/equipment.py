"""Read the same English PoB itemBases cache used by catalog.py, without executing Lua."""

import json
from pathlib import Path
import re
import sys
from collections import defaultdict

data = Path(__file__).resolve().parents[1] / "src/data"
bases = json.loads((data / "bases.json").read_text())
variants = defaultdict(list)


def values(block, key):
    fields = re.search(r"\n\s*" + key + r" = \{([^}]*)\}", block)
    return dict(re.findall(r"(\w+) = ([\d.]+)", fields[1])) if fields else {}


for path in sorted(Path(sys.argv[1]).glob("*.lua")):
    for block in path.read_text().split('itemBases["Metadata/Items/')[1:]:
        name = re.search(r'\n\s*name = "(.*?)"', block)
        if not name or name[1] not in bases:
            continue
        armour, weapon = values(block, "armour"), values(block, "weapon")
        stats = {}
        for key, label in [
            ("BlockChance", "Block Chance"),
            ("Armour", "Armour"),
            ("Evasion", "Evasion Rating"),
            ("EnergyShield", "Energy Shield"),
            ("Ward", "Ward"),
        ]:
            if key in armour:
                stats[label] = armour[key] + ("%" if key == "BlockChance" else "")
        for kind in ("Physical", "Fire", "Cold", "Lightning", "Chaos"):
            lo, hi = weapon.get(kind + "Min"), weapon.get(kind + "Max")
            if lo and hi and float(hi) > 0:
                stats[kind + " Damage"] = lo + "-" + hi
        for key, label in [
            ("CritChanceBase", "Critical Hit Chance"),
            ("AttackRateBase", "Attacks per Second"),
        ]:
            if key in weapon:
                stats[label] = weapon[key] + ("%" if key == "CritChanceBase" else "")
        implicit = re.search(r'\n\s*implicit = "(.*?)",', block)
        variants[name[1]].append(
            {
                "stats": stats,
                "req": values(block, "req"),
                "implicit": implicit[1].split(r"\n") if implicit else [],
            }
        )

if bases.keys() != variants.keys():
    raise ValueError(f"Missing base definitions: {bases.keys() - variants.keys()}")

# Several base names identify more than one variant. Only retain shared values.
equipment = {}
for name, options in sorted(variants.items()):
    equipment[name] = {k: v for k, v in options[0].items() if v and all(o[k] == v for o in options)}
dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
(data / "equipment.json").write_text(
    "{\n" + ",\n".join(dump(k) + ":" + dump(v) for k, v in equipment.items()) + "\n}\n"
)
print(len(equipment), "equipment bases")
