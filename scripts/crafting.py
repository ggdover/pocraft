"""Rebuild 1.0 crafting data from saved English PoE2DB pages. See DATA_SOURCES.md."""
import shutil
import html
import json
import re
import sys
from pathlib import Path
from bs4 import BeautifulSoup

cache = Path(sys.argv[1])
src = Path(__file__).resolve().parents[1] / 'src/data'


def load(name):
    return json.loads((src / (name + '.json')).read_text())


def save(name, table):
    def dump(v):
        return json.dumps(v, ensure_ascii=False, separators=(',', ':'))
    if isinstance(table, list):
        text = '[\n' + ',\n'.join(map(dump, table)) + '\n]'
    else:
        text = '{\n' + ',\n'.join(dump(k) + ':' + dump(v) for k, v in sorted(table.items())) + '\n}'
    (src / (name + '.json')).write_text(text + '\n')


def page(name):
    return BeautifulSoup((cache / (name + '.html')).read_text(), 'html.parser')


def strip(node):
    return ' '.join(node.get_text(' ', strip=True).split())


def clean(s):
    s = re.sub('<[^>]*>', '', re.sub(r'<br\s*/?>', ' ', s))
    return ' '.join(html.unescape(s).replace('—', '-').replace('–', '-').split())


def pool(key):
    marker = '"' + key + '":['
    return json.JSONDecoder().raw_decode(raw[raw.index(marker) + len(marker) - 1:])[0] if marker in raw else []


names = load('exchangeNames')
art = load('exchangeArt')
# Currency Exchange retains obsolete Omens. Keep obtainable combat, encounter and vendor Omens in a separate UI section.
active_omens = {
    'OmenOnAbyssAddPrefixes','OmenOnAbyssAddSuffixes','OmenOnAbyssGuarenteeLichTypeMod1',
    'OmenOnAbyssGuarenteeLichTypeMod2','OmenOnAbyssGuarenteeLichTypeMod3','OmenOnAbyssRerollOptions',
    'OmenOnAbyssVeilAllAndCorrupt','OmenOnAnnulRemoveAbyssMod','OmenOnAnnulRemovePrefixes',
    'OmenOnAnnulRemoveSuffixes','OmenOnChanceAncientOrb','OmenOnChanceNotDestroy','OmenOnChaosLowestLevelMod',
    'OmenOnChaosPrefix','OmenOnChaosSuffix','OmenOnDivineRerollImplicits','OmenOnDivineSanctify',
    'OmenOnExaltAddPrefixes','OmenOnExaltAddSuffixes','OmenOnExaltAddTwoMods','OmenOnExaltConsumeQuality',
    'OmenOnPerfectEssencePrefix','OmenOnPerfectEssenceSuffix',
    'OmenOnDeathPreventExpLoss','OmenOnLowLifeRecoverCharges','OmenOnLowLifeFullyHeal',
    'OmenSellVendorRandomise','OmenGambleNoGoldCost','OmenStrongboxOpenableAgain',
    'OmenRogueExileSummonsPartyMember','OmenTormentedMonsterReleased','OmenShrineAdditionalEffect'
}
for code in [k for k in names if k.startswith('Omen') and k not in active_omens]:
    names.pop(code, None)
    art.pop(code, None)
for file in sorted(cache.glob('Omen_of_*.html')) + [cache / 'Vaal_Siphoner.html']:
    code = re.search(r'Metadata/Items/Currency/(\w+)', file.read_text())
    if code and (code[1] == 'CurrencyIncursionVaalIncubator' or code[1] in active_omens):
        names[code[1]] = file.stem.replace('_', ' ')
assert {k for k in names if k.startswith('Omen')} == active_omens
for pair in json.loads((cache / 'scout.html').read_text()):
    for side in ['CurrencyOne', 'CurrencyTwo']:
        row = pair[side]
        path = row['BaseItemTypeId'] or ''
        if path.startswith('Metadata/Items/SoulCores/'):
            names[path.removeprefix('Metadata/Items/')] = row['Text']
# Resolve items missing from the sampled hour from individual item pages.
for key in list(names):
    if key.startswith('Socket/'):
        del names[key]
for file in sorted(cache.glob('*Tempered_Rune.html')):
    code = re.search(r'Metadata/Items/(SoulCores/\w+)', file.read_text())
    if code:
        names[code[1]] = file.stem.replace('_', ' ')
for a in page('Currency_Exchange').select('.border-top a[href]'):
    label = strip(a)
    slug = a['href']
    if not label or not re.fullmatch(r'[\w-]+', slug):
        continue
    file = cache / (slug + '.html')
    if file.exists():
        code = re.search(r'Metadata/Items/(SoulCores/\w+)', file.read_text())
        if code:
            names[code[1]] = label
