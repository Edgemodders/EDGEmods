// The taxonomy (docs/design.md, "The taxonomy"; the owner, 2027-01-01): the 14 mod types, then subcategories, each with
// the words players search with and the tags that put a mod under it. A subcategory is optional: a mod's type alone is
// enough (the owner: "they can just tag Clothing"). A mod of the type carrying one of a subcategory's tags shows under
// it, and may show under several; edgemods.json gains no field. Each subcategory, and each type on its own, is one
// scheduled search for the stored "From the web" cards.

import type { ModType } from './manifest.js';

export interface Subcategory {
  /** Stable, for addresses and the stored cards: `clothing/shoes`. */
  key: string;
  label: string;
  /** What players type; the scheduled search uses them. */
  words: string[];
  /** Tags that put a mod under it (the format's tag rules: lower case, hyphens). */
  tags: string[];
}

export interface TypeEntry {
  type: ModType;
  label: string;
  /** The type's own search words, for the query of the type alone. */
  words: string[];
  subs: Subcategory[];
}

const sub = (type: ModType, slug: string, label: string, words: string[], tags: string[]): Subcategory => ({ key: `${type}/${slug}`, label, words, tags });

export const TAXONOMY: readonly TypeEntry[] = [
  {
    type: 'clothing', label: 'Clothing', words: ['clothing'], subs: [
      sub('clothing', 'jackets', 'Jackets', ['jacket', 'coat'], ['jacket', 'jackets', 'coat', 'coats']),
      sub('clothing', 'tops', 'Tops', ['shirt', 'top', 'hoodie'], ['shirt', 'shirts', 'top', 'tops', 'hoodie']),
      sub('clothing', 'pants', 'Pants', ['pants', 'jeans', 'shorts', 'skirt'], ['pants', 'jeans', 'shorts', 'skirt']),
      sub('clothing', 'shoes', 'Shoes', ['shoes', 'boots', 'sneakers', 'heels'], ['shoes', 'boots', 'sneakers', 'heels']),
      sub('clothing', 'outfits', 'Outfits', ['outfit', 'full outfit', 'set'], ['outfit', 'outfits']),
      sub('clothing', 'headwear', 'Headwear', ['hat', 'cap', 'helmet', 'mask'], ['hat', 'hats', 'cap', 'helmet', 'mask']),
      sub('clothing', 'glasses', 'Glasses', ['glasses', 'visor', 'goggles'], ['glasses', 'visor', 'goggles']),
      sub('clothing', 'accessories', 'Jewellery and accessories', ['jewellery', 'earrings', 'necklace', 'gloves', 'bag'], ['jewellery', 'jewelry', 'earrings', 'necklace', 'gloves', 'bag', 'accessories']),
      sub('clothing', 'armor', 'Armor and netrunner suits', ['armor', 'netrunner suit'], ['armor', 'armour', 'netrunner-suit']),
    ],
  },
  {
    type: 'characters', label: 'Characters', words: ['character'], subs: [
      sub('characters', 'body', "V's body", ['body', 'body mod'], ['body']),
      sub('characters', 'hair', 'Faces and hair', ['face', 'hairstyle', 'hair', 'beard'], ['face', 'hair', 'hairstyle', 'beard']),
      sub('characters', 'eyes', 'Eyes', ['eyes', 'eye colour'], ['eyes']),
      sub('characters', 'tattoos', 'Tattoos and makeup', ['tattoos', 'makeup', 'nails'], ['tattoo', 'tattoos', 'makeup', 'nails']),
      sub('characters', 'presets', 'Character presets', ['character preset', 'V preset'], ['preset', 'character-preset']),
      sub('characters', 'npcs', 'NPC appearances', ['NPC appearance', 'Judy', 'Panam', 'Johnny'], ['npc', 'npc-appearance']),
    ],
  },
  {
    type: 'weapons', label: 'Weapons', words: ['weapon'], subs: [
      sub('weapons', 'guns', 'Guns', ['pistol', 'revolver', 'rifle', 'shotgun', 'sniper'], ['gun', 'guns', 'pistol', 'revolver', 'rifle', 'shotgun', 'sniper']),
      sub('weapons', 'melee', 'Melee', ['katana', 'blade', 'knife', 'blunt weapon'], ['melee', 'katana', 'blade', 'knife', 'blunt']),
      sub('weapons', 'smart-tech', 'Smart and tech weapons', ['smart weapon', 'tech weapon'], ['smart-weapon', 'tech-weapon']),
      sub('weapons', 'iconic', 'Iconic weapons', ['iconic weapon'], ['iconic']),
      sub('weapons', 'looks', 'Weapon looks', ['weapon skin', 'weapon appearance'], ['weapon-skin', 'weapon-appearance']),
      sub('weapons', 'new', 'New weapons', ['new weapon'], ['new-weapon']),
    ],
  },
  {
    type: 'vehicles', label: 'Vehicles', words: ['vehicle'], subs: [
      sub('vehicles', 'cars', 'Cars', ['car', 'new car'], ['car', 'cars']),
      sub('vehicles', 'motorcycles', 'Motorcycles', ['motorcycle', 'bike'], ['motorcycle', 'motorcycles', 'bike']),
      sub('vehicles', 'flying', 'Flying', ['AV', 'flying car'], ['av', 'flying-car']),
      sub('vehicles', 'looks', 'Vehicle looks', ['car paint', 'vehicle skin'], ['car-paint', 'vehicle-skin']),
      sub('vehicles', 'handling', 'Handling and driving', ['vehicle handling', 'driving'], ['handling', 'driving']),
      sub('vehicles', 'garage', 'Garage and summoning', ['vehicle summon', 'garage'], ['garage', 'summon']),
    ],
  },
  {
    type: 'gameplay', label: 'Gameplay', words: ['gameplay'], subs: [
      sub('gameplay', 'combat', 'Combat', ['combat', 'enemies', 'AI'], ['combat', 'enemies', 'ai']),
      sub('gameplay', 'cyberware', 'Cyberware', ['cyberware', 'implants'], ['cyberware', 'implants']),
      sub('gameplay', 'quickhacks', 'Quickhacks', ['quickhack', 'netrunning'], ['quickhack', 'quickhacks', 'netrunning']),
      sub('gameplay', 'perks', 'Perks and skills', ['perks', 'skills', 'attributes'], ['perks', 'skills', 'attributes']),
      sub('gameplay', 'loot', 'Loot and economy', ['loot', 'money', 'vendors'], ['loot', 'economy', 'vendors']),
      sub('gameplay', 'crafting', 'Crafting', ['crafting', 'upgrades'], ['crafting', 'upgrades']),
      sub('gameplay', 'police', 'Police and wanted', ['police', 'NCPD', 'wanted level'], ['police', 'ncpd', 'wanted']),
      sub('gameplay', 'stealth', 'Stealth', ['stealth'], ['stealth']),
      sub('gameplay', 'balance', 'Difficulty and balance', ['difficulty', 'balance', 'rebalance'], ['difficulty', 'balance', 'rebalance']),
    ],
  },
  {
    type: 'visual', label: 'Visual', words: ['visual', 'graphics'], subs: [
      sub('visual', 'lighting', 'Lighting and weather', ['lighting', 'weather', 'night'], ['lighting', 'weather']),
      sub('visual', 'presets', 'Graphics presets', ['ReShade', 'graphics preset', 'ray tracing'], ['reshade', 'graphics-preset', 'ray-tracing']),
      sub('visual', 'textures', 'Textures', ['textures', 'HD textures'], ['textures', 'hd-textures']),
      sub('visual', 'effects', 'Effects', ['effects', 'particles', 'blood'], ['effects', 'particles', 'blood']),
      sub('visual', 'photo-mode', 'Photo mode', ['photo mode', 'poses'], ['photo-mode', 'poses']),
    ],
  },
  {
    type: 'world', label: 'World', words: ['world'], subs: [
      sub('world', 'housing', 'Apartments and housing', ['apartment', 'house', 'player home'], ['apartment', 'house', 'player-home']),
      sub('world', 'locations', 'Locations and interiors', ['location', 'interior', 'new area'], ['location', 'interior']),
      sub('world', 'crowds', 'Crowds and traffic', ['crowds', 'traffic', 'NPCs'], ['crowds', 'traffic']),
      sub('world', 'props', 'Props and furniture', ['props', 'furniture', 'decor'], ['props', 'furniture', 'decor']),
    ],
  },
  {
    type: 'quests', label: 'Quests', words: ['quest'], subs: [
      sub('quests', 'new', 'New quests', ['new quest', 'questline'], ['new-quest', 'questline']),
      sub('quests', 'dialogue', 'Dialogue', ['dialogue', 'conversations'], ['dialogue']),
      sub('quests', 'romance', 'Romance', ['romance', 'relationship'], ['romance']),
      sub('quests', 'story', 'Story changes', ['story', 'ending'], ['story', 'ending']),
    ],
  },
  {
    type: 'audio', label: 'Audio', words: ['audio', 'sound'], subs: [
      sub('audio', 'radio', 'Radio and music', ['radio station', 'music'], ['radio', 'music']),
      sub('audio', 'sfx', 'Sound effects', ['sound', 'sound effects'], ['sound-effects', 'sfx']),
      sub('audio', 'voices', 'Voices', ['voice', 'voice over'], ['voice', 'voice-over']),
      sub('audio', 'ambient', 'Ambient', ['ambience'], ['ambience', 'ambient']),
    ],
  },
  {
    type: 'ui', label: 'UI', words: ['UI', 'interface'], subs: [
      sub('ui', 'hud', 'HUD', ['HUD', 'minimap', 'crosshair'], ['hud', 'minimap', 'crosshair']),
      sub('ui', 'menus', 'Menus and inventory', ['menu', 'inventory', 'UI'], ['menu', 'menus', 'inventory']),
      sub('ui', 'fonts', 'Fonts and text', ['font', 'subtitles'], ['font', 'fonts', 'subtitles']),
      sub('ui', 'map', 'Map', ['map', 'fast travel'], ['map', 'fast-travel']),
    ],
  },
  {
    type: 'utility', label: 'Utility', words: ['utility'], subs: [
      sub('utility', 'frameworks', 'Frameworks', ['Cyber Engine Tweaks', 'RED4ext', 'ArchiveXL', 'TweakXL', 'Codeware', 'redscript'], ['framework', 'cet', 'red4ext', 'archivexl', 'tweakxl', 'codeware', 'redscript']),
      sub('utility', 'fixes', 'Fixes and patches', ['fix', 'bug fix', 'patch'], ['fix', 'bugfix', 'patch']),
      sub('utility', 'performance', 'Performance', ['performance', 'FPS'], ['performance', 'fps']),
      sub('utility', 'tools', 'Saves and tools', ['save editor', 'tool', 'mod manager'], ['save-editor', 'tool', 'tools']),
    ],
  },
  {
    type: 'modding-resource', label: 'Modding resource', words: ['modding resource'], subs: [
      sub('modding-resource', 'templates', 'Templates and bases', ['template', 'base mesh', 'resource'], ['template', 'base-mesh', 'resource']),
      sub('modding-resource', 'tools', 'Modding tools', ['modding tool', 'WolvenKit'], ['modding-tool', 'wolvenkit']),
    ],
  },
  {
    type: 'rednode', label: 'REDnode', words: ['REDnode'], subs: [
      sub('rednode', 'overlays', 'Overlay apps', ['overlay', 'in-game app'], ['overlay', 'in-game-app']),
      sub('rednode', 'hud-widgets', 'HUD widgets', ['HUD widget'], ['hud-widget']),
      sub('rednode', 'node-mods', 'Node mods', ['Node mod'], ['node-mod']),
    ],
  },
  { type: 'other', label: 'Other', words: [], subs: [] },
];

