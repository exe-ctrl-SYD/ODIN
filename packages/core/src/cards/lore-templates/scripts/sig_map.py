"""SIG assignments for templates that had no code in the source document's (abridged) SIG table.
Catalog = toolkit-catalog.v1.json from exe-ctrl-SYD/LoreEngine (identical blob 108e558 on main and core-split;
no toolkit-catalog.v2.json exists on any branch). status: catalog | proposed. confidence applies to catalog matches."""
CATALOG = {
 "wilderness-area": ("HEX", "high", "catalog 'Wildlands Hex'"),
 "district": ("DST", "high", "catalog 'District'"),
 "interior": ("INT", "high", "catalog 'Interior'"),
 "lore-index": ("LIX", "high", "catalog 'Lore Index'"),
 "prophecy": ("PRO", "high", "catalog 'Prophecy' (catalog merges Oracle's Decree + Laws of Divination)"),
 "secret-conspiracy": ("CON", "high", "catalog 'Conspiracy/Secret'"),
 "calendar": ("CAL", "high", "catalog 'Calendar / Time'"),
 "governance": ("GOV", "high", "catalog 'Governance'"),
 "guild-corporation": ("GLD", "high", "catalog 'Guild / Corporation'"),
 "illicit-trade": ("CRM", "high", "catalog 'Crime / Black Market'"),
 "education-healthcare": ("SOC", "high", "catalog 'Social Service'"),
 "legal-system": ("LAW", "high", "catalog 'Legal System'"),
 "commerce": ("COM", "high", "catalog 'Commerce / Economics' (catalog merges commerce + economics)"),
 "culinary": ("CUI", "high", "catalog 'Culinary'"),
 "entertainment": ("ENT", "high", "catalog 'Entertainment'"),
 "fashion": ("FAS", "high", "catalog 'Fashion'"),
 "art": ("ART", "high", "catalog 'Art'"),
 "entity": ("BEI", "high", "catalog 'Entity (Non-Deity)'"),
 "vehicle": ("VEH", "high", "catalog 'Vehicle Codex' (catalog notes it was supplemental)"),
 "magic-source": ("SRC", "high", "catalog 'The Source'"),
 "forbidden-magic": ("FMG", "high", "catalog 'Forbidden Magic'"),
 "homebrew-rules": ("RUL", "high", "catalog 'Homebrew Rule'"),
 "inventory-system": ("INV", "high", "catalog 'Inventory System'"),
 "spell-description": ("SPD", "high", "catalog 'Spell Description'"),
 "skill": ("SKL", "high", "catalog 'Skill'"),
 "perk-feat": ("FET", "high", "catalog 'Feat / Perk'"),
 "homebrew-mechanic": ("MEC", "high", "catalog 'Homebrew Mechanic'"),
 "combat-mechanics": ("CMB", "high", "catalog 'Combat Mechanics'"),
 "affliction": ("AFL", "high", "catalog 'Affliction'"),
 "biological-ability": ("BIA", "high", "catalog 'Biological Ability'"),
 "encounter": ("ENC", "high", "catalog 'Encounter'"),
 "adventure-site": ("ADS", "high", "catalog 'Adventure Site' (catalog files it under Locations)"),
 "treasure-generation": ("TRS", "high", "catalog 'Treasure Generation'"),
 "condition": ("CND", "high", "catalog 'Condition'"),
 "world-evolution": ("EVO", "high", "catalog 'World Evolution'"),
 "chapter-plan": ("CHP", "high", "catalog 'Chapter Planning'"),
 "theme": ("THM", "medium", "catalog 'Theme', but that catalog entry is the Narrative Structure codex with a theme section appended"),
}
PROPOSED = {
 "prophetic-system": ("DIV", "catalog folded Laws of Divination into PRO; split out so each template has its own code"),
 "economics": ("ECN", "catalog folded economics into COM; split out"),
 "narrative-structure": ("NST", "catalog folded it into THM ('NAR variant'); split out so Theme keeps THM"),
 "lore-history-guide": ("LHG", "guide page; not in catalog"),
 "species-overview": ("SPO", "overview; not in catalog"),
 "civilization-overview": ("CVO", "overview; not in catalog"),
 "faith-overview": ("FTO", "overview; not in catalog"),
 "technology-overview": ("TCO", "overview; not in catalog"),
 "items-overview": ("ITO", "overview; not in catalog"),
 "lost-technology": ("LTC", "not in catalog"),
 "modern-technology": ("TEC", "not in catalog"),
 "biotechnology": ("BIO", "not in catalog"),
 "campaign-planning": ("CPN", "not in catalog (CMP avoided: too close to CMB)"),
 "editing-checklist": ("EDC", "checklist; not in catalog"),
}
# Character add-on components: no own SIG (catalog had PHY/PSY/SEX/BEH; recorded, not used).
COMPONENTS = {
 "physiological-profile": "PHY", "psychological-profile": "PSY", "sexuality-profile": "SEX", "behavioral-profile": "BEH",
}
COMPONENT_OF = "character-profile"
# Manual regrouping of flattened outlines: template -> section_id -> {header_label: [child labels]}
GROUPS = {
 "combat-mechanics": {
  "fundamental_combat_loop": {
    "Initiative System": ["Method", "Tie-breaking", "Surprise Round Rules"],
    "Turn Structure": ["Actions Available", "Action Economy", "Movement Rules"],
    "Resolution Mechanic (Core Roll)": ["Dice Used", "Target Number/Difficulty Class (DC)", "Modifiers", "Critical Success/Failure Rules"],
    "Damage & Consequences": ["Damage Types", "Damage Calculation", "Health/HP System", "Status Conditions", "Death & Dying Rules"],
    "End of Combat": ["Conditions for Ending", "Post-Combat Effects"]},
  "combat_actions_options": {
    "Basic Actions": ["Attack", "Defend/Dodge", "Move", "Aid/Assist", "Interact with Environment"],
    "Advanced Actions": ["Grapple/Shove", "Disarm", "Feint/Demoralize", "Specific Skill Uses in Combat"],
    "Special Abilities & Powers": ["Character Class Abilities", "Spellcasting Rules", "Racial/Species Abilities", "Feats/Talents"],
    "Environmental Interactions": ["Cover/Concealment", "Obstacles/Hazards", "Destructible Terrain"]},
  "character_enemy_statistics": {
    "Player Character (PC) Stats Relevant to Combat": ["Attributes", "Combat Skills", "Defenses", "Offenses", "Resources"],
    "Non-Player Character (NPC) & Monster Stats": ["Simplified Stat Blocks vs. Full PC Stats", "Threat Levels/Challenge Ratings", "Unique Monster Abilities", "Minion Rules"]},
  "combat_encounter_design": {
    "Encounter Budget/Balance": ["Guidelines for Creating Challenging Encounters", "Adjusting Difficulty Mid-Combat"],
    "Objective-Based Encounters": ['Beyond "Kill All Enemies"'],
    "Environmental Factors": ["Impact of Terrain, Weather, Time of Day"],
    "Enemy Tactics & AI": ["Combat Encounter Design"]},
  "thematic_integration_mature_themes": {
    "Consequences of Violence": ["Beyond HP Loss", "Impact on NPCs and Communities"],
    "Depiction of Brutality & Gore": ["Level of Detail", "Trigger Warnings (if applicable)"],
    "Moral Dilemmas in Combat": ["Forced to Fight Innocents/Neutral Parties", "Using Questionable Tactics/Powers", "Thematic Integration & Mature Themes"],
    "The Allure & Cost of Power": ["Combat abilities that come with a price (physical, mental, spiritual)", "Thematic Integration & Mature Themes"],
    "Power Dynamics in Combat": ["Thematic Integration & Mature Themes"]},
 },
 "narrative-structure": {
  "the_three_act_structure": {
    "Act I": ["The Ordinary World", "The Inciting Incident", "The First Plot Point"],
    "Act II": ["Rising Action", "The Midpoint", "The Second Plot Point / Dark Night of the Soul"],
    "Act III": ["Pre-Climax", "The Climax", "The Denouement / Resolution"]},
 },
}
