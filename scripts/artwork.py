"""Refresh PoCraft's local inventory art from the same reference pages as catalog.py."""

import argparse
import html
import http.client
import json
from pathlib import Path
import re
import time

root = Path(__file__).resolve().parents[1]
data = root / "src/data"
images = root / "public/poe2"
host = "cdn.poe2db.tw"
prefix = "/image/Art/2DItems/"
image = re.compile(r'src="https://cdn\.poe2db\.tw/image/Art/2DItems/([a-zA-Z0-9_/-]+)\.webp"')


def catalog(cache):
    bases = json.loads((data / "bases.json").read_text())
    items, uniques, currencies = {}, {}, {}
    for pool in [*sorted(set(bases.values())), "boots", "mods"]:
        page = cache / (pool + ".html")
        if not page.exists():
            continue
        source = page.read_text()
        # The same entry links twice to its page, once around the image
        # and once around the name. Never infer art from a class or stat.
        for pair in re.finditer(
            r'<a [^>]*href="([^"]+)">(<img [^>]+>)</a>.{0,180}?'
            r'<a class="(whiteitem [^"]+|UniqueItem)" [^>]*href="(?:/us/)?\1">(.*?)</a>',
            source,
            re.I,
        ):
            picture = image.search(pair[2])
            if not picture:
                continue
            if pair[3].lower() == "uniqueitem":
                unique = re.search(
                    r'class="uniqueName">([^<]+)</span>.*?class="uniqueTypeLine">([^<]+)<', pair[4]
                )
                if unique and html.unescape(unique[2]) in bases:
                    uniques[html.unescape(unique[1])] = picture[1]
                continue
            name = html.unescape(pair[4])
            if name == "Energy Blade":
                name += " One Handed" if pool == "One_Hand_Swords" else " Two Handed"
            if name in bases and (pool == bases[name] or pool in ("boots", "mods")):
                items[name] = picture[1]

    for name in sorted(set(bases) - items.keys()):
        page = cache / (name.replace(" ", "_") + ".html")
        if page.exists():
            found = re.search(
                r'og:image" content="https://cdn\.poe2db\.tw/image/Art/2DItems/([a-zA-Z0-9_/-]+)\.webp"',
                page.read_text(),
            )
            if found:
                items[name] = found[1]
    # The per-pool index now stores tier IDs. Newer currencies have their
    # own exchange artwork and do not need a second copy in this manifest.
    names = json.loads((data / "exchangeNames.json").read_text())
    exchange = json.loads((data / "exchangeArt.json").read_text())
    recipes = json.loads((data / "essences.json").read_text())
    needed = {code: names[code] for group in recipes.values() for code in group if code not in exchange}
    for code, label in re.findall(
        r'Currency/(Currency\w+)"\] = "([^"]+)"', (cache / "curnames.lua").read_text()
    ):
        if re.fullmatch(
            r"Currency(UpgradeToMagic|AddModToMagic|UpgradeMagicToRare|AddModToRare)[23]?|Currency(ModValues|RerollRare)",
            code,
        ):
            needed[code] = label
    by_name = {}
    for section in ("Essence", "Currency"):
        source = (cache / (section + ".html")).read_text()
        for match in re.finditer(r"(<img [^>]+>)([^<]+)</a>", source):
            pic = image.search(match[1])
            if pic:
                by_name[html.unescape(match[2])] = pic[1]
    for code, name in needed.items():
        currencies[code] = by_name[name]
    if items.keys() != bases.keys() or currencies.keys() != needed.keys():
        raise ValueError(
            f"Check reference pages. Missing {set(bases) - items.keys()}, found {len(currencies)} currencies."
        )
    return {"bases": items, "currencies": currencies, "uniques": uniques}


def populate(art):
    paths = dict.fromkeys(p for group in ("currencies", "bases", "uniques") for p in art[group].values())
    conn = http.client.HTTPSConnection(host, timeout=16)
    for position, path in enumerate(paths):
        if not re.fullmatch("[a-zA-Z0-9_/-]+", path) or path.startswith("/"):
            raise ValueError(path)
        target = images / (path + ".webp")
        if target.exists():
            continue
        for attempt in range(3):
            time.sleep(0.18 * 4**attempt)
            try:
                conn.request(
                    "GET",
                    prefix + path + ".webp",
                    headers={"User-Agent": "PoCraft/0.3.0 (local, non-commercial item reference)"},
                )
                response = conn.getresponse()
                raw = response.read()
                if response.status >= 500 and attempt < 2:
                    continue
                if response.status != 200 or raw[:4] != b"RIFF" or raw[8:12] != b"WEBP":
                    raise ValueError(f"{path} returned {response.status}, expected WebP")
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(raw)
                break
            except (OSError, http.client.HTTPException):
                conn.close()
                if attempt == 2:
                    raise
        if position % 100 == 0:
            print(position + 1, "of", len(paths), path, flush=True)
    conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--catalog",
        type=Path,
        help="directory containing the PoE2DB and Path of Building reference files",
    )
    parser.add_argument("--fetch", action="store_true", help="download missing images from PoE2DB")
    args = parser.parse_args()
    manifest = data / "art.json"
    if args.catalog:
        artwork = catalog(args.catalog)
        manifest.write_text(json.dumps(artwork, sort_keys=True, indent=2, ensure_ascii=False) + "\n")
    else:
        artwork = json.loads(manifest.read_text())
    print({k: len(v) for k, v in artwork.items()}, flush=True)
    if args.fetch:
        populate(artwork)