def unavailable(label):
    return label.endswith('Vision Rune') or label == 'Legacy of Kingsguard'


names = {k:v for k,v in names.items() if not unavailable(v)}
codes = {v: k for k, v in names.items()}
socket_rules = {}
lua = (cache / 'ModRunes.lua').read_text()
for name, block in re.findall(r'^\t\["(.+?)"\] = \{(.*?)^\t\},', lua, re.S | re.M):
    if unavailable(name):
        continue
    level = re.search(r'levelReq = (\d+)', block)
    socket_rules[name] = dict(level=int(level[1]) if level else 0,
                              bound='isSocketBound = true' in block,
                              limited='limit = 1' in block,
                              unique='canSocketInUniqueItems = true' in block,
                              locked='canSocketInCorruptedSanctified = true' in block)
save('socketRules', socket_rules)
tiers = load('tiers')
bases = load('bases')
pools = load('pools')
extra = dict(Traps='TrapTool', Life_Flasks='LifeFlask', Mana_Flasks='ManaFlask', Charms='UtilityFlask')
for key, tag in extra.items():
    for a in page(key).select('a.whiteitem.' + tag):
        if strip(a):
            bases[strip(a)] = key
    pools[key] = []
for stone in ['Diamond', 'Sapphire', 'Emerald', 'Ruby']:
    for prefix in ['', 'Time-Lost ']:
        name = prefix + stone
        key = name.replace(' ', '_')
        pools[key] = []
        bases[name] = key

sides = {'0': 'Rune', '1': 'Prefix', '2': 'Suffix', '3': 'Enchant', '5': 'Implicit'}
special, essences, sockets, catalyst_tags = {}, {}, {}, {}
catalysts = {re.sub('^CurrencyJewel(lery)?Quality', '', k).lower() for k in names
             if re.match('^CurrencyJewel(lery)?Quality', k)}
for key in sorted(pools):
    raw = (cache / (key + '.html')).read_text()
    if not pools[key]:
        for m in pool('normal'):
            assert len(m['ModFamilyList']) == 1
            tier = dict(side=sides[str(m['ModGenerationTypeID'])], name=m['Name'],
                        family=m['ModFamilyList'][0], level=int(m['Level']),
                        weight=int(m['DropChance']), text=clean(m['str']), stat=None)
            if tier not in tiers:
                tiers.append(tier)
            pools[key].append(tiers.index(tier))
    if key in ['Amulets','Rings'] or key.endswith(('Emerald','Diamond','Sapphire','Ruby')):
        # Tags vary within a family, even on a single base. Preserve pool order.
        rows = pool('normal')
        assert len(rows) == len(pools[key])
        for idx, row in zip(pools[key], rows):
            tier = tiers[idx]
            assert tier['level'] == int(row['Level']) and tier['family'] in row['ModFamilyList']
        catalyst_tags[key] = [sorted(catalysts.intersection(m['fossil_no'])) for m in rows]
    recipes = {}
    exclusive = []
    for m in pool('essence'):
        code = codes[clean(m['Name'])]
        before = len(recipes.get(code, []))
        for idx in pools[key]:
            tier = tiers[idx]
            if tier['family'] in m['ModFamilyList'] and tier['level'] == int(m['Level']) and tier['side'] == sides[str(m['ModGenerationTypeID'])]:
                recipes.setdefault(code, set()).add(idx)
        if not before and code not in recipes:
            exclusive.append(dict(text=clean(m['str']), side=sides[str(m['ModGenerationTypeID'])],
                                  level=int(m['Level']),families=m['ModFamilyList'],tags=[],name=code))
    essences[key] = {code: sorted(ids) for code, ids in sorted(recipes.items())}
    special[key] = {'essence_only': [m for m in exclusive if m['name'] not in recipes]}
    for kind in ['bloodmark', 'desecrated', 'corrupted', 'corruption_upgrade', 'breach_otherworldly', 'perfect_essence', 'liquid']:
        result = []
        for m in pool(kind):
            tags = [t.split('_')[1] if t.startswith('conquerors_') else t for t in m.get('fossil_no', [])
                    if t.startswith('conquerors_') or t.endswith('_mod')]
            name = clean(m.get('Name', ''))
            if kind in ('perfect_essence', 'liquid'):
                name = codes[name]
            entry = dict(text=clean(m['str']), side=sides[str(m['ModGenerationTypeID'])],
                         level=int(m['Level']), families=m['ModFamilyList'], tags=tags, name=name)
            if entry not in result:
                result.append(entry)
        special[key][kind] = result
    sockets[key] = {}
    for kind in ['Rune', 'SoulCore', 'UniqueRune', 'Idol', 'AbyssalEye', 'CongealedMist']:
        for m in pool(kind):
            name = clean(m['Name'])
            if unavailable(name):
                continue
            code = codes.get(name, 'Socket/' + name)
            names[code] = name
            lines = sockets[key].setdefault(code, [])
            if clean(m['str']) not in lines:
                lines.append(clean(m['str']))