/** A type's taxonomy entry. */
export function typeEntry(type: string): TypeEntry | undefined {
  return TAXONOMY.find((t) => t.type === type);
}

/** The subcategories a mod of this type shows under, from its tags (none is fine: the type alone is enough). */
export function subcategoriesOf(type: string, tags: readonly string[]): Subcategory[] {
  const have = new Set(tags.map((t) => t.toLowerCase()));
  return (typeEntry(type)?.subs ?? []).filter((s) => s.tags.some((t) => have.has(t)));
}

/** A subcategory by its key (`clothing/shoes`). */
export function subcategory(key: string): Subcategory | undefined {
  const type = key.split('/')[0];
  return typeEntry(type)?.subs.find((s) => s.key === key);
}

/**
 * The scheduled searches: one for each subcategory and one for each type on its own (so what fits no subcategory is
 * found too), as "Cyberpunk 2077 <words> mod". `entry` is the subcategory's key, or the type for its own search.
 */
export function searchQueries(): { entry: string; query: string }[] {
  // "Node mod" needs no second "mod".
  const query = (words: string[]): string => {
    const w = words.join(' ');
    return `Cyberpunk 2077 ${w ? `${w} ` : ''}${/\bmods?$/i.test(w) ? '' : 'mod'}`.trim();
  };
  const out: { entry: string; query: string }[] = [];
  for (const t of TAXONOMY) {
    out.push({ entry: t.type, query: query(t.words) });
    for (const s of t.subs) out.push({ entry: s.key, query: query(s.words.slice(0, 3)) });
  }
  return out;
}
