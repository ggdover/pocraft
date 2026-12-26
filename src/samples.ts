export const samples = [
  {
    title: 'Vaal Greaves',
    source: 'Game clipboard',
    raw: `Item Class: Boots
Rarity: Magic
Cheetah's Vaal Greaves of the Volcano
--------
Armour: 268
--------
Requirements:
Level: 75
Str: 101
--------
Sockets: S S
--------
Item Level: 82
--------
30% increased Movement Speed
+34% to Fire Resistance`,
  },
  {
    title: 'Ruby Ring',
    source: 'Path of Building',
    raw: `Rarity: RARE
Dusk Coil
Ruby Ring
Item Level: 82
LevelReq: 60
Implicits: 1
{tags:elemental,fire,resistance}+25% to Fire Resistance
{prefix}+92 to maximum Mana
{suffix}+33% to Cold Resistance
{suffix}+29 to Dexterity`,
  },
  {
    title: 'Ironmail Gauntlets',
    source: 'Trade listing',
    raw: `Rarity: Magic
Ironmail Gauntlets of the Volcano
Gloves
--------
Armour: 64
Evasion Rating: 58
--------
Item Level: 78
--------
+32% to Fire Resistance`,
  },
  {
    title: 'Gold Ring',
    source: 'Normal base',
    raw: `Item Class: Rings
Rarity: Normal
Gold Ring
--------
Item Level: 82
--------
12% increased Rarity of Items found (implicit)`,
  },
]

// An opt-in example for Add base. Keep the starter list unchanged.
export const resistanceBoots = {
  title: 'T1 Strength boots',
  source: 'T1 cold resistance',
  raw: `Item Class: Boots
Rarity: Magic
Cheetah's Vaal Greaves of the Titan
--------
Armour: 268
--------
Requires: Level 75, 101 Str
--------
Item Level: 82
--------
30% increased Movement Speed
+32 to Strength`,
}

export const swiftBoots = {
  title: '35% speed boots',
  source: '34% fire resistance',
  raw: samples[0].raw
    .replace("Cheetah's", "Hellion's")
    .replace('30% increased Movement', '35% increased Movement'),
}