assert len({k for recipes in essences.values() for k in recipes}) == 57
save('catalystTags', catalyst_tags)
save('tiers', tiers)
save('bases', bases)
save('pools', pools)
save('special', special)
save('essences', essences)
save('socketables', sockets)
for kind, first, last in [('Skill',1,20),('Spirit',4,20),('Support',1,5)]:
    path = 'Exchange/Uncut' + kind
    icon = cache / ('Uncut' + kind + '.webp')
    assert icon.read_bytes()[8:12] == b'WEBP'
    shutil.copyfile(icon, src.parents[1] / 'public/poe2' / (path + '.webp'))
    for level in range(first,last+1):
        code = 'Gems/' + ('Reservation' if kind == 'Spirit' else kind) + 'GemUncut' + str(level)
        names[code] = f'Uncut {kind} Gem (Level {level})'
        art[code] = path
for i, boss in enumerate(['Olroth', 'Vorana', 'Medved', 'Uhtred'], 1):
    code = 'Expedition/Expedition2Logbook' + boss
    names[code] = boss + "'s Saga"
    icon = cache / ('Saga' + str(i) + '.webp')
    assert icon.read_bytes()[8:12] == b'WEBP'
    art[code] = 'Exchange/' + boss + 'Saga'
    shutil.copyfile(icon, src.parents[1] / 'public/poe2' / (art[code] + '.webp'))
upgrades = {}
bench = page('Reforging_Bench')
table = next(t for t in bench.select('table') if strip(t.select_one('tr')) == 'From To')
for row in table.select('tr')[1:]:
    ingredient, result = [strip(cell) for cell in row.select('td')]
    assert ingredient.endswith(' x3') and result.endswith(' x1')
    start, end = ingredient[:-3], result[:-3]
    if not unavailable(start) and not unavailable(end):
        assert (start in names.values() and end in names.values()) or start.startswith('Waystone (Tier ')
        upgrades[start] = end
save('upgrades', upgrades)
save('exchangeNames', names)
for icon in sorted(cache.glob('*.webp')):
    if icon.stem not in names or icon.stem in ('CurrencyRerollRemnant', 'CurrencyAfflictionShard', 'CurrencyBreachShard'):
        continue
    assert icon.read_bytes()[8:12] == b'WEBP'
    shutil.copyfile(icon, src.parents[1] / 'public/poe2/Exchange' / icon.name)
    art[icon.stem] = 'Exchange/' + icon.stem
save('exchangeArt', art)
if (cache/'baseArt.json').exists():
    table=load('art')
    for i,(base,url) in enumerate(json.loads((cache/'baseArt.json').read_text()).items()):
        path = url.split('/2DItems/')[1]
        assert '..' not in path and re.fullmatch(r'[\w/-]+\.webp', path)
        dest = src.parents[1] / 'public/poe2' / path
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(cache / ('base'+str(i)+'.webp'), dest)
        table['bases'][base] = path.removesuffix('.webp')
    (src/'art.json').write_text(json.dumps(table,ensure_ascii=False,indent=2,sort_keys=True)+'\n')

instils = {}
for row in next(h for h in page('Liquid_Emotions').select('h5') if 'Liquid Emotions Passives /' in strip(h)).parent.select('.border-top'):
    parts = [codes[a['href'].replace('_', ' ')] for a in row.select('a.BlightCraftingItems') if a['href'].replace('_', ' ') in codes]
    if len(parts) == 3:
        name = next(strip(a) for a in row.select('a') if strip(a))
        if name in instils:
            name += ' (' + ', '.join(strip(a) for a in row.select('a.BlightCraftingItems')) + ')'
        instils[name] = parts
save('instils', instils)

forge = {}
for h in page('Runeforging').select('h5'):
    if 'Runeforging /' not in strip(h):
        continue
    for row in h.parent.select('.border-top'):
        parts = strip(row).split('Cost:')[-1].strip().split(' , ')
        base = parts.pop(0)
        ingredients = {}
        for part in parts:
            label, _, qty = part.rpartition(' ')
            ingredients[codes[label]] = int(qty)
        entry = dict(output=strip(row.select_one('a')), inputs=ingredients)
        group = forge.setdefault(base, [])
        if entry not in group:
            group.append(entry)
for ore in sorted(cache.glob('*Starlit_Ore.html')):
    name = ore.stem.replace('_', ' ')
    row = page(ore.stem).select_one('.border-top')
    forge[name] = [dict(output=strip(row.select_one('a')), inputs={codes[name]: 1})]
save('forge', forge)
print(len(pools), len(instils), len(forge))
