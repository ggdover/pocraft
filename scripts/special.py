"""Build special modifier and exchange catalogs from saved PoE2DB and PoB data."""
import html
import json
from pathlib import Path
import re
import shutil
import sys

cache = Path(sys.argv[1])
root = Path(__file__).resolve().parents[1]
src = root / 'src/data'
images = root / 'public/poe2/Exchange'
images.mkdir(exist_ok=True)
materials = cache / 'market11'

def save(name, table):
    def dump(v):
        return json.dumps(v, ensure_ascii=False, separators=(',', ':'))
    lines = [dump(k) + ':' + dump(v) for k, v in sorted(table.items())]
    (src / (name + '.json')).write_text('{\n' + ',\n'.join(lines) + '\n}\n')

names = {}
for key, label in re.findall(r'\["Metadata/Items/([\w/]+)"\] = "([^"]+)"', (cache / 'curnames.lua').read_text()):
    names[re.sub(r'^Currency/(?=\w+$)', '', key)] = label
for page in sorted(materials.glob('Omen_of_*.html')):
    code = re.search(r'Metadata/Items/Currency/(\w+)', page.read_text())
    if code and code[1] not in ('OmenOnRegalPrefix', 'OmenOnRegalSuffix', 'OmenOnVaalRemoveDoNothingOutcome'):
        names[code[1]] = page.stem.replace('_', ' ')
art = {}
for path in sorted(materials.glob('*.webp')):
    code = path.stem
    if not code.startswith(('AbyssalBenchTicket', 'ConquerorsReforge', 'OmenOn', 'CurrencyRemoveMod')) and code != 'CurrencyCorrupt':
        continue
    if code not in names:
        continue
    assert code in names and path.read_bytes()[8:12] == b'WEBP', code
    shutil.copyfile(path, images / path.name)
    art[code] = 'Exchange/' + code
save('exchangeNames', names)
save('exchangeArt', art)

pools = {}
for key in sorted(json.loads((src / 'pools.json').read_text())):
    page = (cache / (key + '.html')).read_text()
    pools[key] = {}
    for kind in ['bloodmark', 'desecrated', 'corrupted']:
        marker = '"' + kind + '":['
        rows = []
        if marker in page:
            rows = json.JSONDecoder().raw_decode(page[page.index(marker) + len(marker) - 1:])[0]
        result = []
        for mod in rows:
            text = html.unescape(re.sub(r'<[^>]+>', '', re.sub(r'<br\s*/?>', ' ', mod['str'])))
            text = ' '.join(text.replace('—', '-').replace('–', '-').split())
            tags = [t.split('_')[1] for t in mod.get('fossil_no', []) if t.startswith('conquerors_')]
            side = {'1': 'Prefix', '2': 'Suffix', '5': 'Implicit'}[str(mod['ModGenerationTypeID'])]
            result.append(dict(text=text, side=side, level=int(mod['Level']), families=mod['ModFamilyList'], tags=tags, name=mod.get('Name','')))
        pools[key][kind] = result
save('special', pools)
print(len(names), len(art),len(pools))
