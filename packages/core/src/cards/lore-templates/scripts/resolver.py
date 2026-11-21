import re
# Extra aliases for link references used in the source text -> template id
EXTRA = {
 "faction": "faction", "factions": "faction", "faction template": "faction", "governance": "governance",
 "governance template": "governance", "local template": "settlement", "local": "settlement", "local's guide": "settlement",
 "realm dossier": "region", "region": "region", "regional codex": "region", "system architect": "solar-system",
 "system architect blueprint": "solar-system", "star codex": "star", "planetary codex": "planet",
 "celestial anomaly catalog": "celestial-poi", "terra firma atlas": "world-atlas", "galactic atlas": "sector-cluster",
 "district ledger": "district", "explorer's mark": "point-of-interest", "architect's floorplan": "interior",
 "event chronicle": "event", "historian's scroll": "event", "event": "event", "events": "event",
 "scholar's note": "lore-module", "lore": "lore-module", "lore module": "lore-module",
 "bard's song": "myth-legend-entry", "myth & legend": "myth-legend-entry", "myth": "myth-legend-entry",
 "oracle's decree": "prophecy", "prophecy": "prophecy", "unseen hand": "secret-conspiracy",
 "secrets & conspiracies": "secret-conspiracy", "secret & conspiracy": "secret-conspiracy",
 "horologist's compendium": "calendar", "time": "calendar", "calendar codex": "calendar",
 "loremaster's codex": "lore-history-guide", "culture": "culture", "culture template": "culture", "cultural codex": "culture",
 "theologian's scroll": "faith", "religion": "faith", "faith": "faith", "the altar: a faith codex": "faith",
 "deity": "deity", "the divine pantheon: a deity codex": "deity", "beyond the veil: an entity codex": "entity",
 "entity": "entity", "species": "race", "race": "race", "species template": "species-overview",
 "fauna": "fauna", "flora": "flora", "ecosystem": "ecosystem", "character": "character-profile",
 "character profile": "character-profile", "character template": "character-profile",
 "psychological profile": "psychological-profile", "sexual profile": "sexuality-profile",
 "physiological profile": "physiological-profile", "connection dossier": "connection-dossier",
 "adversary dossier": "foe", "persona compendium": "npc", "npc": "npc", "trap/puzzle codex": "trap-puzzle",
 "encounter": "encounter", "encounter codex": "encounter", "item templates": "items-overview", "item": "mundane-item",
 "mundane items": "mundane-item", "magic items": "magic-item", "artifacts and relics": "artifact",
 "modern tech": "modern-technology", "lost tech": "lost-technology", "bio-tec": "biotechnology", "bio-tech": "biotechnology",
 "magic system": "magic-system", "spell": "spell", "language": "language", "vehicle": "vehicle", "vehicle codex": "vehicle",
 "quest": "quest", "locations": "settlement", "factions": "faction", "artifact & relic": "artifact",
 "magic system": "magic-system", "technology": "technology-overview", "lore & setting": "lore-history-guide", "poi": "point-of-interest",
 "myth & legend": "myth-legend-entry", "religion": "faith", "player race stat block": "race", "adversary dossier": "foe", "adventure designer": "campaign-planning", "governance codex": "governance",
 "guild": "guild-corporation", "commerce": "commerce", "economics": "economics", "legal system": "legal-system",
}
def make_resolver(templates):
    alias = dict(EXTRA)
    for t in templates:
        alias[t["id"].replace('-', ' ')] = t["id"]
        alias[t["title"].lower()] = t["id"]
        dn = t["display_name"].lower()
        alias[dn] = t["id"]
        if ':' in dn: alias[dn.split(':')[0].strip()] = t["id"]
    def norm(s):
        s = s.lower().strip()
        s = re.sub(r'^(see:\s*|link to (the |a |an |relevant |any )?|the )', '', s)
        s = re.sub(r'\(s\)', '', s)
        s = re.sub(r'[:\-]\s*enter .*$', '', s)
        s = re.sub(r'\s*\(.*?\)\s*', ' ', s)
        s = re.sub(r'\s+placeholder$', '', s)
        s = re.sub(r'\s+(template|codex|entry|entries|blueprint|profile)s?$', '', s).strip()
        return s.strip(' .')
    def resolve(ref):
        r = ref.lower().strip()
        cands = [r, norm(r), re.sub(r'^the ', '', norm(r))]
        for part in re.split(r'\s+or\s+|,|/', r):
            cands.append(norm(part))
        for c in cands:
            if c in alias: return alias[c]
            if c.startswith('the ') and c[4:] in alias: return alias[c[4:]]
        return None
    return resolve
