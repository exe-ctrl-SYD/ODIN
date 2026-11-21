<!-- Generated from templates.json by scripts/render_md.py. Edit the JSON, not this file.
Heading ladder: # template | ## section | ### subsection | #### field (fields are always H4).
Under a field: description, then "Questions:" and "Examples:" lists. Metadata is in HTML comments (path = template.section[.subsection].field).
Category, sig, domains and flags are metadata on the template comment, not headings. -->

# Sector / Cluster
<!-- id: sector-cluster | category: Cosmic Bodies | kind: template | sig: SEC | sig_status: source | origin: source | domains: fiction, science -->

*Display name: The Galactic Atlas: A Sector & Cluster Guide*

Documents a large region of space containing multiple star systems and the phenomena, routes and powers that connect or divide them.

## Regional Identification
<!-- section: sector-cluster.regional_identification -->

#### Region Name / Designation
<!-- path: sector-cluster.regional_identification.region_name_designation | type: text -->

Examples:

- A cluster named after a mythological figure
- The Orion Spur (real astronomical feature)
- A frontier region named for its obscurity

#### Region Type
<!-- path: sector-cluster.regional_identification.region_type | type: text -->

Examples:

- Open Star Cluster
- Nebula
- Sector
- Galactic Arm
- Uncharted Expanse

#### Galactic Coordinates
<!-- path: sector-cluster.regional_identification.galactic_coordinates | type: text -->

Its general position in the galaxy.

#### Summary
<!-- path: sector-cluster.regional_identification.summary | type: text -->

A one-sentence pitch for the entire region.

Examples:

- A volatile frontier sector, rich in resources but plagued by pirates and cosmic storms

## Regional Directory & Star Map
<!-- section: sector-cluster.regional_directory_star_map -->

This section acts as a master list for all major points of interest within the region.

#### Key Solar Systems
<!-- path: sector-cluster.regional_directory_star_map.key_solar_systems | type: list -->

List the primary, fully-detailed solar systems in this region. System Name: Link to the Solar System template. System Name: Link to the Solar System template.

Links to: `solar-system`

#### Secondary / Undetailed Systems
<!-- path: sector-cluster.regional_directory_star_map.secondary_undetailed_systems | type: list -->

A brief list or count of less important systems that don't require a full blueprint, noting any key characteristics.

Examples:

- Approx. 30 uninhabited red dwarf systems

#### Major Interstellar POIs
<!-- path: sector-cluster.regional_directory_star_map.major_interstellar_pois | type: list -->

List significant anomalies that exist in the space between systems. POI Name: Link to the Celestial Point of Interest template.

Examples:

- A named black hole
- A relay station named after a moon

Links to: `celestial-poi`

#### The Star Map
<!-- path: sector-cluster.regional_directory_star_map.the_star_map | type: text -->

[This is the placeholder for the visual "star map". A map of this region showing the relative positions of the systems, POIs, and major hyperspace routes listed above.].

## Regional Dynamics & Astropolitics
<!-- section: sector-cluster.regional_dynamics_astropolitics -->

#### Dominant Factions & Territories
<!-- path: sector-cluster.regional_dynamics_astropolitics.dominant_factions_territories | type: link -->

Describe their areas of influence. Link to Faction / Group template(s).

Questions:

- Which major galactic powers, corporations, or alliances control or contest this region?

Links to: `faction`

#### Major Hyperspace Routes / Corridors
<!-- path: sector-cluster.regional_dynamics_astropolitics.major_hyperspace_routes_corridors | type: list -->

The main interstellar "highways" that connect the systems in this region and link them to the wider galaxy. Note their condition and safety.

#### Regional Governance & Law
<!-- path: sector-cluster.regional_dynamics_astropolitics.regional_governance_law | type: text -->

Questions:

- Is there an overarching authority, like a sector fleet or a council?
- Or is it a lawless, unaligned territory?

## Regional Narrative Data
<!-- section: sector-cluster.regional_narrative_data -->

#### Brief Regional History
<!-- path: sector-cluster.regional_narrative_data.brief_regional_history | type: text -->

The history of the region's exploration, colonization, major wars, and defining events.

#### Overarching Conflicts & Mysteries
<!-- path: sector-cluster.regional_narrative_data.overarching_conflicts_mysteries | type: text -->

Questions:

- What major plots, threats, or unanswered questions span this entire region of space?

#### Thematic Resonance
<!-- path: sector-cluster.regional_narrative_data.thematic_resonance | type: text -->

Questions:

- What theme does this entire sector of space represent?

Examples:

- The untamed and dangerous frontier
- The decaying heart of a forgotten empire
- A battleground for competing ideologies

# Solar System
<!-- id: solar-system | category: Cosmic Bodies | kind: template | sig: SYS | sig_status: source | origin: source | domains: fiction, science -->

*Display name: The System Architect: A Solar System Blueprint*

Acts as the hub entry for one star system, summarizing and linking to its stars, planets, satellites and points of interest.

## System Identification & Overview
<!-- section: solar-system.system_identification_overview -->

#### System Designation
<!-- path: solar-system.system_identification_overview.system_designation | type: text -->

Formal or common name of the system.

#### Galactic Coordinates / Location
<!-- path: solar-system.system_identification_overview.galactic_coordinates_location | type: text -->

Its position in the galaxy.

Examples:

- Orion Arm, Sector {number}
- Within a named nebula

#### Central Star(s) Link
<!-- path: solar-system.system_identification_overview.central_stars_link | type: text -->

full Star template entry/entries for the system's star(s).

#### System Configuration & Age
<!-- path: solar-system.system_identification_overview.system_configuration_age | type: text -->

Examples:

- Compact, stable, approx. 4.5 billion years old
- Young, chaotic, with protoplanetary discs still forming

#### Summary
<!-- path: solar-system.system_identification_overview.summary | type: text -->

A one-sentence pitch for the entire system.

Examples:

- A prosperous core system run by a corporate syndicate, built on the ruins of a forgotten alien empire

## System Directory
<!-- section: solar-system.system_directory -->

This section acts as a master list, linking to the detailed codex for each celestial body.

#### Inner System
<!-- path: solar-system.system_directory.inner_system | type: link -->

Bodies orbiting inside the main asteroid belt or habitable zone. Planet Name: Link to the Planet template. Planet Name: Link to the Planet template.

Links to: `planet`

#### Primary Asteroid Belt
<!-- path: solar-system.system_directory.primary_asteroid_belt | type: text -->

Celestial POI Catalog entry for the belt.

#### Habitable Zone / Mid-System
<!-- path: solar-system.system_directory.habitable_zone_mid_system | type: link -->

Planet Name: Link to the Planet template. Moon/Satellite Name: Satellite Ledger. Moon/Satellite Name: Satellite Ledger.

Links to: `planet`

#### Outer System
<!-- path: solar-system.system_directory.outer_system | type: link -->

Bodies orbiting beyond the main habitable zone. Planet Name: Link to the Planet template.

Links to: `planet`

#### Anomalies & Other POIs
<!-- path: solar-system.system_directory.anomalies_other_pois | type: list -->

List other notable points of interest not in a specific orbital lane. POI Name: Celestial POI Catalog.

## System-Wide Dynamics
<!-- section: solar-system.system_wide_dynamics -->

#### Major Factions & Territorial Control
<!-- path: solar-system.system_wide_dynamics.major_factions_territorial_control | type: link -->

Link to Faction / Group template(s).

Questions:

- Which factions hold significant influence across the system?
- Is territory clearly defined or contested?

Links to: `faction`

#### Primary Trade Routes & Travel
<!-- path: solar-system.system_wide_dynamics.primary_trade_routes_travel | type: text -->

Describe the main hyperspace lanes or travel corridors.

Questions:

- Are they safe?
- Heavily patrolled?
- Plagued by pirates?

#### System-Wide Governance & Law
<!-- path: solar-system.system_wide_dynamics.system_wide_governance_law | type: text -->

Questions:

- Is there a unified system-wide government or is it a collection of independent worlds?
- What are the general laws of travel and commerce?

## Narrative Data
<!-- section: solar-system.narrative_data -->

#### Brief System History
<!-- path: solar-system.narrative_data.brief_system_history | type: text -->

The overarching history of the system's discovery, colonization, major wars, and significant events that affected all its inhabitants.

#### System-Wide Conflicts
<!-- path: solar-system.narrative_data.system_wide_conflicts | type: text -->

The major ongoing tensions that define the system.

Examples:

- A cold war between the inner, corporate-run planets and the outer, independent colonies
- The entire system is under blockade by an external naval power

#### Central Mysteries
<!-- path: solar-system.narrative_data.central_mysteries | type: text -->

Overarching mysteries that span the system.

Examples:

- What is the origin of the perfectly uniform sensor ghosts that appear at the system's edge?
- Why are ships that stray from the established travel lanes disappearing without a trace?

## Media
<!-- block: media -->

- a System Orrery / Star Chart, showing the layout of all the celestial bodies and major travel routes

# Star
<!-- id: star | category: Cosmic Bodies | kind: template | sig: STR | sig_status: source | origin: source | domains: fiction, science -->

*Display name: The Star Codex: A Stellar Forge*

Describes a single star or multiple-star system: its physical properties, effects on nearby bodies and cultural significance.

## Stellar Identification
<!-- section: star.stellar_identification -->

#### Star Name / Designation
<!-- path: star.stellar_identification.star_name_designation | type: text -->

The formal astronomical name and any common or mythological names.

Examples:

- Cygnus X-1 (real X-ray binary)
- Sol
- A mythological epithet for a sky god's eye

#### Parent System
<!-- path: star.stellar_identification.parent_system | type: link -->

Link to the Solar System template that this star governs.

Links to: `solar-system`

#### Stellar Configuration
<!-- path: star.stellar_identification.stellar_configuration | type: text -->

If a multiple star system, you can duplicate the sections below for each star.

Examples:

- Solitary Star
- Binary System
- Trinary System

#### Summary
<!-- path: star.stellar_identification.summary | type: text -->

A one-sentence pitch.

Examples:

- A volatile and dying red giant whose frequent flares make local space travel a constant gamble

## Astronomical Data
<!-- section: star.astronomical_data -->

#### Spectral Class & Type
<!-- path: star.astronomical_data.spectral_class_type | type: text -->

Examples:

- G-type main-sequence (like Sol)
- Red Giant
- White Dwarf
- Neutron Star
- Pulsar
- Black Hole

#### Age & Life Cycle Stage
<!-- path: star.astronomical_data.age_life_cycle_stage | type: text -->

Examples:

- Young protostar
- Stable mid-life
- Late-life, expanding
- End-of-life, nearing supernova

#### Physical Characteristics
<!-- path: star.astronomical_data.physical_characteristics | type: text -->

Luminosity, Mass, Surface Temperature, and notable color.

#### Habitable Zone
<!-- path: star.astronomical_data.habitable_zone | type: text -->

Describe the "Goldilocks zone" of the star.

Questions:

- Is it narrow, wide, stable, or erratic?

## Unique Stellar Phenomena
<!-- section: star.unique_stellar_phenomena -->

#### Dominant "Space Weather"
<!-- path: star.unique_stellar_phenomena.dominant_space_weather | type: text -->

Note any unusually frequent or powerful stellar events.

Examples:

- Extreme solar flares
- Massive coronal mass ejections that disrupt communications
- Psionically charged solar winds

#### Exotic Emissions / Properties
<!-- path: star.unique_stellar_phenomena.exotic_emissions_properties | type: text -->

Questions:

- Does the star emit something other than normal light and radiation?

Examples:

- Tachyon radiation that causes temporal anomalies
- A magic-dampening field
- The source of all elemental fire magic in the system

#### Associated Anomalies
<!-- path: star.unique_stellar_phenomena.associated_anomalies | type: text -->

Questions:

- Are there any strange, permanent features connected to the star?

Examples:

- It is orbited by the shattered remains of a Dyson sphere
- Its light causes prophetic visions in sensitives
- A stable, permanent wormhole exists at its L4 Lagrange point

## Cultural & Astrological Significance
<!-- section: star.cultural_astrological_significance -->

#### Mythology & Naming
<!-- path: star.cultural_astrological_significance.mythology_naming | type: text -->

Questions:

- How did the star get its common name?
- What myths or religious stories do local civilizations tell about it?

#### Navigational Importance
<!-- path: star.cultural_astrological_significance.navigational_importance | type: text -->

Questions:

- Is it a key navigational beacon for interstellar travel, known as a "Lighthouse Star"?

#### Astrological Role
<!-- path: star.cultural_astrological_significance.astrological_role | type: text -->

Questions:

- What role does it play in local astrology or prophecy?

Examples:

- Its annual alignment with a specific planet is a major religious holiday
- Prophecies link its next flare cycle to the return of a forgotten king

## Narrative Data
<!-- section: star.narrative_data -->

#### Brief History
<!-- path: star.narrative_data.brief_history | type: text -->

Any significant historical events directly related to the star itself.

Examples:

- The 'Great Flare of '22' destroyed the system's first off-world colonies
- Its light was blocked for a year by a rogue nebula, causing a system-wide dark age

#### Core Conflicts & Mysteries
<!-- path: star.narrative_data.core_conflicts_mysteries | type: text -->

Current tensions or questions related to the star.

Examples:

- Rival corporations are fighting over a new method to harvest its exotic energy
- Scientists are trying to understand why the star is aging prematurely

## Media
<!-- block: media -->

- a stellar chart, spectral analysis graph, or artistic representation

# Planet
<!-- id: planet | category: Cosmic Bodies | kind: template | sig: PLN | sig_status: source | origin: source | domains: fiction, science -->

*Display name: The Planetary Codex: A Worldforger's Guide*

Describes a single planet in depth: astronomy, geology, climate, life, inhabitants and significance.

## Core Planetary Data
<!-- section: planet.core_planetary_data -->

#### Planet Name
<!-- path: planet.core_planetary_data.planet_name | type: text -->

Planet Name & any aliases.

#### System Link
<!-- path: planet.core_planetary_data.system_link | type: text -->

parent Solar System Template.

#### Orbital Position & Zone
<!-- path: planet.core_planetary_data.orbital_position_zone | type: text -->

Examples:

- 2nd of 5
- Inner Habitable Zone
- Outer Gas Belt

#### Planet Type
<!-- path: planet.core_planetary_data.planet_type | type: text -->

Examples:

- Terrestrial
- Gas Giant
- Chthonian Planet
- Ecumenopolis
- Artificial World

### Core Metrics
<!-- subsection: planet.core_planetary_data.core_metrics -->

#### Size (Diameter)
<!-- path: planet.core_planetary_data.core_metrics.size_diameter | type: text -->

#### Surface Gravity
<!-- path: planet.core_planetary_data.core_metrics.surface_gravity | type: text -->

Compared to a baseline.

Examples:

- 1.2 G

#### Orbital Period (Year Length)
<!-- path: planet.core_planetary_data.core_metrics.orbital_period_year_length | type: text -->

#### Rotation Period (Day Length)
<!-- path: planet.core_planetary_data.core_metrics.rotation_period_day_length | type: text -->

## Astrosphere & Geosphere
<!-- section: planet.astrosphere_geosphere -->

#### The Sky View
<!-- path: planet.astrosphere_geosphere.the_sky_view | type: text -->

Note number/color of sun(s), moons, visible nebulae, or rings.

Questions:

- What does the sky look like from the surface?

#### Atmosphere
<!-- path: planet.astrosphere_geosphere.atmosphere | type: text -->

Composition, density, breathability, and notable weather patterns like "acid rain" or "glass storms".

#### Geology & Landmasses
<!-- path: planet.astrosphere_geosphere.geology_landmasses | type: text -->

Tectonic activity, number and names of continents, major mountain ranges, and unique geological features.

#### Hydrosphere
<!-- path: planet.astrosphere_geosphere.hydrosphere | type: text -->

Percentage of surface water, names of oceans/major seas, and water composition.

Examples:

- Saline
- High in silica

#### Climate & Biomes
<!-- path: planet.astrosphere_geosphere.climate_biomes | type: text -->

Overall climate type.

Examples:

- Arid," "Ice Age," "Tropical," and a list of the planet's major biomes

## Biosphere & Native Life
<!-- section: planet.biosphere_native_life -->

#### Origin of Life
<!-- path: planet.biosphere_native_life.origin_of_life | type: text -->

Questions:

- Is life native, terraformed, or seeded from elsewhere?

#### Dominant Sapient Species
<!-- path: planet.biosphere_native_life.dominant_sapient_species | type: link -->

Link to the primary People / Sentient Species template(s).

Links to: `race`

#### Flora & Fauna Overview
<!-- path: planet.biosphere_native_life.flora_fauna_overview | type: link -->

General characteristics of plant and animal life. Note any particularly notable or dangerous species. Link to specific Flora or Fauna templates.

Links to: `flora`, `fauna`

#### Ecosystems & Biodiversity
<!-- path: planet.biosphere_native_life.ecosystems_biodiversity | type: text -->

A brief description of how the planet's ecosystems function.

Questions:

- Is biodiversity high or low?

## Sociosphere & Civilization
<!-- section: planet.sociosphere_civilization -->

#### Brief History
<!-- path: planet.sociosphere_civilization.brief_history | type: text -->

A summary of the planet's history, from early civilization to the present day.

#### Demographics
<!-- path: planet.sociosphere_civilization.demographics | type: text -->

Total population and the distribution of different sapient species.

#### Government & Law
<!-- path: planet.sociosphere_civilization.government_law | type: link -->

The planet-wide or dominant form of government. Link to Governance template.

Links to: `governance`

#### Major Factions
<!-- path: planet.sociosphere_civilization.major_factions | type: list -->

Key political, corporate, or religious groups vying for influence. Link to Faction / Group template(s).

Links to: `faction`

#### Major Settlements
<!-- path: planet.sociosphere_civilization.major_settlements | type: list -->

List the 3-5 most important cities or locations. Link to their Settlement template(s).

Links to: `settlement`

#### Economy & Industry
<!-- path: planet.sociosphere_civilization.economy_industry | type: text -->

Primary exports, imports, and major industries.

Examples:

- Exports: Unrefined ore, agricultural goods. Imports: High technology

#### Culture & Society
<!-- path: planet.sociosphere_civilization.culture_society | type: link -->

Dominant cultural norms, traditions, and social structures. Link to Culture template.

Links to: `culture`

## Planetary Features & Resources
<!-- section: planet.planetary_features_resources -->

#### Moons & Satellites
<!-- path: planet.planetary_features_resources.moons_satellites | type: list -->

List number and names. Link to any detailed Satellite Ledger entries.

#### Rings & Orbital Structures
<!-- path: planet.planetary_features_resources.rings_orbital_structures | type: text -->

Describe any planetary rings or major artificial structures in orbit.

Examples:

- A shattered moon forms a crystalline ring
- A named orbital defense platform

#### Key Resources
<!-- path: planet.planetary_features_resources.key_resources | type: list -->

The most valuable or strategic resources the planet possesses.

Examples:

- Rich deposits of a fictional element
- The only known source of a rare orchid
- A nexus of hyperspace lanes

## Narrative Data
<!-- section: planet.narrative_data -->

#### Core Conflicts
<!-- path: planet.narrative_data.core_conflicts | type: text -->

The primary sources of tension on the planet.

Examples:

- An ongoing war between two continents
- A rebellion against the ruling corporate entity
- A struggle against a hostile environment

#### Central Mysteries
<!-- path: planet.narrative_data.central_mysteries | type: text -->

Key unanswered questions about the planet.

Examples:

- The origin of the ancient, abandoned alien cities
- The cause of the spreading ecological blight

#### Thematic Resonance
<!-- path: planet.narrative_data.thematic_resonance | type: text -->

Questions:

- What themes does this planet or its societies represent in your story?

Examples:

- A world of untamed nature vs. encroaching industry
- A society grappling with the legacy of a devastating war

## Media
<!-- block: media -->

- a world map, political map, or planetary photograph

# Satellite (Moon / Station)
<!-- id: satellite | category: Cosmic Bodies | kind: template | sig: SAT | sig_status: source | origin: source | domains: fiction, science -->

*Display name: Satellite*

Describes a moon, space station, asteroid base or other orbital body smaller than a planet.

## Satellite Identification
<!-- section: satellite.satellite_identification -->

#### Designation
<!-- path: satellite.satellite_identification.designation | type: text -->

The name of the moon or station.

Examples:

- A moon with a native-language name
- A station named for protection
- A station named for a navigational feature

#### Parent Body
<!-- path: satellite.satellite_identification.parent_body | type: link -->

The planet or star it orbits. Link to the Planet template or Star template.

Links to: `planet`, `star`

#### Satellite Type
<!-- path: satellite.satellite_identification.satellite_type | type: text -->

Examples:

- Natural Moon (Terrestrial)
- Natural Moon (Barren)
- Artificial Station
- Asteroid Base
- Orbital Platform
- Ring Installation

#### Summary
<!-- path: satellite.satellite_identification.summary | type: text -->

A one-sentence pitch.

Examples:

- A low-gravity prison moon from which no one has ever escaped
- A bustling, lawless trade hub built into a hollowed-out asteroid

## Orbital & Physical Data
<!-- section: satellite.orbital_physical_data -->

#### Orbital Characteristics
<!-- path: satellite.orbital_physical_data.orbital_characteristics | type: text -->

Its period, distance from the parent body, and any notable features.

Examples:

- Tidally locked
- Decaying orbit
- Passes through the planetary rings

#### Core Metrics
<!-- path: satellite.orbital_physical_data.core_metrics | type: text -->

Size/Diameter, Surface Gravity, and a brief note on atmosphere.

Examples:

- None
- Thin, unbreathable
- Fully contained via life support

#### Terrain / Architecture
<!-- path: satellite.orbital_physical_data.terrain_architecture | type: text -->

For moons, describe key geography. For stations, describe the primary architectural style.

Examples:

- Crystalline plains
- Volcanic and unstable
- Utilitarian and modular
- Opulent and decorative

## Function & Society
<!-- section: satellite.function_society -->

#### Primary Purpose
<!-- path: satellite.function_society.primary_purpose | type: text -->

The main reason this satellite exists or is inhabited.

Examples:

- Military Outpost
- Mining Colony
- Scientific Research Station
- Penal Colony
- Trade Hub
- Shipyards
- Sacred Site

#### Demographics
<!-- path: satellite.function_society.demographics | type: text -->

Population size and species distribution.

#### Governance & Control
<!-- path: satellite.function_society.governance_control | type: link -->

Link to a Governance template or Faction / Group template.

Questions:

- Who runs the place?

Links to: `governance`, `faction`

#### Society & Culture
<!-- path: satellite.function_society.society_culture | type: text -->

A brief description of life here.

Examples:

- Strict military hierarchy
- A chaotic free-for-all of competing interests
- A quiet, monastic existence

#### Key Locations / Districts
<!-- path: satellite.function_society.key_locations_districts | type: list -->

List 2-3 important locations. For large, complex stations, link to individual Settlement template entries.

Links to: `settlement`

## Strategic & Economic Value
<!-- section: satellite.strategic_economic_value -->

#### Key Resources / Exports
<!-- path: satellite.strategic_economic_value.key_resources_exports | type: list -->

Questions:

- What does this place produce, control, or offer?

Examples:

- Refined Helium-3
- Secure data storage
- Zero-G manufacturing
- Ship repair and refueling

#### Defenses & Military Presence
<!-- path: satellite.strategic_economic_value.defenses_military_presence | type: text -->

Note any fleets, defense platforms, or garrisons.

Examples:

- Protected by the 3rd Sector Fleet
- Ringed with automated mass driver turrets

#### Strategic Importance
<!-- path: satellite.strategic_economic_value.strategic_importance | type: text -->

Questions:

- Why does this satellite matter?

Examples:

- Controls the only stable approach to the planet
- The only deep-space shipyard in the sector
- Provides a perfect surveillance position over a rival faction

## Narrative Data
<!-- section: satellite.narrative_data -->

#### Brief History
<!-- path: satellite.narrative_data.brief_history | type: text -->

A summary of its construction, colonization, or discovery and its most important historical events.

#### Core Conflicts & Mysteries
<!-- path: satellite.narrative_data.core_conflicts_mysteries | type: text -->

Current sources of tension, unanswered questions, or simmering plots.

#### Narrative Hooks
<!-- path: satellite.narrative_data.narrative_hooks | type: list -->

List 2-3 brief adventure ideas centered on this location.

## Media
<!-- block: media -->

- an orbital diagram, station layout, surface map, or concept art

# Celestial Point of Interest
<!-- id: celestial-poi | category: Cosmic Bodies | kind: template | sig: POI | sig_status: source | origin: source | domains: fiction, science -->

*Display name: The Celestial Anomaly Catalog: A POI Codex*

Describes a notable space location that is not a planet or star, such as a nebula, black hole, wormhole, megastructure or debris field.

## POI Identification & Classification
<!-- section: celestial-poi.poi_identification_classification -->

#### Designation
<!-- path: celestial-poi.poi_identification_classification.designation | type: text -->

The formal or common name of the POI.

Examples:

- A nebula named after a mythological figure
- A wormhole named after its discoverer
- A debris field named after a legendary monster

#### System Location
<!-- path: celestial-poi.poi_identification_classification.system_location | type: text -->

The Solar System it resides in, or its coordinates in interstellar/deep space.

#### POI Type
<!-- path: celestial-poi.poi_identification_classification.poi_type | type: text -->

Examples:

- Nebula
- Black Hole
- Wormhole
- Rogue Asteroid
- Debris Field
- Artificial Station
- Dyson Sphere Remnant
- Derelict Ship

#### Summary
<!-- path: celestial-poi.poi_identification_classification.summary | type: text -->

A one-sentence pitch for quick reference.

Examples:

- A volatile, resource-rich nebula where rival factions clash over mining rights

## Physical & Scientific Properties
<!-- section: celestial-poi.physical_scientific_properties -->

#### Dimensions / Scale
<!-- path: celestial-poi.physical_scientific_properties.dimensions_scale | type: text -->

Its approximate size.

Examples:

- Spans three astronomical units
- A cylindrical station 10km in length
- A singularity with an event horizon of 50,000 km

#### Composition
<!-- path: celestial-poi.physical_scientific_properties.composition | type: text -->

Questions:

- What is it made of?

Examples:

- Ionized hydrogen and exotic particles
- Primarily wreckage from First Expansion Era warships
- Unknown, reality-warping matter

#### Dominant Phenomena
<!-- path: celestial-poi.physical_scientific_properties.dominant_phenomena | type: text -->

The key scientific or magical effects within the POI.

Examples:

- Extreme gravitational lensing
- Frequent plasma storms
- Temporal distortions
- Zones of complete magic nullification

#### Resources & Exploitation
<!-- path: celestial-poi.physical_scientific_properties.resources_exploitation | type: text -->

Questions:

- What valuable materials, data, or energy can be found here?
- How is it harvested?

## Navigational & Tactical Information
<!-- section: celestial-poi.navigational_tactical_information -->

#### Navigational Hazards
<!-- path: celestial-poi.navigational_tactical_information.navigational_hazards | type: text -->

Questions:

- Why is this location difficult or dangerous to travel through?

Examples:

- Unpredictable gravity tides
- Hidden pockets of explosive gas
- Automated defense systems are still active
- Creatures that prey on starships

#### Safe Passages / Shelters
<!-- path: celestial-poi.navigational_tactical_information.safe_passages_shelters | type: text -->

Questions:

- Are there known safe routes, stable regions, or locations to take refuge within the POI?

#### Strategic Importance
<!-- path: celestial-poi.navigational_tactical_information.strategic_importance | type: text -->

Questions:

- Why would a faction want to control this location?

Examples:

- It contains the only stable wormhole in the sector
- It's a perfect ambush point on a major trade lane
- It's the only known source of a critical resource

## Lore & Significance
<!-- section: celestial-poi.lore_significance -->

#### Discovery & History
<!-- path: celestial-poi.lore_significance.discovery_history | type: text -->

Questions:

- Who first discovered or created it?
- What major historical events took place here?

#### Scientific / Mystical Significance
<!-- path: celestial-poi.lore_significance.scientific_mystical_significance | type: text -->

Questions:

- Is it a unique scientific marvel that draws researchers?
- A place of pilgrimage or dark legend?

#### Associated Factions & Inhabitants
<!-- path: celestial-poi.lore_significance.associated_factions_inhabitants | type: link -->

Link to Faction / Group template, Fauna template, or NPC template.

Questions:

- Who currently resides in or lays claim to this location?

Links to: `faction`, `fauna`, `npc`

## Story Hooks & Encounters
<!-- section: celestial-poi.story_hooks_encounters -->

#### Current Conflicts & Mysteries
<!-- path: celestial-poi.story_hooks_encounters.current_conflicts_mysteries | type: text -->

Questions:

- What is happening here now that could involve the players or characters?

Examples:

- Two factions are on the brink of war over a new resource discovery
- A research team has gone missing
- A strange signal has begun broadcasting from the POI's core

#### Encounter Seeds
<!-- path: celestial-poi.story_hooks_encounters.encounter_seeds | type: list -->

List 2-3 brief encounter ideas unique to this location.

Examples:

- Navigate a treacherous asteroid field while being pursued
- Negotiate with a strange, non-corporeal entity that lives in the nebula
- Survive a sudden plasma storm

## Mature Theme Integration
<!-- section: celestial-poi.mature_theme_integration | flag: shadow -->

#### Thematic Resonance
<!-- path: celestial-poi.mature_theme_integration.thematic_resonance | type: text -->

Visual Aids.

Questions:

- How does this POI express one of the world's core themes?

Examples:

- A massive debris field serves as a graveyard and monument to the horrors of a past war
- A beautiful but deadly nebula highlights the indifference of the cosmos to mortal life
- An abandoned station tells a story of ambition leading to catastrophe

## Media
<!-- block: media -->

- a star chart depiction, concept art, or a tactical map of the location

# World Atlas
<!-- id: world-atlas | category: Locations | kind: template | sig: WLD | sig_status: source | origin: source | domains: fiction, science -->

*Display name: The Terra Firma Atlas: A World Guide*

Describes an entire planet or world at the highest scale: continents, oceans, climate zones and global dynamics, linking to region entries.

## World Identification
<!-- section: world-atlas.world_identification -->

#### World Name
<!-- path: world-atlas.world_identification.world_name | type: text -->

The name of the world.

Examples:

- A fallen kingdom
- A named world
- Earth

#### Parent Planet Link
<!-- path: world-atlas.world_identification.parent_planet_link | type: link -->

The Planet template this world exists upon. This is the crucial link between our cosmic and terrestrial toolkits.

Links to: `planet`

#### World Summary
<!-- path: world-atlas.world_identification.world_summary | type: text -->

A one or two-sentence summary of the world's current state.

Examples:

- A world of warring continents, teetering on the brink of a magical apocalypse
- A peaceful, vibrant world just entering its industrial age

## World Directory & Map
<!-- section: world-atlas.world_directory_map -->

This section acts as a master list for the entire globe.

#### Major Continents / Regions
<!-- path: world-atlas.world_directory_map.major_continents_regions | type: list -->

List the primary continents, super-kingdoms, or regions of the world. Region Name: Link to the Region template. Region Name: Link to the Region template.

Links to: `region`

#### Major Oceans & Seas
<!-- path: world-atlas.world_directory_map.major_oceans_seas | type: list -->

List the oceans and great seas that separate the continents, with brief descriptions.

#### Global Geographical Features
<!-- path: world-atlas.world_directory_map.global_geographical_features | type: list -->

List any features that are world-scale.

Examples:

- An equatorial mountain range
- The Great Polar Ice Cap
- A vast chasm

#### The World Map
<!-- path: world-atlas.world_directory_map.the_world_map | type: text -->

[Placeholder for the full world map, showing the position of continents, oceans, major political borders, and global features.].

## Global Dynamics & Geopolitics
<!-- section: world-atlas.global_dynamics_geopolitics -->

#### Global Superpowers / Factions
<!-- path: world-atlas.global_dynamics_geopolitics.global_superpowers_factions | type: link -->

Link to relevant Faction / Group template(s).

Questions:

- Which nations, empires, or organizations operate on a global scale and influence world politics?

Links to: `faction`

#### Global Travel & Trade Routes
<!-- path: world-atlas.global_dynamics_geopolitics.global_travel_trade_routes | type: text -->

The primary oceanic shipping lanes, major airship routes, magical teleportation networks, etc., that connect the continents.

#### World-Level Threats & Conflicts
<!-- path: world-atlas.global_dynamics_geopolitics.world_level_threats_conflicts | type: text -->

Questions:

- What are the major conflicts, ancient evils, or existential threats that affect the entire planet, not just one region?

## Global Narrative Data
<!-- section: world-atlas.global_narrative_data -->

#### World History (Epochs)
<!-- path: world-atlas.global_narrative_data.world_history_epochs | type: text -->

The grand, overarching history of the world, broken down into major Ages or Epochs.

Examples:

- The Age of Myth
- An age of magic
- The Imperial Age

#### Creation Myth & Cosmogony
<!-- path: world-atlas.global_narrative_data.creation_myth_cosmogony | type: link -->

The world's primary origin story. Link to the main Myth & Legend Entry template.

Questions:

- How was the world made?

Links to: `myth-legend-entry`

#### Overarching Mysteries
<!-- path: world-atlas.global_narrative_data.overarching_mysteries | type: text -->

Mysteries that span the entire globe.

Examples:

- What is the origin of the Precursor ruins found on every continent?
- Why does magic seem to be fading from the world?

# Region
<!-- id: region | category: Locations | kind: template | sig: REG | sig_status: source | origin: source | domains: fiction, real-world, history -->

*Display name: The Realm Dossier : A Regional Codex*

Describes a large geographic and political area such as a continent, nation, province or territory, linking to the settlements and wild areas within it.

## Region Overview
<!-- section: region.region_overview -->

#### Region Name
<!-- path: region.region_overview.region_name | type: text -->

Name of the region.

#### Region Type
<!-- path: region.region_overview.region_type | type: text -->

Examples:

- Kingdom
- Empire
- Province
- Unclaimed Territory
- Geographic Region

#### Location in World
<!-- path: region.region_overview.location_in_world | type: text -->

Its position on the world map.

#### Summary
<!-- path: region.region_overview.summary | type: text -->

A one-sentence pitch for the region.

Examples:

- A rugged, sparsely-populated northern frontier rich in ore but plagued by harsh winters and territorial beast-clans

## Geography & Environment
<!-- section: region.geography_environment -->

#### Borders & Territory
<!-- path: region.geography_environment.borders_territory | type: text -->

Describe its political and natural borders.

#### Climate & Weather
<!-- path: region.geography_environment.climate_weather | type: text -->

The overall climate and any notable seasonal patterns or weather events.

#### Topography
<!-- path: region.geography_environment.topography | type: text -->

The general lay of the land.

Examples:

- Dominated by a jagged mountain range in the east, sloping down to fertile plains in the west

#### Biomes
<!-- path: region.geography_environment.biomes | type: list -->

List the major ecological biomes found in the region.

#### Key Geographic Features
<!-- path: region.geography_environment.key_geographic_features | type: list -->

List major rivers, mountains, lakes, or other natural wonders. Link to Point of Interest (Landmark) template for detailed descriptions.

Links to: `point-of-interest`

## Wilderness & Travel
<!-- section: region.wilderness_travel -->

#### Major Routes & Infrastructure
<!-- path: region.wilderness_travel.major_routes_infrastructure | type: text -->

Describe the primary roads, rivers, or trade routes that connect the major locations. Note their condition and safety level.

#### Wilderness Overview
<!-- path: region.wilderness_travel.wilderness_overview | type: text -->

Describe the general character of the untamed lands between settlements.

Questions:

- Is it dangerous, difficult to navigate, largely unexplored?

#### Regional Hex Map
<!-- path: region.wilderness_travel.regional_hex_map | type: text -->

[Placeholder for the master map of the region, composed of individual [Wildlands Atlas] hexes, showing the position of major locations and travel routes.].

## Inhabitants & Society
<!-- section: region.inhabitants_society -->

#### Population & Species
<!-- path: region.inhabitants_society.population_species | type: text -->

The approximate total population and the primary species that live here.

#### Dominant Cultures
<!-- path: region.inhabitants_society.dominant_cultures | type: link -->

Link to the major Culture template(s) that define the region's people.

Links to: `culture`

#### Major Factions
<!-- path: region.inhabitants_society.major_factions | type: list -->

The key political, religious, or criminal organizations operating across the region. Link to Faction / Group template(s).

Links to: `faction`

#### Governance
<!-- path: region.inhabitants_society.governance | type: link -->

The overarching political structure of the region. Link to Governance template.

Links to: `governance`

## Locations Directory
<!-- section: region.locations_directory -->

#### Major Settlements
<!-- path: region.locations_directory.major_settlements | type: list -->

List the most important cities, towns, and fortresses in the region. Link to their Settlement template entries. City Name - Link to the Settlement template. Town Name - Link to the Settlement template.

Links to: `settlement`

#### Major Landmarks
<!-- path: region.locations_directory.major_landmarks | type: list -->

List key dungeons, ruins, or other adventuring sites. Link to their Adventure Site template entries. Dungeon Name - Link to the Adventure Site template.

Links to: `adventure-site`

## Economy & Resources
<!-- section: region.economy_resources -->

#### Primary Exports & Imports
<!-- path: region.economy_resources.primary_exports_imports | type: list -->

Questions:

- What does the region produce for the wider world, and what does it need?

#### Key Natural Resources
<!-- path: region.economy_resources.key_natural_resources | type: list -->

The most important resources found in the region.

Examples:

- Iron ore
- Lumber
- Magical herbs
- Fertile farmland

## History & Lore
<!-- section: region.history_lore -->

#### Brief History
<!-- path: region.history_lore.brief_history | type: text -->

A summary of the region's most significant historical events.

#### Myths & Legends
<!-- path: region.history_lore.myths_legends | type: link -->

The most famous stories, legends, or prophecies associated with this region. Link to Myth & Legend Entry template.

Links to: `myth-legend-entry`

## Narrative Data
<!-- section: region.narrative_data -->

#### Core Conflicts
<!-- path: region.narrative_data.core_conflicts | type: text -->

The primary sources of large-scale tension in the region.

Examples:

- Border disputes with a neighboring kingdom
- Internal strife between noble houses
- A looming monster invasion

#### Thematic Resonance
<!-- path: region.narrative_data.thematic_resonance | type: text -->

Questions:

- What theme does this region represent in your story?

Examples:

- The last bastion of a dying empire
- A land of untamed, dangerous freedom
- A society collapsing under its own corruption

# Wilderness Area
<!-- id: wilderness-area | category: Locations | kind: template | sig: HEX | sig_status: catalog | origin: source | domains: fiction, real-world, games -->

*Display name: The Wildlands*

Describes one discrete wilderness area (for example a single map hex): terrain, hazards, inhabitants and landmarks.

## Hex Identification
<!-- section: wilderness-area.hex_identification -->

#### Hex Coordinates
<!-- path: wilderness-area.hex_identification.hex_coordinates | type: text -->

A grid reference for placement on a larger regional map.

Examples:

- Hex C4
- Map Grid 17.09

#### Parent Region
<!-- path: wilderness-area.hex_identification.parent_region | type: link -->

The Region template this area belongs to.

Examples:

- A barren highland

Links to: `region`

#### Primary Terrain Type
<!-- path: wilderness-area.hex_identification.primary_terrain_type | type: text -->

The dominant geography of this specific hex.

Examples:

- Dense Forest
- Rolling Hills
- Swamp
- Rocky Badlands
- Frozen Tundra
- Open Plains

#### Summary
<!-- path: wilderness-area.hex_identification.summary | type: text -->

A one-sentence description for quick reference.

Examples:

- A treacherous swamp hex with a hidden ruin at its center

## Travel & Navigation
<!-- section: wilderness-area.travel_navigation -->

#### Movement & Modifiers
<!-- path: wilderness-area.travel_navigation.movement_modifiers | type: text -->

How the terrain affects travel speed and effort.

Examples:

- Difficult terrain: all movement is halved
- Clear plains: no movement penalty
- Requires climbing gear to cross the ravine

#### Navigational Difficulty (DC)
<!-- path: wilderness-area.travel_navigation.navigational_difficulty_dc | type: text -->

The skill check DC required to successfully navigate through the hex without getting lost.

#### Consequences of Failure
<!-- path: wilderness-area.travel_navigation.consequences_of_failure | type: text -->

Questions:

- What happens on a failed navigation check?

Examples:

- Become lost and move one hex in a random direction
- Stumble into a pre-set environmental hazard
- Travel in circles, making no progress for the day

## Encounters & Discoveries
<!-- section: wilderness-area.encounters_discoveries -->

#### Random Encounter Table (d12)
<!-- path: wilderness-area.encounters_discoveries.random_encounter_table_d12 | type: link -->

A table of potential events, including creatures, NPCs, and environmental occurrences. Link to Foe template for creatures.

Links to: `foe`

#### 1-4
<!-- path: wilderness-area.encounters_discoveries.1_4 | type: text -->

Standard Fauna.

Examples:

- A pack of 2d4 Dire Wolves

#### 5-6
<!-- path: wilderness-area.encounters_discoveries.5_6 | type: text -->

Dangerous Predator.

Examples:

- A lone hybrid beast

#### 7-8
<!-- path: wilderness-area.encounters_discoveries.7_8 | type: text -->

Environmental Event.

Examples:

- A sudden
- Heavy downpour and flash flood

#### 9
<!-- path: wilderness-area.encounters_discoveries.9 | type: text -->

Benign Encounter.

Examples:

- A friendly
- But eccentric
- Hermit

#### 10
<!-- path: wilderness-area.encounters_discoveries.10 | type: text -->

Clue/Sign.

Examples:

- Strange tracks leading to a nearby hex

#### 11
<!-- path: wilderness-area.encounters_discoveries.11 | type: text -->

Minor Landmark.

Examples:

- An ancient
- Moss-covered statue

#### 12
<!-- path: wilderness-area.encounters_discoveries.12 | type: text -->

Major Landmark (See below).

#### Key Landmark / Set-Piece
<!-- path: wilderness-area.encounters_discoveries.key_landmark_set_piece | type: text -->

If there is a major, static location in this hex, describe it here. This is the hex's main "point of interest". Link to a more detailed Point of Interest (Landmark) template, Settlement template for a hidden village, or a full Adventure Site template for a dungeon.

Links to: `point-of-interest`, `settlement`, `adventure-site`

## Resources & Survival
<!-- section: wilderness-area.resources_survival -->

#### Foraging / Hunting DC
<!-- path: wilderness-area.resources_survival.foraging_hunting_dc | type: text -->

The skill check DC to find food and water for the day.

#### Available Resources
<!-- path: wilderness-area.resources_survival.available_resources | type: text -->

Questions:

- What can be found here?

Examples:

- Fresh water is plentiful from streams
- Edible berries are common (Spring/Summer)
- Notable Resource: A rare herb, a common healing herb, grows near the river
- No viable food sources

## Environmental Conditions
<!-- section: wilderness-area.environmental_conditions -->

#### Dominant Weather
<!-- path: wilderness-area.environmental_conditions.dominant_weather | type: text -->

The typical weather for this hex. Can be a small table for random daily weather.

#### Environmental Hazards
<!-- path: wilderness-area.environmental_conditions.environmental_hazards | type: text -->

Questions:

- Any persistent, non-encounter dangers?

Examples:

- Thorn-choked undergrowth
- Pockets of poisonous gas from geothermal vents
- Unstable cliffs prone to rockfalls
- Areas of haunting magical silence

## Media
<!-- block: media -->

- a small, hex-sized map showing the terrain, rivers, and the location of any Key Landmark

# Settlement
<!-- id: settlement | category: Locations | kind: template | sig: LOC | sig_status: source | origin: source | domains: fiction, real-world, history -->

*Display name: The Local's Guide: A Local Codex*

Describes a single settlement (village, town, city or metropolis) and the key people, places and conflicts within it.

## Local Overview
<!-- section: settlement.local_overview -->

#### Name
<!-- path: settlement.local_overview.name | type: text -->

Name of the settlement.

#### Settlement Type
<!-- path: settlement.local_overview.settlement_type | type: text -->

Examples:

- Metropolis
- Major City
- Town
- Village
- Fortress
- Outpost

#### Parent Region
<!-- path: settlement.local_overview.parent_region | type: link -->

Link to the Region template this settlement is in.

Links to: `region`

#### Summary
<!-- path: settlement.local_overview.summary | type: text -->

A one-sentence pitch.

Examples:

- A bustling port city built on the ruins of an older civilization, known for its cutthroat merchant guilds and the dangerous secrets buried below its streets

## Layout & Demographics
<!-- section: settlement.layout_demographics -->

#### Layout & Infrastructure
<!-- path: settlement.layout_demographics.layout_infrastructure | type: text -->

NEW) (Describe the physical layout.

Examples:

- Built on a circular plan with concentric walls
- A chaotic sprawl of unplanned streets

#### Demographics
<!-- path: settlement.layout_demographics.demographics | type: text -->

Total population and the distribution of different species/cultures.

## Society & Governance
<!-- section: settlement.society_governance -->

#### Government
<!-- path: settlement.society_governance.government | type: link -->

The local form of government. Link to Governance template.

Links to: `governance`

#### Leader(s)
<!-- path: settlement.society_governance.leaders | type: link -->

The official rulers of the settlement. Link to their NPC template(s).

Links to: `npc`

#### Law & Order
<!-- path: settlement.society_governance.law_order | type: text -->

Describe the nature of law enforcement.

Examples:

- Well-equipped and professional city watch
- Corrupt guards loyal only to the highest bidder
- Justice is handled by religious inquisitors

#### Key Factions
<!-- path: settlement.society_governance.key_factions | type: list -->

The major guilds, noble houses, gangs, or other groups vying for influence. Link to Faction / Group template(s).

Links to: `faction`

### Society & Culture
<!-- subsection: settlement.society_governance.society_culture -->

#### Public Life
<!-- path: settlement.society_governance.society_culture.public_life | type: text -->

Describe daily life, social etiquette, and major festivals.

#### Arts & Entertainment
<!-- path: settlement.society_governance.society_culture.arts_entertainment | type: text -->

Note popular art forms, theaters, arenas, etc.

#### Crime & Underworld
<!-- path: settlement.society_governance.society_culture.crime_underworld | type: text -->

The nature of organized crime, thieves' guilds, and black markets.

## Locations Directory
<!-- section: settlement.locations_directory -->

This section serves as a master list for all notable locations within the settlement.

#### Districts & Wards
<!-- path: settlement.locations_directory.districts_wards | type: list -->

NEW) (For large cities, list the major districts. Link to their District template entries. District Name - Link to the District template.

Links to: `district`

#### Major Landmarks
<!-- path: settlement.locations_directory.major_landmarks | type: list -->

List key monuments, parks, and natural features. Link to their Point of Interest (Landmark) template entries.

Links to: `point-of-interest`

#### Key Establishments
<!-- path: settlement.locations_directory.key_establishments | type: list -->

List the most important interactive buildings like taverns, guilds, and shops. Link to their Interior / Floorplan template entries.

Links to: `interior`

#### Adventure Sites
<!-- path: settlement.locations_directory.adventure_sites | type: list -->

List any dungeons or major adventuring locations within the city's bounds. Link to their Adventure Site template entries.

Links to: `adventure-site`

## Economy & Defenses
<!-- section: settlement.economy_defenses -->

#### Economy
<!-- path: settlement.economy_defenses.economy | type: text -->

Primary exports, imports, major industries, and general wealth level.

#### Defenses
<!-- path: settlement.economy_defenses.defenses | type: text -->

Describe the settlement's walls, garrisons, and other military assets.

## Narrative Data
<!-- section: settlement.narrative_data -->

#### Brief History
<!-- path: settlement.narrative_data.brief_history | type: text -->

A summary of the settlement's founding and most significant historical events.

#### Core Conflicts
<!-- path: settlement.narrative_data.core_conflicts | type: text -->

The primary sources of tension and plot within the location.

#### Thematic Resonance
<!-- path: settlement.narrative_data.thematic_resonance | type: text -->

Questions:

- What theme does this city represent?

Examples:

- A beacon of innovation and progress
- A decadent, slowly decaying monument to a lost golden age

## Media
<!-- block: media -->

- a City Map, with districts and key locations marked

# District
<!-- id: district | category: Locations | kind: template | sig: DST | sig_status: catalog | origin: source | domains: fiction, real-world -->

*Display name: The District Ledger: A Ward & Precinct Guide*

Describes one district, ward or neighborhood of a larger settlement, between city-level and building-level detail.

## District Identification
<!-- section: district.district_identification -->

#### District Name
<!-- path: district.district_identification.district_name | type: text -->

Examples:

- A wealthy district
- The lowest slum district
- The merchants' street
- A harbor district

#### Parent City
<!-- path: district.district_identification.parent_city | type: link -->

Link to the Settlement template for the city this district is a part of.

Links to: `settlement`

#### District Type / Flavor
<!-- path: district.district_identification.district_type_flavor | type: text -->

A short, evocative descriptor.

Examples:

- The nobles' quarter
- Industrial Slums
- Market District
- Docks
- The artisans' quarter
- Temple District
- Undercity

#### Summary
<!-- path: district.district_identification.summary | type: text -->

A one-sentence pitch.

Examples:

- A glittering, decadent district of noble manors, high-end boutiques, and dangerous political intrigue

## Demographics & Culture
<!-- section: district.demographics_culture -->

#### Population & Species Mix
<!-- path: district.demographics_culture.population_species_mix | type: text -->

The approximate population of the district and any notable ethnic or species enclaves.

#### Social Class & Atmosphere
<!-- path: district.demographics_culture.social_class_atmosphere | type: text -->

The dominant social class and the general feel of the streets.

Examples:

- Wealthy and orderly
- Impoverished and desperate
- Bustling and multicultural
- Eerily quiet and insular

#### District Culture
<!-- path: district.demographics_culture.district_culture | type: text -->

Questions:

- Any unique traditions, slang, festivals, or social norms specific to this district?
- What is the "word on the street"?

## Governance & Factions
<!-- section: district.governance_factions -->

#### District Authority
<!-- path: district.governance_factions.district_authority | type: link -->

Link to their NPC template.

Questions:

- Who is the official in charge of this district?
- A council member, a magistrate, a precinct captain?

Links to: `npc`

#### Law & Order
<!-- path: district.governance_factions.law_order | type: text -->

Questions:

- What is the nature of law enforcement here?
- City watch, private security, gang rule, or vigilante justice?

#### Dominant Factions
<!-- path: district.governance_factions.dominant_factions | type: link -->

Link to Faction / Group template(s).

Questions:

- Which guilds, gangs, noble houses, or other groups have their power base or headquarters here?

Links to: `faction`

## Key Locations Directory
<!-- section: district.key_locations_directory -->

This section serves as a mini-guide to the district's most important places.

#### Major Landmarks
<!-- path: district.key_locations_directory.major_landmarks | type: list -->

List 2-3 famous landmarks or public spaces. Link to Point of Interest (Landmark) template(s).

Links to: `point-of-interest`

#### Key Establishments
<!-- path: district.key_locations_directory.key_establishments | type: list -->

List 2-3 important interactive buildings, like the district's most popular tavern, a key guildhall, or a unique shop. Link to Interior / Floorplan template(s).

Links to: `interior`

#### Other Notable Locations
<!-- path: district.key_locations_directory.other_notable_locations | type: text -->

Briefly mention other places that define the district.

Examples:

- The old aqueduct
- The Black Market alley
- The artist's commune

## Narrative Data
<!-- section: district.narrative_data -->

#### District Conflicts
<!-- path: district.narrative_data.district_conflicts | type: text -->

Questions:

- What are the main sources of tension within or centered on this district?

Examples:

- A brutal turf war between two gangs
- Merchants are protesting new taxes levied by the council
- A series of bizarre murders has the populace terrified

#### Secrets & Story Hooks
<!-- path: district.narrative_data.secrets_story_hooks | type: list -->

List 2-3 adventure ideas that are based in this district.

Questions:

- What's going on beneath the surface?

## Media
<!-- block: media -->

- a district-level map, showing major streets and the location of key landmarks
- # Point of Interest

# Point of Interest (Landmark)
<!-- id: point-of-interest | category: Locations | kind: template | sig: LMK | sig_status: source | version: 2.0 | origin: source | domains: fiction, real-world -->

*Display name: The Explorer's Mark (Version 2.0): A Point of Interest Codex*

Describes a single landmark, monument, natural feature or site that serves as a backdrop or focus, without needing a full floorplan.

## POI Overview
<!-- section: point-of-interest.poi_overview -->

#### Name
<!-- path: point-of-interest.poi_overview.name | type: text -->

Name of the Point of Interest.

#### POI Type
<!-- path: point-of-interest.poi_overview.poi_type | type: text -->

Examples:

- Monument
- Statue
- Ruin
- Natural Wonder
- Unique Building (Exterior)
- Public Square

#### Parent Location
<!-- path: point-of-interest.poi_overview.parent_location | type: link -->

The Settlement template, District template, or Wildlands Atlas where this POI is found.

Links to: `settlement`, `district`

#### Summary
<!-- path: point-of-interest.poi_overview.summary | type: text -->

NEW) (A one-sentence pitch.

Examples:

- A colossal, ancient statue of a forgotten king that is said to weep on the eve of a great battle

## Description
<!-- section: point-of-interest.description -->

#### Physical Description
<!-- path: point-of-interest.description.physical_description | type: text -->

A detailed description of what the POI looks like.

#### Sensory Details & Atmosphere
<!-- path: point-of-interest.description.sensory_details_atmosphere | type: text -->

The sounds, smells, and general feeling of the place.

Examples:

- The air is still and cold
- The constant roar of the waterfall is deafening
- It smells of old stone and ozone

#### Read-Aloud Text
<!-- path: point-of-interest.description.read_aloud_text | type: text -->

NEW) (A pre-written block of text to describe the POI when characters first encounter it.

## History & Purpose
<!-- section: point-of-interest.history_purpose -->

#### History & Lore
<!-- path: point-of-interest.history_purpose.history_lore | type: text -->

Questions:

- Who built or created it, and why?
- What key historical events happened here?

#### Original & Current Function
<!-- path: point-of-interest.history_purpose.original_current_function | type: text -->

Questions:

- What was its original purpose, and what is its purpose now?

Examples:

- Originally a watchtower, it now serves as a nesting ground for griffons

## Secrets & Story Hooks
<!-- section: point-of-interest.secrets_story_hooks -->

#### Public Knowledge & Legends
<!-- path: point-of-interest.secrets_story_hooks.public_knowledge_legends | type: text -->

Questions:

- What do the locals and history books say about this place?

#### Hidden Secrets
<!-- path: point-of-interest.secrets_story_hooks.hidden_secrets | type: text -->

The truth or a deeper mystery behind the public story.

Examples:

- The statue is not of a king, but of an imprisoned god
- There is a coded inscription on the base that reveals a hidden treasure

#### Narrative Hooks
<!-- path: point-of-interest.secrets_story_hooks.narrative_hooks | type: list -->

List 2-3 brief quest ideas centered on this POI.

## Inhabitants & Associations
<!-- section: point-of-interest.inhabitants_associations -->

#### Associated Inhabitants
<!-- path: point-of-interest.inhabitants_associations.associated_inhabitants | type: link -->

Link to their NPC template or Foe template.

Questions:

- Are any specific people or creatures associated with this place?
- A guardian, a hermit, a monster that lairs nearby?

Links to: `npc`, `foe`

## Narrative Data
<!-- section: point-of-interest.narrative_data -->

#### Thematic Resonance
<!-- path: point-of-interest.narrative_data.thematic_resonance | type: text -->

Questions:

- How does this landmark reinforce a local or regional theme?

Examples:

- The crumbling war hero's monument represents the city's fading glory

## Clarification Note
<!-- section: point-of-interest.clarification_note -->

#### Workflow Note
<!-- path: point-of-interest.clarification_note.workflow_note | type: text -->

For an interactive social hub with a detailed interior (like a tavern or guildhall), use the Interior template. For a multi-room, explorable "dungeon" with numerous encounters, use the Adventure Site template.

# Interior / Floorplan
<!-- id: interior | category: Locations | kind: template | sig: INT | sig_status: catalog | origin: source | domains: fiction, real-world -->

*Display name: The Architect's Floorplan: An Interior Codex*

Describes the interior of a single significant building, room by room, along with its occupants and atmosphere.

## Building Identification
<!-- section: interior.building_identification -->

#### Building Name
<!-- path: interior.building_identification.building_name | type: text -->

Examples:

- An upscale tavern
- A local smithy
- The archive

#### Parent Location
<!-- path: interior.building_identification.parent_location | type: link -->

The Settlement template or District template where this building is located.

Links to: `settlement`, `district`

#### Building Type
<!-- path: interior.building_identification.building_type | type: text -->

Examples:

- Tavern/Inn
- Shop (Specify type)
- Guildhall
- Temple
- Private Residence
- Government Building

#### Summary
<!-- path: interior.building_identification.summary | type: text -->

A one-sentence pitch.

Examples:

- A quiet, dusty bookstore whose elderly owner is a retired master spy
- A rowdy dockside tavern that serves as an unofficial headquarters for the local smugglers' guild

## Proprietors & Personnel
<!-- section: interior.proprietors_personnel -->

#### Owner / Proprietor
<!-- path: interior.proprietors_personnel.owner_proprietor | type: link -->

Link to their NPC template.

Questions:

- Who owns or runs the establishment?

Links to: `npc`

#### Key Staff / Inhabitants
<!-- path: interior.proprietors_personnel.key_staff_inhabitants | type: list -->

List other important employees or residents. Link to their NPC template(s).

Links to: `npc`

#### Notable Patrons / Regulars
<!-- path: interior.proprietors_personnel.notable_patrons_regulars | type: list -->

This is great for recurring NPCs.

Questions:

- Who is almost always found here?

Examples:

- The off-duty Watch Captain
- The gossip-mongering bard
- The quiet scholar in the corner

## Layout & Ambiance
<!-- section: interior.layout_ambiance -->

#### General Description & Ambiance
<!-- path: interior.layout_ambiance.general_description_ambiance | type: text -->

The "read-aloud" text for when characters first enter. Describe the mood, the smells, the sounds.

Examples:

- Cozy and welcoming, smelling of pipe smoke and ale
- Sterile and silent, with the faint odor of ozone
- Chaotic and loud, filled with shouting merchants

#### Key Areas / Rooms
<!-- path: interior.layout_ambiance.key_areas_rooms | type: list -->

A brief, bulleted list describing the main rooms. This serves as a simple key for the floorplan.

Examples:

- 1. Common Room: Main bar
- Several tables
- Large hearth. 2. Kitchen: Busy and hot. 3. Private Room: Small
- Discreet room for meetings

#### Floorplan / Map
<!-- path: interior.layout_ambiance.floorplan_map | type: text -->

[Placeholder for a visual map of the building's interior].

## Function & Services
<!-- section: interior.function_services -->

#### Primary Purpose
<!-- path: interior.function_services.primary_purpose | type: text -->

The building's main function in the community.

#### Goods / Services Offered
<!-- path: interior.function_services.goods_services_offered | type: text -->

Be specific.

Questions:

- What can be bought or done here?

Examples:

- Ale and food
- Blacksmithing and weapon repair
- Access to historical archives
- Lodging for the night

#### Prices & Quality
<!-- path: interior.function_services.prices_quality | type: text -->

Examples:

- Cheap and watered-down
- Expensive but the best quality in town
- Services are paid for in favors, not coin

## Secrets & Story Hooks
<!-- section: interior.secrets_story_hooks -->

#### Public Knowledge & Rumors
<!-- path: interior.secrets_story_hooks.public_knowledge_rumors | type: text -->

Questions:

- What do the locals say about this place?

Examples:

- They say the owner won the deed in a card game
- Best ale this side of the mountains
- People say strange lights are seen in the windows after dark

#### Hidden Secrets
<!-- path: interior.secrets_story_hooks.hidden_secrets | type: text -->

The truth behind the rumors.

Questions:

- What's really going on?

Examples:

- The cellar has a secret entrance to the thieves' guild
- The owner is an informant for the Crown
- A ghost haunts the attic room

#### Narrative Hooks
<!-- path: interior.secrets_story_hooks.narrative_hooks | type: list -->

List 2-3 brief quest ideas that could start, progress, or end in this location.

# Lore & History Toolkit Guide
<!-- id: lore-history-guide | category: Lore & History | kind: guide | sig: LHG | sig_status: proposed | origin: source | domains: fiction, history, research -->

*Display name: The Scrolls of the Ages: Lore & History*

Explains how the history and lore templates fit together, separating objective record from cultural narrative and hidden truth.

## General
<!-- section: lore-history-guide.general -->

#### Surveying the Site
<!-- path: lore-history-guide.general.surveying_the_site | type: text -->

The Foundational Tools.

#### The Lore & History Toolkit (Lore & Setting)
<!-- path: lore-history-guide.general.the_loremasters_codex_lore_setting | type: text -->

This is your initial site survey. It's the high-level overview that defines the fundamental truths of your universe—its core concepts, cosmological laws, and the grand epochs of its history.

#### The Calendar template (Time)
<!-- path: lore-history-guide.general.the_horologists_compendium_time | type: text -->

This is your carbon dating kit. Before you can understand history, you must define how it is measured. Use this to create your calendars, ages, and the very rhythm of the years.

#### The Factual Record
<!-- path: lore-history-guide.general.the_factual_record | type: text -->

Unearthing the Artifacts.

#### The Event template (Event Chronicle)
<!-- path: lore-history-guide.general.the_historians_scroll_event_chronicle | type: text -->

This tool is for documenting a single, major discovery—a great battle, a political treaty, a magical cataclysm. It details the objective facts of a specific, significant historical event.

#### The Lore Module template (Lore)
<!-- path: lore-history-guide.general.the_scholars_note_lore | type: text -->

This is for a detailed analysis of a smaller find. Use it for a focused entry on a single, specific topic, such as the properties of a rare metal, the genealogy of a royal family, or the principles of a specific magical theory.

#### The Cultural Echoes
<!-- path: lore-history-guide.general.the_cultural_echoes | type: text -->

Deciphering the Story on the Walls.

#### The Myth & Legend Entry template (Myth & Legend)
<!-- path: lore-history-guide.general.the_bards_song_myth_legend | type: text -->

These are the murals, songs, and epic poems you find in the ruins. They document what people believe about the past. A myth may be based on a real event from a Event template, but twisted by time and culture into a grander, more moralizing tale.

#### The Prophecy template (Prophecy)
<!-- path: lore-history-guide.general.the_oracles_decree_prophecy | type: text -->

These are the cryptic warnings you find inscribed on ancient walls, pointing not to the past, but to the future. Use this to document the omens and prophecies that create suspense and drive your narrative forward.

#### The Hidden Chambers
<!-- path: lore-history-guide.general.the_hidden_chambers | type: text -->

The Secrets Below the Surface.

#### The Secret / Conspiracy template (Secrets & Conspiracies)
<!-- path: lore-history-guide.general.the_unseen_hand_secrets_conspiracies | type: text -->

This is the tool for mapping the secret passages and hidden chambers of your dig site. Use it to detail the conspiracies, hidden truths, and secret societies that operate in the shadows of the known world, creating a layer of intrigue and mystery.

# Lore Topic Index
<!-- id: lore-index | category: Lore & History | kind: index | sig: LIX | sig_status: catalog | origin: source | domains: fiction, research, any -->

*Display name: The Loremaster's Index: A Directory of Histories & Truths*

A topic index that groups related lore entries (events, lore modules, timekeeping, myths, prophecies, secrets) under one subject heading.

## Entry
<!-- section: lore-index.entry -->

#### Topic
<!-- path: lore-index.entry.topic | type: text -->

Enter Topic Name Here.

Examples:

- A war against dragons
- The founding of an empire
- The nature of a setting-specific energy substance

#### Summary
<!-- path: lore-index.entry.summary | type: text -->

A brief, one-to-three sentence overview of this specific topic.

#### Key Factual Entries
<!-- path: lore-index.entry.key_factual_entries | type: list -->

#### Events
<!-- path: lore-index.entry.events | type: link -->

Link to the Event template: Enter Specific Event Name.

Links to: `event`

#### Lore
<!-- path: lore-index.entry.lore | type: link -->

Link to the Lore Module template: Enter Specific Lore Entry Title.

Links to: `lore-module`

#### Time
<!-- path: lore-index.entry.time | type: link -->

Link to the Calendar / Timekeeping template: Enter Relevant Age/Epoch.

Links to: `calendar`

#### Associated Cultural Narratives
<!-- path: lore-index.entry.associated_cultural_narratives | type: text -->

#### Myths & Legends
<!-- path: lore-index.entry.myths_legends | type: link -->

Link to the Myth & Legend Entry template: Enter Specific Myth Name.

Links to: `myth-legend-entry`

#### Prophecies
<!-- path: lore-index.entry.prophecies | type: link -->

Link to the Prophecy template: Enter Specific Prophecy Name.

Links to: `prophecy`

#### Connected Secrets & Conspiracies
<!-- path: lore-index.entry.connected_secrets_conspiracies | type: text -->

#### Secrets
<!-- path: lore-index.entry.secrets | type: link -->

Link to the Secret / Conspiracy template: Enter Specific Secret/Conspiracy Name.

Links to: `secret-conspiracy`

# Lore Module
<!-- id: lore-module | category: Lore & History | kind: template | sig: LOR | sig_status: source | origin: source | domains: fiction, history, research -->

*Display name: Scrolls of Forgotten Ages: A Lore Module Template*

Records one significant body of knowledge, historical period or truth about the setting, including what is known, believed and hidden.

## Lore Module Identification
<!-- section: lore-module.lore_module_identification -->

#### Title/Subject of Lore
<!-- path: lore-module.lore_module_identification.title_subject_of_lore | type: text -->

Examples:

- An age without starlight
- A heresy named after its founder
- The Mechanics of Soul-Binding
- A crop blight remembered by its year
- The lost prophecies of a priesthood

#### Category of Lore
<!-- path: lore-module.lore_module_identification.category_of_lore | type: text -->

Examples:

- Historical Era/Event
- Lost Civilization
- Magical Doctrine/Phenomenon
- Cosmic Principle
- Secret Society's History
- Forbidden Knowledge
- Ancient Mystery
- Mythic Cycle
- Geographical Anomaly

#### General Era/Current Relevance
<!-- path: lore-module.lore_module_identification.general_era_current_relevance | type: text -->

Questions:

- When was/is this lore most pertinent?
- Is it ancient history, a current unfolding secret, or a future prophecy?

#### Secrecy/Obscurity Level
<!-- path: lore-module.lore_module_identification.secrecy_obscurity_level | type: text -->

Examples:

- Common knowledge (perhaps misunderstood)
- Known only to scholars
- Guarded secret of a specific cult/faction
- Forbidden and heretical truth
- Fragmented and lost to time

## Genesis & Core Nature
<!-- section: lore-module.genesis_core_nature -->

#### Origin Story / Root Cause
<!-- path: lore-module.genesis_core_nature.origin_story_root_cause | type: text -->

Questions:

- How did this piece of lore come into being?
- What event, entity, discovery, or philosophical shift birthed it?

#### Fundamental Principles / Characteristics
<!-- path: lore-module.genesis_core_nature.fundamental_principles_characteristics | type: text -->

Questions:

- What are its defining truths, laws, features, or core tenets?
- What is its essential nature?

#### Known Manifestations / Observable Effects
<!-- path: lore-module.genesis_core_nature.known_manifestations_observable_effects | type: text -->

Questions:

- How does this lore tangibly or intangibly impact the world, individuals, society, magic, or the fabric of reality?

#### Associated Symbols, Omens, or Tell-Tale Signs
<!-- path: lore-module.genesis_core_nature.associated_symbols_omens_or_tell_tale | type: text -->

Questions:

- Are there specific symbols, recurring omens, or unique indicators associated with this lore?

## Historical Context & Evolution
<!-- section: lore-module.historical_context_evolution -->

#### Key Historical Periods of Influence
<!-- path: lore-module.historical_context_evolution.key_historical_periods_of_influence | type: text -->

Questions:

- When did this lore emerge, flourish, become suppressed, get twisted, or get rediscovered?

#### Significant Figures, Groups, or Civilizations Involved
<!-- path: lore-module.historical_context_evolution.significant_figures_groups_or | type: text -->

Questions:

- Who were the key players connected to this lore – its creators, its victims, its guardians, its exploiters, its champions, or those who sought to destroy it?

#### Evolution of Understanding or Misinterpretation Over Time
<!-- path: lore-module.historical_context_evolution.evolution_of_understanding_or | type: text -->

Questions:

- How has the common or scholarly understanding of this lore changed?
- Have truths been lost, embellished, or deliberately corrupted?

#### Lingering Legacies, Curses, Blessings, or Unforeseen Consequences
<!-- path: lore-module.historical_context_evolution.lingering_legacies_curses_blessings_or | type: text -->

Consider inherited traumas, generational curses tied to past atrocities or pacts, or societal scars that manifest in current prejudices or fears.

Questions:

- What enduring impact has this lore left on the world, its people, or specific bloodlines/locations?

## Societal & Cultural Impact
<!-- section: lore-module.societal_cultural_impact -->

#### Influence on Beliefs, Values & Taboos
<!-- path: lore-module.societal_cultural_impact.influence_on_beliefs_values_taboos | type: text -->

Questions:

- Has this lore shaped moral codes, created deep-seated societal fears, or defined cultural taboos related to power, sexuality, death, magic, authority, or specific actions?

#### Role in Justifying Power Structures, Oppression, or Liberation
<!-- path: lore-module.societal_cultural_impact.role_in_justifying_power_structures | type: text -->

Questions:

- Is this lore (or its interpretation) used to legitimize rulers, subjugate certain groups, justify wars, or, conversely, inspire movements for freedom or radical change?

#### Impact on Rituals, Traditions, & Social Mores
<!-- path: lore-module.societal_cultural_impact.impact_on_rituals_traditions_social | type: text -->

Questions:

- Are there specific cultural practices, festivals, or societal rules directly stemming from this lore?
- Do these involve elements relevant to Mature themes ?

Examples:

- Rites of passage involving pain or sexual awakening
- Traditions born from past sacrifices or betrayals
- Societal acceptance/condemnation of certain desires based on this lore

#### Fuel for Conflict, Persecution, or Rebellion
<!-- path: lore-module.societal_cultural_impact.fuel_for_conflict_persecution_or | type: text -->

Questions:

- Has this lore been the cause of wars, inquisitions, witch hunts, or the foundation for revolutionary ideologies or heretical movements that challenge the status quo, often with brutal consequences?

## Magical, Supernatural, or Esoteric Dimensions
<!-- section: lore-module.magical_supernatural_or_esoteric -->

#### Supernatural, Supernatural, or Esoteric Dimensions
<!-- path: lore-module.magical_supernatural_or_esoteric.magical_supernatural_or_esoteric | type: text -->

Questions:

- Connection to Specific Magical Energies, Deities, Otherworldly Entities, or Planar Realities
- Powers, Artifacts, Creatures, or Unique Abilities Associated with or Derived from this Lore
- Does this Lore Grant Access to Forbidden or Dangerous Power/Knowledge?
- What is the allure?
- What are the true costs, risks, or moral compromises involved in seeking or wielding it?
- Psychological, Spiritual, or Physical Impact on Those Who Delve Deeply or Are Touched By It

Examples:

- Madness
- Enlightenment
- Profound despair
- Physical transformation
- Soul-binding
- Possession
- Ecstatic revelation
- Moral decay

## Mysteries, Secrets & Unanswered Questions
<!-- section: lore-module.mysteries_secrets_unanswered_questions -->

#### Mysteries, Secrets & Unanswered Questions
<!-- path: lore-module.mysteries_secrets_unanswered_questions.mysteries_secrets_unanswered_questions | type: text -->

Questions:

- What is Still Unknown, Deliberately Concealed, or Lost to Time about this Lore?

#### Contradictory Accounts, Competing Theories, or Heretical Interpretations
<!-- path: lore-module.mysteries_secrets_unanswered_questions.contradictory_accounts_competing | type: text -->

#### Potential for Discovery or Rediscovery & Its Likely Ramifications
<!-- path: lore-module.mysteries_secrets_unanswered_questions.potential_for_discovery_or_rediscovery | type: text -->

Questions:

- What would happen if the full truth of this lore were revealed or its lost elements found?

#### Narrative Hooks
<!-- path: lore-module.mysteries_secrets_unanswered_questions.hooks_for_investigation_adventure_or | type: text -->

## Thematic Resonance & Narrative Function
<!-- section: lore-module.thematic_resonance_narrative_function -->

#### Thematic Resonance & Narrative Function
<!-- path: lore-module.thematic_resonance_narrative_function.thematic_resonance_narrative_function | type: text -->

Questions:

- What Core Themes (Especially Mature Themes) Does This Lore Explore or Embody?
- How Can This Lore Drive Plot or Character Development?

Examples:

- The corrupting nature of ancient secrets
- The price of ambition
- Cycles of violence and vengeance
- Inherited trauma
- The meaning of sacrifice
- The ambiguity of good and evil
- The fragility of truth
- The allure of the forbidden
- As a central mystery
- A source of perilous power
- A catalyst for societal upheaval
- A dark secret that a character must protect or expose
- The root of a character's curse or destiny

## Supporting Details & Visuals
<!-- section: lore-module.supporting_details_visuals -->

#### Related Codex Entries
<!-- path: lore-module.supporting_details_visuals.related_codex_entries | type: text -->

Link to relevant Races, Civilizations, Factions, Deities, Characters, Artifacts, Events, Locations, etc., to show interconnectedness.

#### Supporting Details & Visuals
<!-- path: lore-module.supporting_details_visuals.supporting_details_visuals | type: text -->

# Myth & Legend Analysis
<!-- id: myth-legend-analysis | category: Lore & History | kind: template | sig: MYT | sig_status: source | origin: source | domains: fiction, history, research -->

*Display name: Whispers of Antiquity: A Myth & Legend Codex*

Analyzes a myth or legend in depth: narrative, themes, variants, historical basis and influence on society.

## Myth/Legend Identification
<!-- section: myth-legend-analysis.myth_legend_identification -->

#### Title(s) of the Story
<!-- path: myth-legend-analysis.myth_legend_identification.titles_of_the_story | type: text -->

Questions:

- What is its most common name?
- Are there regional variants or scholarly titles?

#### Originating Culture(s) & Supposed Era
<!-- path: myth-legend-analysis.myth_legend_identification.originating_cultures_supposed_era | type: text -->

Questions:

- Which civilization(s) primarily tell this tale?
- When is it believed to have originated or taken place?

#### Type of Narrative
<!-- path: myth-legend-analysis.myth_legend_identification.type_of_narrative | type: text -->

Examples:

- Creation Myth
- Heroic Epic
- Cautionary Tale
- Explanatory Myth (for natural phenomena, social customs, etc.)
- Divine Romance/Tragedy
- Monster Lore
- Prophetic Legend
- Founding Myth of a city/dynasty

#### Perceived Truth/Status Within Cultures
<!-- path: myth-legend-analysis.myth_legend_identification.perceived_truth_status_within_cultures | type: text -->

Examples:

- Considered sacred and literal history
- An allegorical teaching story
- A beloved folk tale
- A suppressed or heretical account
- A children's story with deeper Mature meanings

## Narrative & Protagonists
<!-- section: myth-legend-analysis.narrative_protagonists -->

#### Synopsis of the Myth/Legend
<!-- path: myth-legend-analysis.narrative_protagonists.synopsis_of_the_myth_legend | type: text -->

Recount the core story in a concise narrative form.

#### Key Characters, Deities, Entities & Creatures Involved
<!-- path: myth-legend-analysis.narrative_protagonists.key_characters_deities_entities | type: text -->

Examples:

- Gods
- Demigods
- Mortal heroes/villains
- Spirits
- Unique monsters
- Personified forces of nature – link to their specific profiles if they exist

#### Central Conflict, Question, or Phenomenon Addressed
<!-- path: myth-legend-analysis.narrative_protagonists.central_conflict_question_or_phenomenon | type: text -->

Questions:

- What is the primary struggle, mystery, or aspect of existence that the myth seeks to explore or explain?

## Themes, Symbolism & Moral Implications
<!-- section: myth-legend-analysis.themes_symbolism_moral_implications -->

#### Core Themes Explored
<!-- path: myth-legend-analysis.themes_symbolism_moral_implications.core_themes_explored | type: text -->

Examples:

- Order vs. Chaos
- Love & Loss
- Betrayal & Redemption
- Hubris & Nemesis
- Sacrifice
- Fate vs. Free Will
- The Nature of Good & Evil
- The Origin of Suffering
- The Journey of the Soul

#### Significant Symbols, Objects, Locations, or Actions within the Story
<!-- path: myth-legend-analysis.themes_symbolism_moral_implications.significant_symbols_objects_locations | type: text -->

Questions:

- What do these represent, both overtly and esoterically?

#### Moral Lessons or Cultural Values Reinforced/Challenged
<!-- path: myth-legend-analysis.themes_symbolism_moral_implications.moral_lessons_or_cultural_values | type: text -->

Questions:

- What behavior does the story implicitly or explicitly encourage or condemn?
- Does it uphold existing social norms or offer a critique?

#### Explanations Offered by the Myth
<!-- path: myth-legend-analysis.themes_symbolism_moral_implications.explanations_offered_by_the_myth | type: text -->

Questions:

- Does it seek to explain natural phenomena, the origin of a species, the foundation of a specific social custom, a geographical feature, a magical law, or the reason behind a particular taboo?

Examples:

- Seasons
- Storms

## Variations, Interpretations & Historical Basis
<!-- section: myth-legend-analysis.variations_interpretations_historical -->

#### Known Variants Across Different Cultures, Factions, or Eras
<!-- path: myth-legend-analysis.variations_interpretations_historical.known_variants_across_different | type: text -->

Questions:

- How does the story change depending on who is telling it and when?
- What details are altered, emphasized, or omitted, and why?

#### Scholarly, Heretical, or Esoteric Interpretations
<!-- path: myth-legend-analysis.variations_interpretations_historical.scholarly_heretical_or_esoteric | type: text -->

Questions:

- Are there alternative understandings of the myth's meaning, perhaps those suppressed by mainstream authorities or held by secret societies?

#### Suspected Historical Basis (If Any)
<!-- path: myth-legend-analysis.variations_interpretations_historical.suspected_historical_basis_if_any | type: text -->

Questions:

- Could this myth be a distorted or allegorical account of a real historical event, figure, or lost civilization?
- What evidence, theories, or in-world scholarly debates exist regarding its factuality?

#### Truth vs. Fabrication & Purpose
<!-- path: myth-legend-analysis.variations_interpretations_historical.truth_vs_fabrication_purpose | type: text -->

Questions:

- Within the world, is the myth generally believed to be literally true, metaphorically true, or a useful fiction?
- Who benefits most from its perpetuation in its current form?

## Societal Impact & Function
<!-- section: myth-legend-analysis.societal_impact_function -->

#### How Does This Myth Influence Behavior, Beliefs, or Social Structures?
<!-- path: myth-legend-analysis.societal_impact_function.how_does_this_myth_influence_behavior | type: text -->

Questions:

- How Does This Myth Influence Behavior, Beliefs, or Social Structures?

Examples:

- Justifying kingship or a caste system
- Defining gender roles
- Explaining and enforcing taboos
- Inspiring courage in warriors
- Fostering fear of certain places or beings
- Providing a shared cultural identity

#### Role in Rituals, Festivals, Education, or Art
<!-- path: myth-legend-analysis.societal_impact_function.role_in_rituals_festivals_education_or | type: text -->

Questions:

- Is the myth re-enacted in ceremonies?
- Are its characters or scenes common motifs in art or song?
- Is it used to educate the young about cultural values?

#### Does it Serve as a Charter or Founding Story for a Specific Group, Practice, or Law?
<!-- path: myth-legend-analysis.societal_impact_function.does_it_serve_as_a_charter_or_founding | type: text -->

Questions:

- Does it Serve as a Charter or Founding Story for a Specific Group, Practice, or Law?

Examples:

- A warrior cult tracing its origins to a mythical hero
- A priesthood using a divine encounter myth to validate its authority
- A law based on a divine judgment in a legend

## Mature Theme Integration & Exploration
<!-- section: myth-legend-analysis.mature_theme_integration_exploration | flag: shadow -->

#### Depiction of Primal Forces & Divine Actions
<!-- path: myth-legend-analysis.mature_theme_integration_exploration.depiction_of_primal_forces_divine | type: text -->

Questions:

- Does the myth explore raw creation, devastating destruction, divine lust or jealousy, cosmic violence, or complex betrayals and alliances between gods or primordial beings?

#### Exploration of Human Sexuality, Love, & Relationships
<!-- path: myth-legend-analysis.mature_theme_integration_exploration.exploration_of_human_sexuality_love | type: text -->

Questions:

- Does it feature tales of tragic or forbidden love, sexual coercion or seduction by powerful entities, incestuous origins of dynasties, divine parentage with complex implications for the offspring, or myths that establish or challenge societal norms around marriage, desire, or gender?

#### Themes of Sacrifice, Suffering, & Moral Ambiguity
<!-- path: myth-legend-analysis.mature_theme_integration_exploration.themes_of_sacrifice_suffering_moral | type: text -->

Questions:

- Are there stories of heroes making terrible choices for a greater good (or a personal desire)?
- Do gods demand cruel or deeply personal sacrifices?
- Is the origin of curses, blights, or generational suffering tied to ancient sins or broken vows detailed in the myth?
- Are key figures complex, embodying both heroic and villainous traits?

#### Justification of Power, Oppression, or Violence
<!-- path: myth-legend-analysis.mature_theme_integration_exploration.justification_of_power_oppression_or | type: text -->

Questions:

- Are there myths that legitimize a ruling class's divine right to power, explain why a certain group is "naturally" subservient or deserving of punishment, or glorify brutal conquest and violence as a sacred duty or necessary evil?

#### Confronting the Grotesque, Existential Dread, or Forbidden Knowledge
<!-- path: myth-legend-analysis.mature_theme_integration_exploration.confronting_the_grotesque_existential | type: text -->

Questions:

- Does the myth detail the origin of monstrous or terrifying beings?
- Does it describe harrowing journeys into underworlds or alien realms?
- Does it touch upon the indifference of cosmic entities, the fragility of mortal existence, or the dire consequences of seeking knowledge best left untouched?

#### Cautionary Tales with Mature Consequences
<!-- path: myth-legend-analysis.mature_theme_integration_exploration.cautionary_tales_with_mature | type: text | flag: shadow -->

Are there stories warning against specific transgressions –.

Examples:

- Breaking sacred sexual taboos
- Betraying oaths to powerful entities
- Succumbing to overwhelming greed or ambition – where the punishment is particularly grim
- Physically transformative
- Psychologically scarring
- Eternally damning?

## Connections to Other Lore
<!-- section: myth-legend-analysis.connections_to_other_lore -->

#### Links to Specific Deities, Races, Factions, or Historical Events
<!-- path: myth-legend-analysis.connections_to_other_lore.links_to_specific_deities_races | type: text -->

Questions:

- How does this myth intertwine with the detailed profiles you've created for other aspects of the setting?

#### Influence on Specific Locations, Artifacts, or Supernatural Phenomena
<!-- path: myth-legend-analysis.connections_to_other_lore.influence_on_specific_locations | type: text -->

Questions:

- Are certain places considered sacred, cursed, or imbued with special properties because of events in this myth?
- Were legendary items forged, lost, or imbued with power within its narrative?
- Does it explain a unique magical law or effect?

## Narrative Hooks & Potential
<!-- section: myth-legend-analysis.narrative_hooks_potential -->

#### How Can This Myth/Legend Be Used to Drive Storytelling?
<!-- path: myth-legend-analysis.narrative_hooks_potential.how_can_this_myth_legend_be_used_to | type: text -->

Questions:

- How Can This Myth/Legend Be Used to Drive Storytelling?

Examples:

- As a direct quest hook (to find a lost artifact mentioned, to reenact a part of the myth, to disprove or validate it)
- As a source of foreshadowing for current events
- As a deep character motivation or source of internal conflict
- As a puzzle whose understanding unlocks a greater mystery
- To reveal a hidden truth about the world's nature

# Myth & Legend Entry
<!-- id: myth-legend-entry | category: Lore & History | kind: template | sig: MYT | sig_status: source | origin: source | domains: fiction, history, research -->

*Display name: The Bard's Song: A Myth & Legend Entry*

Records a single specific myth, legend or folktale in a short, reusable form linked to its parent culture or belief system.

## Story Identification
<!-- section: myth-legend-entry.story_identification -->

#### Title
<!-- path: myth-legend-entry.story_identification.title | type: text -->

The common name of the story.

Examples:

- The Theft of the Sun
- How the Mountains Were Forged
- The ghost of a haunted bridge

#### Parent Mythology / Culture
<!-- path: myth-legend-entry.story_identification.parent_mythology_culture | type: link -->

Link to the Faith / Belief System template.

Links to: `faith`

#### Story Type
<!-- path: myth-legend-entry.story_identification.story_type | type: text -->

Examples:

- Creation Myth
- Hero's Journey
- Cautionary Tale
- Fable
- Historical Legend

## The Narrative
<!-- section: myth-legend-entry.the_narrative -->

#### The Story
<!-- path: myth-legend-entry.the_narrative.the_story | type: text -->

Tell the story here. This can be a detailed prose account, a summary of the key beats, or a poetic verse.

#### Key Characters & Figures
<!-- path: myth-legend-entry.the_narrative.key_characters_figures | type: list -->

A simple, bulleted list of the primary figures who appear in this specific story.

Examples:

- The Sun Goddess
- The Trickster Fox
- The First King

## In-World Context & Meaning
<!-- section: myth-legend-entry.in_world_context_meaning -->

#### Moral or Cultural Lesson
<!-- path: myth-legend-entry.in_world_context_meaning.moral_or_cultural_lesson | type: text -->

Questions:

- What is the intended purpose of this story?
- What lesson does it teach its listeners?

Examples:

- To explain the changing of the seasons
- To warn against the dangers of hubris
- To instill loyalty to the crown

#### Historical Basis (Optional)
<!-- path: myth-legend-entry.in_world_context_meaning.historical_basis_optional | type: link -->

If so, link to the relevant Event Chronicle entry.

Questions:

- Is this myth a distorted retelling of a factual event?

Links to: `event`

## Narrative Integration
<!-- section: myth-legend-entry.narrative_integration -->

#### Narrative Hooks
<!-- path: myth-legend-entry.narrative_integration.narrative_hooks | type: list -->

List 2-3 specific adventure or story ideas that are inspired by this myth.

Examples:

- Quest to find the Trickster Fox's legendary treasure
- An NPC begins re-enacting the myth, with disastrous results
- Players discover the 'myth' is literally true

# Prophetic System
<!-- id: prophetic-system | category: Lore & History | kind: template | sig: DIV | sig_status: proposed | origin: source | domains: fiction, history, research -->

*Display name: The Laws of Divination: A Prophetic Systems Guide*

Defines how prophecy and divination work in a setting: sources, methods, reliability and social role.

## System Overview
<!-- section: prophetic-system.system_overview -->

#### Name of the Prophetic Tradition
<!-- path: prophetic-system.system_overview.name_of_the_prophetic_tradition | type: text -->

Questions:

- Does the practice of seeing the future have a name?

Examples:

- The Sight
- Chronomancy
- Reading the threads of fate
- Karmic Resonance

#### Core Concept
<!-- path: prophetic-system.system_overview.core_concept | type: text -->

A one-paragraph summary of how prophecy functions in the setting.

#### Thematic Resonance
<!-- path: prophetic-system.system_overview.thematic_resonance | type: text -->

Questions:

- What core theme does this system of prophecy reinforce in the setting?

Examples:

- The inescapability of fate
- The danger of forbidden knowledge
- The power of belief to shape reality

## The Nature of Fate & Time
<!-- section: prophetic-system.the_nature_of_fate_time -->

#### The Future's Form
<!-- path: prophetic-system.the_nature_of_fate_time.the_futures_form | type: text -->

Is the future. A single, fixed timeline that cannot be changed. Prophecies are inevitable. A branching tree of possibilities. Prophecies show the most likely future, which can be averted. (A fluid stream that can be actively shaped or rewritten by powerful actions or paradoxes).

Questions:

- Deterministic?
- Probabilistic?
- Malleable?

#### The Nature of Paradox
<!-- path: prophetic-system.the_nature_of_fate_time.the_nature_of_paradox | type: text -->

Questions:

- How does the universe handle paradoxes?
- Are they impossible, do they create alternate timelines, or do they simply resolve themselves?

## The Oracles & Their Sources
<!-- section: prophetic-system.the_oracles_their_sources -->

#### The Source of Insight
<!-- path: prophetic-system.the_oracles_their_sources.the_source_of_insight | type: text -->

Questions:

- Where do prophetic visions originate?

Examples:

- Divine beings
- The cosmic flow of time
- Ancestral spirits
- Astrological alignments
- Logical calculation of all variables

#### The Seers (Oracles)
<!-- path: prophetic-system.the_oracles_their_sources.the_seers_oracles | type: text -->

Is it.

Questions:

- Who can see the future?
- An innate gift or bloodline trait?
- A learned skill or academic discipline?
- A divine blessing or a demonic pact?
- A curse or a form of madness?

#### The Cost of Sight
<!-- path: prophetic-system.the_oracles_their_sources.the_cost_of_sight | type: text -->

Questions:

- What is the price for peering into the future?

Examples:

- Physical frailty
- Progressive madness
- Social isolation
- Attracting the attention of dangerous entities

## Mechanics of Prophecy
<!-- section: prophetic-system.mechanics_of_prophecy -->

#### Reliability & Interpretation
<!-- path: prophetic-system.mechanics_of_prophecy.reliability_interpretation | type: text -->

Questions:

- Are prophecies always true?
- Are they literal, always metaphorical, or designed to be misinterpreted?
- Is the act of hearing a prophecy what causes it to come true?

#### Triggers & Mediums
<!-- path: prophetic-system.mechanics_of_prophecy.triggers_mediums | type: text -->

Questions:

- What is required to receive or perform a divination?

Examples:

- Specific rituals
- Hallucinogenic substances
- Being in a sacred location
- Moments of extreme emotional distress
- Complex machinery

#### Manifestation
<!-- path: prophetic-system.mechanics_of_prophecy.manifestation | type: text -->

Questions:

- How do prophecies appear to the seer?

Examples:

- Vivid dreams
- Cryptic verses whispered on the wind
- Patterns in tea leaves or entrails
- Complex data readouts

## Societal Impact
<!-- section: prophetic-system.societal_impact -->

#### Public Perception
<!-- path: prophetic-system.societal_impact.public_perception | type: text -->

Questions:

- How does the general populace view prophets and prophecies?
- With reverence, fear, skepticism, or outright hostility?

#### Influence & Power
<!-- path: prophetic-system.societal_impact.influence_power | type: text -->

Questions:

- Do prophecies hold sway in politics, religion, or warfare?
- Are they used to legitimize rulers or justify crusades?

#### Laws & Taboos
<!-- path: prophetic-system.societal_impact.laws_taboos | type: text -->

the Oracle's decree.

Questions:

- Are there any laws or strong cultural taboos regarding the use of divination?
- Is it a regulated art, or a forbidden one?

# Prophecy
<!-- id: prophecy | category: Lore & History | kind: template | sig: PRO | sig_status: catalog | origin: source | domains: fiction, history, research -->

*Display name: The Oracle's Decree*

Records a single prophecy: its text, origin, interpretations, current status and narrative use.

## Prophecy Identification
<!-- section: prophecy.prophecy_identification -->

#### Name / Title
<!-- path: prophecy.prophecy_identification.name_title | type: text -->

The common name for this prophecy.

Examples:

- A prophecy about a fallen king
- A deadly winter

#### Prophetic System
<!-- path: prophecy.prophecy_identification.prophetic_system | type: text -->

Laws of Divination guide this prophecy adheres to.

#### Summary
<!-- path: prophecy.prophecy_identification.summary | type: text -->

A one-sentence summary of the prophecy's core prediction.

Examples:

- It foretells the return of a long-dead tyrant when a twin-tailed comet appears in the sky

## The Text
<!-- section: prophecy.the_text -->

#### The Full Text
<!-- path: prophecy.the_text.the_full_text | type: text -->

Write the prophecy verbatim here, using line breaks for poetic verses or structure.

#### Key Phrases & Symbols
<!-- path: prophecy.the_text.key_phrases_symbols | type: list -->

A bulleted list of the most important, ambiguous, or symbolic phrases that will be the focus of interpretation. "The twin-tailed star". "When the mountain weeps". "The crownless shall be king".

## Origin & Context
<!-- section: prophecy.origin_context -->

#### The Oracle / Source
<!-- path: prophecy.origin_context.the_oracle_source | type: link -->

Link to a NPC template, Deity template, or describe the source.

Questions:

- Who or what delivered this prophecy?

Links to: `npc`, `deity`

#### Date & Circumstances
<!-- path: prophecy.origin_context.date_circumstances | type: text -->

Questions:

- When and under what conditions was the prophecy made?

Examples:

- In the final moments of the battle at a forest
- Inscribed on the wall of the Sunken City by an unknown hand

## Interpretations by Faction
<!-- section: prophecy.interpretations_by_faction -->

#### Interpretations by Faction
<!-- path: prophecy.interpretations_by_faction.interpretations_by_faction | type: text -->

Questions:

- Copy this block for each major group with an opinion on the prophecy.

#### Faction/Group
<!-- path: prophecy.interpretations_by_faction.faction_group | type: link -->

Link to the Faction / Group template.

Links to: `faction`

#### Interpretation
<!-- path: prophecy.interpretations_by_faction.interpretation | type: text -->

Questions:

- How does this group interpret the prophecy?
- What is their agenda regarding it?

Examples:

- The Royalists believe it foretells the return of the rightful heir
- A doomsday cult believes it heralds a cleansing apocalypse and actively works to fulfill it

## Signs of Fulfillment
<!-- section: prophecy.signs_of_fulfillment -->

#### Known Portents
<!-- path: prophecy.signs_of_fulfillment.known_portents | type: list -->

A checklist or list of events that are widely believed to be signs that the prophecy is coming to pass.

#### Potential Fulfillments
<!-- path: prophecy.signs_of_fulfillment.potential_fulfillments | type: text -->

Questions:

- Which current events, people, or objects in the setting could be the fulfillment of the prophecy's key phrases?

## Narrative Integration
<!-- section: prophecy.narrative_integration -->

#### Narrative Hooks
<!-- path: prophecy.narrative_integration.narrative_hooks | type: list -->

List 2-3 specific adventure or story ideas that revolve around discovering, preventing, or fulfilling this prophecy.

#### Historical Impact
<!-- path: prophecy.narrative_integration.historical_impact | type: text -->

Questions:

- How has this prophecy already shaped the history or current state of the world?

Examples:

- The last king was assassinated due to this prophecy
- An entire holy order was founded to watch for its signs

# Secret / Conspiracy
<!-- id: secret-conspiracy | category: Lore & History | kind: template | sig: CON | sig_status: catalog | origin: source | domains: fiction, history, research -->

*Display name: Secret & Conspiracy*

Records a hidden truth, secret society or conspiracy: who knows, who hides it, how it could be exposed and what is at stake.

## Secret Identification
<!-- section: secret-conspiracy.secret_identification -->

#### Name of the Secret/Conspiracy
<!-- path: secret-conspiracy.secret_identification.name_of_the_secret_conspiracy | type: text -->

Examples:

- A succession conspiracy
- A secret about a ruler's heir
- A spy network

#### Scope & Scale
<!-- path: secret-conspiracy.secret_identification.scope_scale | type: text -->

Examples:

- Local (a single town)
- Regional (a kingdom)
- Global
- Cosmic

#### The Core Truth
<!-- path: secret-conspiracy.secret_identification.the_core_truth_gms_summary | type: text -->

A one-sentence, spoiler-filled summary of the secret.

Examples:

- The king was replaced by a doppelgänger ten years ago and the imposter now rules the kingdom

## The Public Façade vs. The Hidden Reality
<!-- section: secret-conspiracy.the_public_fa_ade_vs_the_hidden_reality -->

#### The Public Truth
<!-- path: secret-conspiracy.the_public_fa_ade_vs_the_hidden_reality.the_public_truth | type: text -->

Questions:

- What is the commonly accepted story or belief that this secret contradicts?
- What do the masses and uninitiated characters think is true?

#### The Hidden Reality
<!-- path: secret-conspiracy.the_public_fa_ade_vs_the_hidden_reality.the_hidden_reality | type: text -->

The actual, secret truth. Describe it in detail here.

## The Conspirators & Key Players
<!-- section: secret-conspiracy.the_conspirators_key_players -->

#### The Inner Circle
<!-- path: secret-conspiracy.the_conspirators_key_players.the_inner_circle | type: link -->

Link to Faction / Group template or NPC template(s).

Questions:

- Who are the architects and core members of the conspiracy?
- Who knows the whole truth?

Links to: `faction`, `npc`

#### Involved Parties
<!-- path: secret-conspiracy.the_conspirators_key_players.involved_parties | type: text -->

Questions:

- Who are the unknowing pawns, manipulated agents, or beneficiaries of the conspiracy?

#### Opposition
<!-- path: secret-conspiracy.the_conspirators_key_players.opposition | type: text -->

Link to relevant Faction or Persona entries.

Questions:

- Who is actively working against or trying to uncover this secret?

## The Web of Information
<!-- section: secret-conspiracy.the_web_of_information -->

#### Methods of Secrecy
<!-- path: secret-conspiracy.the_web_of_information.methods_of_secrecy | type: text -->

Questions:

- How is the secret kept?

Examples:

- Magical oaths of silence
- A network of assassins
- Complex ciphers and codes
- Political blackmail
- Systematic destruction of historical records

#### Clues & Evidence (The Breadcrumb Trail)
<!-- path: secret-conspiracy.the_web_of_information.clues_evidence_the_breadcrumb_trail | type: list -->

List the specific clues, where they are found, and what they reveal. This is the path for your protagonists.

Questions:

- How can the secret be discovered?

#### Disinformation & Red Herrings
<!-- path: secret-conspiracy.the_web_of_information.disinformation_red_herrings | type: text -->

Questions:

- What false truths or misleading paths have the conspirators created to throw investigators off the trail?

## Stakes & Consequences
<!-- section: secret-conspiracy.stakes_consequences -->

#### Goal of the Conspiracy
<!-- path: secret-conspiracy.stakes_consequences.goal_of_the_conspiracy | type: text -->

Questions:

- What do the conspirators hope to achieve by maintaining the secret or furthering their plot?

#### The Consequences of Revelation
<!-- path: secret-conspiracy.stakes_consequences.the_consequences_of_revelation | type: text -->

Questions:

- What would happen if the secret were exposed to the world?

Examples:

- The kingdom would collapse into civil war
- A fragile peace treaty would be shattered
- A powerful, imprisoned entity would be unleashed

## Narrative Integration
<!-- section: secret-conspiracy.narrative_integration -->

#### Narrative Hooks
<!-- path: secret-conspiracy.narrative_integration.narrative_hooks | type: list -->

List 2-3 adventure or story ideas that begin with a character stumbling upon the first clue.

#### Thematic Resonance
<!-- path: secret-conspiracy.narrative_integration.thematic_resonance | type: text -->

Questions:

- How does this conspiracy or hidden truth reinforce one of the world's core themes?

Examples:

- The conspiracy to replace the king explores the theme of 'power's inherent deception'

## Media
<!-- block: media -->

- a "conspiracy board" diagram, a key symbol or cipher, or a map of a secret location

# Event
<!-- id: event | category: Lore & History | kind: template | sig: EVN | sig_status: source | origin: source | domains: fiction, history, real-world, research -->

*Display name: The Shifting Sands of Time: An Event Chronicle*

Documents a single significant event: causes, chronology, participants, consequences, interpretations and legacy.

## Basic Information
<!-- section: event.basic_information -->

#### Event Name
<!-- path: event.basic_information.event_name | type: text -->

Examples:

- The destruction of a fallen kingdom
- A great famine in a farming region
- The invention of a new engine
- A betrayal at a mountain pass
- The discovery of a powerful gem
- A noble's personal tragedy

#### Type of Event
<!-- path: event.basic_information.type_of_event | type: text -->

Examples:

- Historical (war, peace treaty, founding of a city, rebellion)
- Natural (cataclysm, plague, climate shift)
- Social (revolution, cultural shift, economic collapse, rise of a new religion)
- Magical (magical surge, curse, ritual gone awry, discovery of new magical principles)
- Personal Trauma (individual betrayal, loss, profound experience)
- Technological (invention, major disaster, significant advancement)
- Cosmic (celestial alignment, planar incursion)

#### Date & Duration
<!-- path: event.basic_information.date_duration | type: text -->

Date (Specific date or period if known.

Examples:

- Year 127 of a named era
- Year 42 of the reign of a named king
- Winter of year {n} ({era abbreviation})
- Over a decade, from 230 to 240 GE

#### Location(s) Involved
<!-- path: event.basic_information.locations_involved | type: text -->

Place (Specific cities, regions, planets, or cosmic coordinates). Link to relevant Locations or Cosmic Bodies entries. If uncertain, use Place.

#### Scope & Scale
<!-- path: event.basic_information.scope_scale | type: text -->

Examples:

- Local (affected only a single village)
- Regional (affected a continent)
- Global (affected the entire planet)
- System-wide
- Multiversal
- Personal

#### Public Knowledge vs. Secrecy
<!-- path: event.basic_information.public_knowledge_vs_secrecy | type: text -->

Examples:

- Widely known and taught
- A suppressed history
- A closely guarded secret of a faction
- Known only to a few individuals
- Forgotten by most but with lingering effects

## Causes & Precursors
<!-- section: event.causes_precursors -->

#### Root Causes / Underlying Conditions
<!-- path: event.causes_precursors.root_causes_underlying_conditions | type: text -->

Questions:

- What long-term factors, societal tensions, magical fluctuations, technological developments, or environmental shifts set the stage for this event?

#### Immediate Triggers
<!-- path: event.causes_precursors.immediate_triggers | type: text -->

Questions:

- What specific action, decision, accident, or occurrence directly initiated the event?

#### Key Figures or Groups Involved in Initiation
<!-- path: event.causes_precursors.key_figures_or_groups_involved_in | type: text -->

(Link to relevant Character, Race, or Faction entries).

Questions:

- Who were the primary catalysts, even if unwitting?

#### Missed Warnings or Opportunities to Avert
<!-- path: event.causes_precursors.missed_warnings_or_opportunities_to | type: text -->

Questions:

- Were there signs or moments where the event could have been prevented or mitigated but wasn't?
- Why?

## Narrative of the Event
<!-- section: event.narrative_of_the_event -->

#### Detailed Chronology / Play-by-Play
<!-- path: event.narrative_of_the_event.detailed_chronology_play_by_play | type: text -->

Describe the sequence of actions, reactions, and developments as the event unfolded. Break it down into phases if necessary.

#### Major Participants
<!-- path: event.narrative_of_the_event.major_participants | type: list -->

Questions:

- Who were the main actors (individuals, armies, organizations, deities, natural forces, magical entities)?
- What were their roles and objectives?

#### Key Decisions & Turning Points
<!-- path: event.narrative_of_the_event.key_decisions_turning_points | type: list -->

Questions:

- What were the pivotal moments where the course of the event significantly changed?

#### Casualties & Losses
<!-- path: event.narrative_of_the_event.casualties_losses | type: text -->

Quantify if possible.

Questions:

- What was lost or destroyed (lives, resources, infrastructure, knowledge, magical power)?

#### Victor(s) & Defeated (If Applicable)
<!-- path: event.narrative_of_the_event.victors_defeated_if_applicable | type: text -->

Questions:

- Who emerged dominant, and who suffered defeat?
- Were there truly any winners?

#### Eyewitness Accounts / Primary Sources (In-world)
<!-- path: event.narrative_of_the_event.eyewitness_accounts_primary_sources_in | type: text -->

What are some notable perspectives on the event from those who lived through it?

Examples:

- The diaries of a general spoke of unending rain
- A lament laments the fall of the city
- Propaganda posters from the era depicted the enemy as demons

## Immediate & Long-Term Impacts
<!-- section: event.immediate_long_term_impacts -->

#### Political & Social Consequences
<!-- path: event.immediate_long_term_impacts.political_social_consequences | type: text -->

Examples:

- Rise or fall of empires
- Shift in power dynamics
- New laws
- New social classes
- Migration patterns
- Widespread dissent or unity
- Altered traditions

#### Economic Ramifications
<!-- path: event.immediate_long_term_impacts.economic_ramifications | type: text -->

Examples:

- Famine
- Prosperity
- New trade routes
- Collapse of industries
- Resource scarcity
- Technological advancement or regression

#### Geographical & Environmental Changes
<!-- path: event.immediate_long_term_impacts.geographical_environmental_changes | type: text -->

Examples:

- Creation of new landforms
- Destruction of cities
- Climate shifts
- Resource depletion
- Magical blight on the land
- Changes in ecosystems

#### Supernatural & Supernatural Repercussions
<!-- path: event.immediate_long_term_impacts.magical_supernatural_repercussions | type: text -->

Examples:

- Weakening or strengthening of magical fields
- Appearance of new magical phenomena
- Creation of cursed or blessed sites
- Awakening of ancient entities
- Shifts in planar boundaries

#### Cultural & Ideological Shifts
<!-- path: event.immediate_long_term_impacts.cultural_ideological_shifts | type: text -->

Examples:

- New philosophies
- Creation of new religions or heresies
- Changes in art and literature
- Development of new taboos or moral codes
- Pervasive trauma or optimism

#### Impact on Key Figures/Groups
<!-- path: event.immediate_long_term_impacts.impact_on_key_figures_groups | type: text -->

Questions:

- How did the event permanently change the lives or destinies of central characters or factions?

## Mature Theme Integration & Exploration
<!-- section: event.mature_theme_integration_exploration | flag: shadow -->

#### Manifestation of Human Cruelty or Desperation
<!-- path: event.mature_theme_integration_exploration.manifestation_of_human_cruelty_or | type: text -->

Examples:

- War crimes
- Forced migration
- Cannibalism during famine
- Moral compromises for survival
- Systemic exploitation
- Torture
- Sexual violence as a weapon of war or control

#### Unveiling of Societal Hypocrisy or Corruption
<!-- path: event.mature_theme_integration_exploration.unveiling_of_societal_hypocrisy_or | type: text -->

Examples:

- Leaders exploiting a crisis for personal gain
- Cover-ups of atrocities
- Betrayal of allies for power
- The true cost of "progress" on the marginalized

#### Exploration of Trauma & Its Aftermath
<!-- path: event.mature_theme_integration_exploration.exploration_of_trauma_its_aftermath | type: text -->

Examples:

- Lingering psychological scars on individuals or a populace
- Generational trauma
- Survivor's guilt
- The societal normalization of violence or despair
- Cycles of revenge

#### Consequences of Unchecked Power or Ambition
<!-- path: event.mature_theme_integration_exploration.consequences_of_unchecked_power_or | type: text -->

Examples:

- A quest for power leading to widespread destruction
- A brilliant invention used for devastating purposes
- Magical experimentation with horrific results

#### Challenging Moral Boundaries & Ethical Dilemmas
<!-- path: event.mature_theme_integration_exploration.challenging_moral_boundaries_ethical | type: text -->

Examples:

- Situations where characters are forced to choose between two terrible options
- The justification of "ends justify the means," the corruption of noble intentions

#### Depiction of Loss (Physical, Emotional, Spiritual)
<!-- path: event.mature_theme_integration_exploration.depiction_of_loss_physical_emotional | type: text -->

Examples:

- Mass casualties
- Destruction of cultural heritage
- Loss of innocence
- Loss of faith
- The obliteration of entire ways of life

#### The Interplay of Control and Chaos
<!-- path: event.mature_theme_integration_exploration.the_interplay_of_control_and_chaos | type: text -->

Questions:

- How does the event illustrate the limits of control, or the destructive force of chaos unleashed?
- Does it show the veneer of civilization cracking?

## Legacies & Remembered History
<!-- section: event.legacies_remembered_history -->

#### How is the Event Remembered/Commemorated?
<!-- path: event.legacies_remembered_history.how_is_the_event_remembered_commemorated | type: text -->

Questions:

- How is the Event Remembered/Commemorated?

Examples:

- National holidays
- Monuments
- Cautionary tales
- Songs of lament or triumph
- Annual rituals
- Forbidden days

#### Competing Narratives or Interpretations
<!-- path: event.legacies_remembered_history.competing_narratives_or_interpretations | type: text -->

Questions:

- Are there different versions of the story told by different factions, cultures, or generations?
- Who benefits from which narrative?
- Is there a "true" version buried or suppressed?

#### Lessons Learned (or Not Learned)
<!-- path: event.legacies_remembered_history.lessons_learned_or_not_learned | type: text -->

Questions:

- What moral, strategic, or magical lessons did the world (or specific groups within it) take from this event?
- Did they stick?

#### Lingering Mysteries or Unresolved Plots
<!-- path: event.legacies_remembered_history.lingering_mysteries_or_unresolved_plots | type: text -->

Questions:

- Are there aspects of the event that are still unexplained?
- Loose ends, hidden consequences, or forgotten secrets that could resurface?

#### Recurring Patterns
<!-- path: event.legacies_remembered_history.recurring_patterns | type: text -->

Questions:

- Does this event foreshadow future events or represent a recurring cycle in the world's history?

## Connections to Other Lore
<!-- section: event.connections_to_other_lore -->

#### Related Codex Entries
<!-- path: event.connections_to_other_lore.related_codex_entries | type: text -->

Link to relevant Races, Civilizations, Factions, Deities, Characters, Artifacts, Locations, Lore modules, Technologies, etc., to show interconnectedness.

#### Impact on Future Events
<!-- path: event.connections_to_other_lore.impact_on_future_events | type: text -->

Questions:

- How does this event directly influence or set the stage for later significant occurrences?

## Narrative Hooks & Potential
<!-- section: event.narrative_hooks_potential -->

#### As a Central Plot Point
<!-- path: event.narrative_hooks_potential.as_a_central_plot_point | type: text -->

The event itself is the main focus of a story.

Examples:

- Surviving a cataclysm
- Participating in a rebellion

#### As a Backstory Element
<!-- path: event.narrative_hooks_potential.as_a_backstory_element | type: text -->

The event deeply shaped a character, an organization, or a location, providing motivation or context for current actions.

#### As a Source of Mystery/Investigation
<!-- path: event.narrative_hooks_potential.as_a_source_of_mystery_investigation | type: text -->

Characters uncover the hidden truths or forgotten details of the event.

#### As a Prophecy/Foreshadowing
<!-- path: event.narrative_hooks_potential.as_a_prophecy_foreshadowing | type: text -->

The event serves as a warning or a pattern that might repeat.

#### How can this event be used to explore mature themes in your narrative?
<!-- path: event.narrative_hooks_potential.how_can_this_event_be_used_to_explore | type: text | flag: shadow -->

Questions:

- How can this event be used to explore mature themes in your narrative?

Examples:

- A character seeking revenge for atrocities committed during the event
- A society living with the psychological scars of past trauma
- An investigation into a cover-up of heinous acts

# Calendar / Timekeeping
<!-- id: calendar | category: Lore & History | kind: template | sig: CAL | sig_status: catalog | origin: source | domains: fiction, history -->

*Display name: The Flow of Time: A Calendar Codex*

Defines how time is measured and recorded: units, calendars, eras, holidays and how different groups reckon time.

## Celestial Mechanics
<!-- section: calendar.celestial_mechanics -->

#### Day & Year
<!-- path: calendar.celestial_mechanics.day_year | type: text -->

Questions:

- How long is a day (rotational period) and a year (orbital period)?

#### Celestial Bodies
<!-- path: calendar.celestial_mechanics.celestial_bodies | type: text -->

Questions:

- Are there multiple suns or moons, and how do their cycles affect timekeeping?

## Calendar Structure
<!-- section: calendar.calendar_structure -->

#### Divisions of Time
<!-- path: calendar.calendar_structure.divisions_of_time | type: text -->

Questions:

- What are the names and lengths of the days of the week, the months, and the seasons?
- Is the week a "tenday" or another culturally specific unit?

#### Anomalies & Intercalary Periods
<!-- path: calendar.calendar_structure.anomalies_intercalary_periods | type: text -->

Questions:

- Are there rules for leap days or entire leap months?
- Are there intercalary days that exist outside of any month, often reserved for special festivals?

## Eras & Dating System
<!-- section: calendar.eras_dating_system -->

#### The Epoch
<!-- path: calendar.eras_dating_system.the_epoch | type: text -->

Questions:

- How are years numbered?
- What significant event marks Year Zero ?

Examples:

- The founding of an empire
- A divine revelation
- A cataclysmic event

#### Historical Eras
<!-- path: calendar.eras_dating_system.historical_eras | type: text -->

Questions:

- Is history divided into distinct eras?
- What defines their beginning and end?

## Cultural & Ritual Significance
<!-- section: calendar.cultural_ritual_significance -->

#### Festivals & Holidays
<!-- path: calendar.cultural_ritual_significance.festivals_holidays | type: text -->

Questions:

- How is the calendar tied to religious festivals, agricultural cycles, and social events?

#### Naming Conventions
<!-- path: calendar.cultural_ritual_significance.naming_conventions | type: text -->

Questions:

- Do the names of months or days reflect cultural values or deities ?

Examples:

- A weekday named for the gods
- A weekday named for the monarch

#### Astrological & Prophetic Importance
<!-- path: calendar.cultural_ritual_significance.astrological_prophetic_importance | type: text -->

Questions:

- Are certain dates, alignments, or cycles considered auspicious, cursed, or prophetically significant?

## Narrative Hooks & Potential
<!-- section: calendar.narrative_hooks_potential -->

#### Inherent Conflicts
<!-- path: calendar.narrative_hooks_potential.inherent_conflicts | type: text -->

What conflicts can arise from the calendar?

Examples:

- A schism between cultures using different dating systems
- The impending arrival of a disastrous celestial alignment
- A prophecy tied to a date that is rapidly approaching

#### Narrative Hooks
<!-- path: calendar.narrative_hooks_potential.narrative_hooks | type: text -->

How might the calendar drive a story?

Examples:

- A quest that must be completed before a sacred holiday
- Deciphering an ancient calendar to find a lost ruin
- Preventing a dark ritual that can only occur during a rare eclipse

## Media
<!-- block: media -->

- a visual layout of the calendar, showing months, days, and holidays
- a chart showing the cycles of moons or other celestial bodies

# Species Overview
<!-- id: species-overview | category: Species & Ecosystems | kind: template | sig: SPO | sig_status: proposed | origin: source | domains: fiction, science -->

*Display name: Species Overview Template*

Summarizes the significant flora, fauna, sapient species and ecosystems of a setting, linking to detailed entries.

## Flora Overview
<!-- section: species-overview.flora_overview -->

This section offers a summary of significant plant life within the setting.

### Basic Information
<!-- subsection: species-overview.flora_overview.basic_information -->

#### Flora Name/Classification
<!-- path: species-overview.flora_overview.basic_information.flora_name_classification | type: text -->

Examples:

- A sun-tracking flower
- A glowing flower
- A vine that rustles in still air
- Sentient Fungus

#### Type
<!-- path: species-overview.flora_overview.basic_information.type | type: text -->

Examples:

- Plant
- Fungus
- Algae
- Magical Flora
- Artificial/Engineered Flora

#### Primary Environment
<!-- path: species-overview.flora_overview.basic_information.primary_environment | type: text -->

Examples:

- Arid deserts
- Lush jungles
- Aquatic
- Underground
- Volcanic regions
- Magical biomes

#### Dominant Impression
<!-- path: species-overview.flora_overview.basic_information.dominant_impression | type: text -->

Examples:

- Beautiful
- Dangerous
- Vital
- Invasive
- Eerie

### Key Characteristics
<!-- subsection: species-overview.flora_overview.key_characteristics -->

#### Physical Appearance
<!-- path: species-overview.flora_overview.key_characteristics.physical_appearance | type: text -->

Describe its defining visual characteristics (color, size, form).

#### Unique Properties/Abilities
<!-- path: species-overview.flora_overview.key_characteristics.unique_properties_abilities | type: text -->

Examples:

- Luminescent
- Poisonous
- Healing
- Provides unique resources
- Sentient
- Reacts to magic

#### Role in Ecosystem
<!-- path: species-overview.flora_overview.key_characteristics.role_in_ecosystem | type: text -->

Examples:

- Primary producer
- Soil stabilizer
- Food source
- Symbiotic partner
- Invasive species

#### Cultural/Resource Value
<!-- path: species-overview.flora_overview.key_characteristics.cultural_resource_value | type: text -->

For more detailed information, refer to the File template.

Examples:

- Used for medicine
- Building
- Food
- Ritual
- Luxury goods
- Exploited for Mature themes

## Fauna Overview
<!-- section: species-overview.fauna_overview -->

This section summarizes the significant animal life within the setting.

### Basic Information
<!-- subsection: species-overview.fauna_overview.basic_information -->

#### Fauna Name/Classification
<!-- path: species-overview.fauna_overview.basic_information.fauna_name_classification | type: text -->

Examples:

- A high-altitude grazing creature
- Dire Wolf
- A shadow-dwelling serpent
- Bioluminescent Jellyfish

#### Type
<!-- path: species-overview.fauna_overview.basic_information.type_2 | type: text -->

Examples:

- Mammal
- Reptile
- Avian
- Insectoid
- Aquatic
- Magical Beast
- Engineered Creature

#### Primary Environment
<!-- path: species-overview.fauna_overview.basic_information.primary_environment_2 | type: text -->

Examples:

- Forests
- Mountains
- Oceans
- Caves
- Urban environments
- Magical zones

#### Dominant Impression
<!-- path: species-overview.fauna_overview.basic_information.dominant_impression_2 | type: text -->

Examples:

- Majestic
- Predatory
- Docile
- Grotesque
- Elusive

### Key Characteristics
<!-- subsection: species-overview.fauna_overview.key_characteristics -->

#### Physical Appearance
<!-- path: species-overview.fauna_overview.key_characteristics.physical_appearance_2 | type: text -->

Describe its defining visual characteristics (size, shape, color, key features).

#### Behavior/Diet
<!-- path: species-overview.fauna_overview.key_characteristics.behavior_diet | type: text -->

Examples:

- Herbivore
- Carnivore
- Omnivore
- Migratory
- Nocturnal
- Solitary
- Pack hunter

#### Unique Abilities/Defenses
<!-- path: species-overview.fauna_overview.key_characteristics.unique_abilities_defenses | type: text -->

Examples:

- Venomous
- Camouflage
- Magical abilities
- Enhanced senses
- Flight

#### Role in Ecosystem
<!-- path: species-overview.fauna_overview.key_characteristics.role_in_ecosystem_2 | type: text -->

Examples:

- Apex predator
- Scavenger
- Pollinator
- Prey
- Keystone species

#### Cultural/Resource Value
<!-- path: species-overview.fauna_overview.key_characteristics.cultural_resource_value_2 | type: text -->

For more detailed information, refer to the File template.

Examples:

- Hunted for meat/hide
- Domesticated
- Ridden
- Sacred animal
- Pest
- Exploited for Mature themes

## Race Overview
<!-- section: species-overview.race_overview -->

This section focuses on the intelligent, sentient species within the setting.

### Basic Information
<!-- subsection: species-overview.race_overview.basic_information -->

#### Race Name
<!-- path: species-overview.race_overview.basic_information.race_name | type: text -->

Examples:

- Elves
- Dwarves
- Goblins
- Sentient Constructs
- Aquatic Humanoids

#### General Origin
<!-- path: species-overview.race_overview.basic_information.general_origin | type: text -->

Examples:

- Naturally evolved
- Magically created
- Alien colonizers
- Divine creation

#### Primary Habitats
<!-- path: species-overview.race_overview.basic_information.primary_habitats | type: list -->

Examples:

- Forests
- Underground cities
- Floating islands
- Space stations
- Urban centers

#### Dominant Impression
<!-- path: species-overview.race_overview.basic_information.dominant_impression_3 | type: text -->

Examples:

- Ancient and wise
- Industrious and stubborn
- Cunning and adaptable
- Fierce and proud

### Key Characteristics
<!-- subsection: species-overview.race_overview.key_characteristics -->

#### Physical Appearance
<!-- path: species-overview.race_overview.key_characteristics.physical_appearance_3 | type: text -->

Describe common physical traits (height, build, skin/hair/eye color, unique features).

#### Average Lifespan
<!-- path: species-overview.race_overview.key_characteristics.average_lifespan | type: text -->

Examples:

- Short-lived
- Long-lived
- Immortal

#### Societal Structure
<!-- path: species-overview.race_overview.key_characteristics.societal_structure | type: text -->

Examples:

- Tribal
- Feudal
- Democratic
- Matriarchal
- Collectivist

#### Cultural Traits
<!-- path: species-overview.race_overview.key_characteristics.cultural_traits | type: text -->

Examples:

- Strong traditions
- Highly artistic
- Technologically advanced
- Martial
- Spiritual

#### Inherent Abilities/Weaknesses
<!-- path: species-overview.race_overview.key_characteristics.inherent_abilities_weaknesses | type: text -->

Examples:

- Innate magic
- Darkvision
- Resistance to elements
- Specific vulnerabilities

#### Inter-Racial Relations
<!-- path: species-overview.race_overview.key_characteristics.inter_racial_relations | type: text -->

For more detailed information, refer to the File template.

Examples:

- Allied with
- Hostile towards
- Indifferent to
- Enslaved by other races

## Ecosystem Overview
<!-- section: species-overview.ecosystem_overview -->

This section outlines the interconnected ecological systems and their dynamics within the setting.

### Basic Information
<!-- subsection: species-overview.ecosystem_overview.basic_information -->

#### Ecosystem Name/Type
<!-- path: species-overview.ecosystem_overview.basic_information.ecosystem_name_type | type: text -->

Examples:

- A flooded marshland
- A windswept mountain range
- A vast dust plain
- A cave system with glowing life

#### Primary Location
<!-- path: species-overview.ecosystem_overview.basic_information.primary_location | type: text -->

Place.

Examples:

- A specific region
- Continent
- Planetary biome

#### Key Environmental Factors
<!-- path: species-overview.ecosystem_overview.basic_information.key_environmental_factors | type: list -->

Examples:

- Extreme temperatures
- High radiation
- Constant rainfall
- Low gravity
- High magical saturation

#### Dominant Impression
<!-- path: species-overview.ecosystem_overview.basic_information.dominant_impression_4 | type: text -->

Examples:

- Balanced and thriving
- Fragile and delicate
- Harsh and unforgiving
- Magically vibrant
- Polluted and dying

### Key Characteristics
<!-- subsection: species-overview.ecosystem_overview.key_characteristics -->

#### Defining Flora/Fauna
<!-- path: species-overview.ecosystem_overview.key_characteristics.defining_flora_fauna | type: text -->

Questions:

- What are the most characteristic plant and animal species of this ecosystem?

#### Food Web/Energy Flow
<!-- path: species-overview.ecosystem_overview.key_characteristics.food_web_energy_flow | type: text -->

Describe the basic trophic levels and how energy moves through the system.

#### Threats/Challenges
<!-- path: species-overview.ecosystem_overview.key_characteristics.threats_challenges | type: text -->

Examples:

- Climate change
- Pollution
- Invasive species
- Over-hunting
- Magical imbalances
- Resource exploitation

#### Resilience/Adaptability
<!-- path: species-overview.ecosystem_overview.key_characteristics.resilience_adaptability | type: text -->

Questions:

- How does this ecosystem cope with change or disruption?

#### Influence on Inhabiting Races
<!-- path: species-overview.ecosystem_overview.key_characteristics.influence_on_inhabiting_races | type: text -->

For more detailed information, refer to the File template.

Questions:

- How does this ecosystem shape the cultures, survival strategies, or conflicts of the sentient races living within it?

## Interconnections & Narrative Hooks
<!-- section: species-overview.interconnections_narrative_hooks -->

This section highlights the relationships between these different species categories and their potential for narrative development, including mature themes.

#### Flora's Influence
<!-- path: species-overview.interconnections_narrative_hooks.floras_influence | type: text -->

Questions:

- How does unique flora impact the fauna and races ?
- Does the exploitation of flora for resources lead to environmental devastation or conflict among races?

Examples:

- Food source
- Habitat
- Poison
- Resources
- Cultural significance
- Threats

#### Fauna's Influence
<!-- path: species-overview.interconnections_narrative_hooks.faunas_influence | type: text -->

Questions:

- How do specific fauna shape the environment and influence the development of races ?
- Are there fauna that are exploited for brutal purposes or lead to desperate survival scenarios?

Examples:

- Erosion
- Seed dispersal
- Creating habitats
- Fear
- Worship
- Domestication
- Conflict
- Arena fighting
- Forced labor
- Dark rituals

#### Race's Influence
<!-- path: species-overview.interconnections_narrative_hooks.races_influence | type: text -->

Questions:

- How do sentient races interact with and modify flora, fauna, and their ecosystems ?
- Do racial conflicts or societal issues directly impact the natural world?

Examples:

- Agriculture
- Deforestation
- Magical manipulation
- Pollution
- Slavery
- Prejudice
- Resource wars

#### Ecosystem's Influence
<!-- path: species-overview.interconnections_narrative_hooks.ecosystems_influence | type: text -->

Questions:

- How do the characteristics of an ecosystem necessitate specific adaptations or societal structures for its inhabiting races?
- What unique challenges, resources, or narrative opportunities arise from the ecosystem's properties?

Examples:

- Survival stories
- Ecological mysteries
- Conflicts over environmental control

#### Mature Theme Integration
<!-- path: species-overview.interconnections_narrative_hooks.mature_theme_integration | type: text | flag: shadow -->

Questions:

- How do the biological realities of these species or their ecological interactions create opportunities to explore mature themes such as resource scarcity, exploitation, inter-species conflict, survival at any cost, the consequences of environmental destruction, or morally ambiguous choices related to life and death?

## Additional Notes
<!-- section: species-overview.additional_notes -->

#### Additional Notes
<!-- path: species-overview.additional_notes.additional_notes | type: text -->

Questions:

- This template is designed to be a starting point. Feel free to add or remove sections as needed for your specific world-building project.
- Remember to use the dedicated templates for deeper dives into each category.

# Fauna
<!-- id: fauna | category: Species & Ecosystems | kind: template | sig: FAU | sig_status: source | origin: source | domains: fiction, science -->

*Display name: The Beast's Heart: A Fauna Codex*

Describes an animal or non-sapient creature in depth: biology, behavior, habitat, ecology and relationship to people.

## Creature Identification & Overview
<!-- section: fauna.creature_identification_overview -->

### Name & Designations
<!-- subsection: fauna.creature_identification_overview.name_designations -->

#### Common Name
<!-- path: fauna.creature_identification_overview.name_designations.common_name | type: text -->

Examples:

- Large wolf
- A stealth predator
- Flying whale-like creature
- A bristled wild boar

#### Scientific/Formal Name (if applicable)
<!-- path: fauna.creature_identification_overview.name_designations.scientific_formal_name_if_applicable | type: text -->

Examples:

- Canis magnus noctis
- A flying whale-like creature (scientific name) grandis

#### Local or Mythological Names
<!-- path: fauna.creature_identification_overview.name_designations.local_or_mythological_names | type: text -->

Examples:

- A mountain beast epithet
- A forest spirit
- A creature that feeds on clouds

### Type & Classification
<!-- subsection: fauna.creature_identification_overview.type_classification -->

#### Kingdom/Phylum (if relevant to the setting's biology)
<!-- path: fauna.creature_identification_overview.type_classification.kingdom_phylum_if_relevant_to_your | type: text -->

Examples:

- Beast
- Aberration
- Monstrosity
- Dragonkin
- Magical Beast
- Insectoid
- Plant-Animal Hybrid

#### Sub-type/Family
<!-- path: fauna.creature_identification_overview.type_classification.sub_type_family | type: text -->

Examples:

- Avian Predator
- Terrestrial Herbivore
- Aquatic Scavenger
- Psionic Mimic
- Undead Construct

#### Size Category
<!-- path: fauna.creature_identification_overview.type_classification.size_category | type: text -->

Examples:

- Tiny
- Small
- Medium
- Large
- Huge
- Gargantuan

### Habitat & Range
<!-- subsection: fauna.creature_identification_overview.habitat_range -->

#### Primary Habitat(s)
<!-- path: fauna.creature_identification_overview.habitat_range.primary_habitats | type: text -->

Examples:

- Temperate Forests
- Arid Deserts
- Deep Oceans
- Subterranean Caverns
- Volcanic Regions
- Astral Plane
- Urban Environments
- Specific Regions - Place
- Planets - Place
- Solar Systems - Place

#### Geographical Distribution
<!-- path: fauna.creature_identification_overview.habitat_range.geographical_distribution | type: text -->

Questions:

- Where is it found in the setting?
- Is its range limited, widespread, or migratory?

#### Preferred Microclimates/Conditions
<!-- path: fauna.creature_identification_overview.habitat_range.preferred_microclimates_conditions | type: text -->

Examples:

- High altitude
- Humid wetlands
- Dark caves
- Areas of magical flux

## Physical Characteristics & Biology
<!-- section: fauna.physical_characteristics_biology -->

### General Appearance
<!-- subsection: fauna.physical_characteristics_biology.general_appearance -->

#### Detailed Description
<!-- path: fauna.physical_characteristics_biology.general_appearance.detailed_description | type: text -->

Shape, common colors, textures (scales, fur, chitin, bark), notable appendages (wings, multiple limbs, unusual sensory organs).

Questions:

- What is its most striking visual feature?

#### Average Size & Weight
<!-- path: fauna.physical_characteristics_biology.general_appearance.average_size_weight | type: text -->

#### Sexual Dimorphism (if any)
<!-- path: fauna.physical_characteristics_biology.general_appearance.sexual_dimorphism_if_any | type: text -->

Questions:

- How do males and females differ in appearance?

### Anatomy & Physiology
<!-- subsection: fauna.physical_characteristics_biology.anatomy_physiology -->

#### Skeletal Structure
<!-- path: fauna.physical_characteristics_biology.anatomy_physiology.skeletal_structure | type: text -->

Examples:

- Endoskeleton
- Exoskeleton
- Cartilaginous
- Boneless

#### Locomotion
<!-- path: fauna.physical_characteristics_biology.anatomy_physiology.locomotion | type: text -->

How does it move?

Examples:

- Bipedal
- Quadrupedal
- Slithering
- Flying
- Swimming
- Burrowing
- Teleporting

#### Sensory Organs
<!-- path: fauna.physical_characteristics_biology.anatomy_physiology.sensory_organs | type: text -->

Examples:

- Eyes (how many, what kind of vision)
- Ears (hearing range)
- Antennae
- Scent glands
- Echolocation
- Magical/psionic sensitivity

#### Internal Systems (unique aspects)
<!-- path: fauna.physical_characteristics_biology.anatomy_physiology.internal_systems_unique_aspects | type: text -->

Examples:

- Multiple hearts
- Unusual digestive system
- Bioluminescent organs
- Poison glands
- Internal magic engines
- Crystalline growths

### Adaptations & Unique Traits
<!-- subsection: fauna.physical_characteristics_biology.adaptations_unique_traits -->

#### Survival Adaptations
<!-- path: fauna.physical_characteristics_biology.adaptations_unique_traits.survival_adaptations | type: text -->

How does it thrive in its environment?

Examples:

- Camouflage
- Extreme temperature resistance
- Venom
- Regenerative abilities
- Natural armor
- Powerful claws/jaws

#### Unique Physical Abilities
<!-- path: fauna.physical_characteristics_biology.adaptations_unique_traits.unique_physical_abilities | type: text -->

Examples:

- Wall-climbing
- Gliding
- Burrowing through rock
- Emitting sonic blasts
- Changing density

### Life Cycle & Reproduction
<!-- subsection: fauna.physical_characteristics_biology.life_cycle_reproduction -->

#### Lifespan
<!-- path: fauna.physical_characteristics_biology.life_cycle_reproduction.lifespan | type: number -->

#### Reproductive Method
<!-- path: fauna.physical_characteristics_biology.life_cycle_reproduction.reproductive_method | type: text -->

Examples:

- Egg-laying
- Live birth
- Budding
- Asexual reproduction
- Magical creation

#### Gestation/Incubation Period
<!-- path: fauna.physical_characteristics_biology.life_cycle_reproduction.gestation_incubation_period | type: text -->

#### Offspring
<!-- path: fauna.physical_characteristics_biology.life_cycle_reproduction.offspring | type: text -->

Number, appearance, and care of young.

#### Growth Stages
<!-- path: fauna.physical_characteristics_biology.life_cycle_reproduction.growth_stages | type: text -->

Examples:

- Larval
- Juvenile
- Mature
- Metamorphosis

## Behavior & Ecology
<!-- section: fauna.behavior_ecology -->

### Diet & Feeding Habits
<!-- subsection: fauna.behavior_ecology.diet_feeding_habits -->

#### Diet Type
<!-- path: fauna.behavior_ecology.diet_feeding_habits.diet_type | type: text -->

Examples:

- Carnivore
- Herbivore
- Omnivore
- Scavenger
- Sanguinivore (blood-eater)
- Magivore (magic-eater)
- Psychovore (soul/mind-eater)

#### Hunting/Foraging Method
<!-- path: fauna.behavior_ecology.diet_feeding_habits.hunting_foraging_method | type: text -->

How does it acquire food?

Examples:

- Ambush predator
- Pack hunter
- Trap builder
- Migratory grazer
- Filter feeder

### Social Structure & Group Dynamics
<!-- subsection: fauna.behavior_ecology.social_structure_group_dynamics -->

#### Solitary or Social
<!-- path: fauna.behavior_ecology.social_structure_group_dynamics.solitary_or_social | type: text -->

#### Social Groupings
<!-- path: fauna.behavior_ecology.social_structure_group_dynamics.social_groupings | type: text -->

Examples:

- Mates
- Family units
- Small packs
- Large herds
- Swarms
- Hives

#### Communication
<!-- path: fauna.behavior_ecology.social_structure_group_dynamics.communication | type: text -->

How do they communicate?

Examples:

- Vocalizations
- Pheromones
- Body language
- Bioluminescence
- Telepathy

#### Dominance/Hierarchy
<!-- path: fauna.behavior_ecology.social_structure_group_dynamics.dominance_hierarchy | type: text -->

Examples:

- Alpha male/female
- Matriarchal
- Fluid

### Intelligence & Sentience
<!-- subsection: fauna.behavior_ecology.intelligence_sentience -->

#### Intelligence Level
<!-- path: fauna.behavior_ecology.intelligence_sentience.intelligence_level | type: text -->

Examples:

- Instinctual
- Animal cunning
- Tool-user
- Problem-solver
- Near-sapient
- Fully sentient

#### Sapience
<!-- path: fauna.behavior_ecology.intelligence_sentience.sapience | type: text -->

Questions:

- Is it capable of abstract thought, complex language, culture, or moral reasoning?

#### Emotional Range
<!-- path: fauna.behavior_ecology.intelligence_sentience.emotional_range | type: text -->

Examples:

- Basic fear/aggression
- Loyalty
- Grief
- Joy
- Malice
- Empathy

### Predation & Threats
<!-- subsection: fauna.behavior_ecology.predation_threats -->

#### Natural Predators
<!-- path: fauna.behavior_ecology.predation_threats.natural_predators | type: text -->

#### Common Diseases/Parasites
<!-- path: fauna.behavior_ecology.predation_threats.common_diseases_parasites | type: text -->

#### Other Threats
<!-- path: fauna.behavior_ecology.predation_threats.other_threats | type: text -->

Examples:

- Habitat loss
- Specific magical energies
- Sentient hunters - Person
- Environmental disasters

### Role in Ecosystem
<!-- subsection: fauna.behavior_ecology.role_in_ecosystem -->

#### Niche
<!-- path: fauna.behavior_ecology.role_in_ecosystem.niche | type: text -->

Examples:

- Apex predator
- Keystone species
- Detritivore
- Pollinator
- Ecosystem engineer

#### Impact on Environment
<!-- path: fauna.behavior_ecology.role_in_ecosystem.impact_on_environment | type: text -->

Questions:

- How does its presence affect its habitat ?

Examples:

- Maintains balance
- Causes destruction
- Shapes landscape

## Interaction with Sentient Beings & Culture
<!-- section: fauna.interaction_with_sentient_beings_culture -->

### Relationship with Humanoids/Civilizations
<!-- subsection: fauna.interaction_with_sentient_beings_culture.relationship_with_humanoids -->

#### General Perception
<!-- path: fauna.interaction_with_sentient_beings_culture.relationship_with_humanoids.general_perception | type: text -->

Examples:

- Pest
- Revered deity
- Dangerous monster
- Valuable resource
- Trusted companion
- Ominous omen

#### Common Interactions
<!-- path: fauna.interaction_with_sentient_beings_culture.relationship_with_humanoids.common_interactions | type: text -->

Examples:

- Hunted for sport/resources
- Domesticated
- Avoided
- Worshipped
- Feared
- Used in warfare

#### Direct Conflict/Competition
<!-- path: fauna.interaction_with_sentient_beings_culture.relationship_with_humanoids.direct_conflict_competition | type: text -->

Questions:

- Does it compete with humanoids for resources or territory?

### Domestication & Utility
<!-- subsection: fauna.interaction_with_sentient_beings_culture.domestication_utility -->

(Yes/No/Partially).

Questions:

- Can it be domesticated?

#### Uses
<!-- path: fauna.interaction_with_sentient_beings_culture.domestication_utility.uses | type: text -->

Examples:

- Mounts
- Livestock
- Labor
- Guardians
- Companions
- Food source
- Magical components
- Materials - hide
- Bone
- Venom
- Specific organs

### Cultural Significance & Lore
<!-- subsection: fauna.interaction_with_sentient_beings_culture.cultural_significance_lore -->

#### Role in Mythology/Legends
<!-- path: fauna.interaction_with_sentient_beings_culture.cultural_significance_lore.role_in_mythology_legends | type: text -->

Examples:

- Demigod
- Harbinger of doom
- Symbol of virtue/vice
- Ancient guardian - link to Mythos and Legend

#### Influence on Art/Rituals
<!-- path: fauna.interaction_with_sentient_beings_culture.cultural_significance_lore.influence_on_art_rituals | type: text -->

(link to Arts).

Questions:

- Does it appear in artwork?
- Is it part of religious or magical rituals?

#### Taboos/Superstitions
<!-- path: fauna.interaction_with_sentient_beings_culture.cultural_significance_lore.taboos_superstitions | type: text -->

Questions:

- Are there specific cultural taboos or superstitions associated with this creature?

#### Proverbs/Sayings
<!-- path: fauna.interaction_with_sentient_beings_culture.cultural_significance_lore.proverbs_sayings | type: text -->

Questions:

- Any common phrases derived from its behavior or characteristics?

## Magical, Esoteric & Genetic Properties
<!-- section: fauna.magical_esoteric_genetic_properties -->

#### Planar Connections (if applicable)
<!-- path: fauna.magical_esoteric_genetic_properties.planar_connections_if_applicable | type: text -->

Questions:

- Does it originate from another plane?
- Can it traverse between planes?
- Is it an avatar or servant of an otherworldly entity?

### Magical Properties/Affinities
<!-- subsection: fauna.magical_esoteric_genetic_properties.magical_properties_affinities -->

#### Innate Supernatural
<!-- path: fauna.magical_esoteric_genetic_properties.magical_properties_affinities.innate_magic | type: text -->

Does it possess natural magical abilities?

Examples:

- Elemental control
- Illusion casting
- Psychic powers
- Healing

#### Supernatural Auras/Resonance
<!-- path: fauna.magical_esoteric_genetic_properties.magical_properties_affinities.magical_auras_resonance | type: text -->

Questions:

- Does its presence affect magic in its vicinity (amplify, dampen, distort)?

#### Supernatural Components
<!-- path: fauna.magical_esoteric_genetic_properties.magical_properties_affinities.magical_components | type: text -->

Questions:

- Are parts of the creature used in spells, potions, or enchantments?

### Genetic Anomalies & Variations
<!-- subsection: fauna.magical_esoteric_genetic_properties.genetic_anomalies_variations -->

#### Known Subspecies/Variants
<!-- path: fauna.magical_esoteric_genetic_properties.genetic_anomalies_variations.known_subspecies_variants | type: text -->

Questions:

- Are there different breeds, regional variants, or magically altered forms?

#### Mutation Potential
<!-- path: fauna.magical_esoteric_genetic_properties.genetic_anomalies_variations.mutation_potential | type: text -->

Questions:

- Is it prone to mutation?
- What causes it?

#### Hybridization
<!-- path: fauna.magical_esoteric_genetic_properties.genetic_anomalies_variations.hybridization | type: text -->

Questions:

- Can it breed with other species (natural or magical)?

## Mature Theme Integration & Exploration
<!-- section: fauna.mature_theme_integration_exploration | flag: shadow -->

#### Depiction of Violence & Brutality
<!-- path: fauna.mature_theme_integration_exploration.depiction_of_violence_brutality | type: text -->

Does its existence lead to grim outcomes for others?

Questions:

- How does this creature engage in violence?
- Is it a particularly cruel, efficient, or terrifying predator?

Examples:

- A creature whose hunting methods are gruesome
- One that causes widespread ecological destruction forcing desperate measures

#### Aspects of Exploitation & Suffering
<!-- path: fauna.mature_theme_integration_exploration.aspects_of_exploitation_suffering | type: text -->

How is this creature exploited by sentient beings?

Questions:

- Does its existence cause suffering to other creatures or the environment?

Examples:

- Forced into gladiatorial combat
- Bred for painful magical experiments
- Harvested for organs/materials under brutal conditions
- Used in illegal or unethical industries

### Mature Theme Integration & Exploration
<!-- subsection: fauna.mature_theme_integration_exploration.mature_theme_integration_exploration | flag: shadow -->

#### Depiction of Violence & Brutality
<!-- path: fauna.mature_theme_integration_exploration.mature_theme_integration_exploration.depiction_of_violence_brutality_2 | type: text -->

Does its existence lead to grim outcomes for others?

Questions:

- How does this creature engage in violence?
- Is it a particularly cruel, efficient, or terrifying predator?

Examples:

- A creature whose hunting methods are gruesome
- One that causes widespread ecological destruction forcing desperate measures

#### Aspects of Exploitation & Suffering
<!-- path: fauna.mature_theme_integration_exploration.mature_theme_integration_exploration.aspects_of_exploitation_suffering_2 | type: text -->

How is this creature exploited by sentient beings?

Questions:

- Does its existence cause suffering to other creatures or the environment?

Examples:

- Forced into gladiatorial combat
- Bred for painful magical experiments
- Harvested for organs/materials under brutal conditions
- Used in illegal or unethical industries

#### Themes of Predation, Survival & Moral Compromise
<!-- path: fauna.mature_theme_integration_exploration.mature_theme_integration_exploration.themes_of_predation_survival_moral | type: text -->

Questions:

- Does the creature embody the harshness of survival?
- How do sentient beings justify their actions when interacting with it ?
- Does the creature force characters into morally compromising situations for their own survival or the survival of others?

Examples:

- Hunting it to extinction for profit
- Sacrificing others to it

#### Symbolism of Fear & The Grotesque
<!-- path: fauna.mature_theme_integration_exploration.mature_theme_integration_exploration.symbolism_of_fear_the_grotesque | type: text -->

Questions:

- Does the creature represent primal fears ?
- Is its appearance or behavior inherently grotesque or unsettling, challenging conventional notions of beauty or nature?

Examples:

- The unknown
- The monstrous
- Loss of control

#### Impact on Psychological & Societal Well-being
<!-- path: fauna.mature_theme_integration_exploration.mature_theme_integration_exploration.impact_on_psychological_societal_well | type: text -->

Questions:

- Does the creature's presence or actions cause widespread psychological trauma, paranoia, or despair in a community?
- Has it shaped societal taboos, rituals, or fears related to its existence?

#### Sexual & Reproductive Themes (if applicable)
<!-- path: fauna.mature_theme_integration_exploration.mature_theme_integration_exploration.sexual_reproductive_themes_if_applicable | type: text -->

Questions:

- Does the creature have unique or disturbing reproductive cycles?
- Are there myths or legends involving its mating habits, or interactions with sentient beings that touch upon themes of seduction, coercion, or unnatural unions?
- Does its very existence challenge or reflect societal norms around sexuality, fertility, or procreation?

# Fauna (Quick Bestiary)
<!-- id: fauna-v2-1 | category: Species & Ecosystems | kind: template | sig: FAU | sig_status: source | version: 2.1 | supersedes: fauna | origin: source | domains: fiction, science -->

*Display name: The Zoologist's Bestiary (Version 2.1): A Fauna Codex*

A compact version of the fauna template for quick creature entries, including optional game statistics.

## Overview
<!-- section: fauna-v2-1.overview -->

A quick, at-a-glance summary of the creature.

#### Name
<!-- path: fauna-v2-1.overview.name | type: text -->

Common name & any scholarly/regional names.

#### Fauna Type
<!-- path: fauna-v2-1.overview.fauna_type | type: text -->

Examples:

- Beast
- Magical Beast
- Aberration
- Dragon

#### Location
<!-- path: fauna-v2-1.overview.location | type: link -->

The Regions or Continents it inhabits. Link to Region template.

Links to: `region`

#### Temperament
<!-- path: fauna-v2-1.overview.temperament | type: text -->

RESTORED.

Examples:

- Aggressive
- Timid
- Docile
- Territorial

#### Diet
<!-- path: fauna-v2-1.overview.diet | type: text -->

RESTORED) (Carnivore, Herbivore, Omnivore, etc.

#### Social Structure
<!-- path: fauna-v2-1.overview.social_structure | type: text -->

RESTORED) (Solitary, Pack, Herd, Hive, etc.

#### TTRPG Link
<!-- path: fauna-v2-1.overview.ttrpg_link | type: text -->

creature's Foe template for game mechanics.

## Physical Description
<!-- section: fauna-v2-1.physical_description -->

#### Anatomy & Appearance
<!-- path: fauna-v2-1.physical_description.anatomy_appearance | type: text -->

Size, shape, coloration, key physical features.

#### Senses
<!-- path: fauna-v2-1.physical_description.senses | type: text -->

Any unusual or heightened senses.

Examples:

- Echolocation
- Can see in magical darkness

#### Life Cycle & Reproduction
<!-- path: fauna-v2-1.physical_description.life_cycle_reproduction | type: text -->

REVISED) (Growth stages, average lifespan, and how it reproduces.

## Behavior & Ecology
<!-- section: fauna-v2-1.behavior_ecology -->

#### Habitat
<!-- path: fauna-v2-1.behavior_ecology.habitat | type: text -->

RESTORED) (The specific type of environment it lives in.

Examples:

- Dense, temperate forests
- Subterranean cave networks
- Arctic tundra

#### Role in Ecosystem
<!-- path: fauna-v2-1.behavior_ecology.role_in_ecosystem | type: text -->

RESTORED) (Its function in the food web.

Examples:

- Apex predator
- Keystone species
- Scavenger
- Pollinator

#### Detailed Behavior
<!-- path: fauna-v2-1.behavior_ecology.detailed_behavior | type: text -->

Expanded descriptions of its social structure, diet, and temperament noted in the Overview.

## Combat & Abilities
<!-- section: fauna-v2-1.combat_abilities -->

#### General Tactics
<!-- path: fauna-v2-1.combat_abilities.general_tactics | type: text -->

Questions:

- How does it behave in a fight?

Examples:

- Ambushes prey
- Fights with pack coordination
- Prefers to intimidate foes before attacking

#### Special Abilities
<!-- path: fauna-v2-1.combat_abilities.special_abilities | type: text -->

Describe any unique abilities from a lore perspective.

Examples:

- Can camouflage its hide
- Its blood is a potent acid
- Can regenerate minor wounds

#### Known Weaknesses
<!-- path: fauna-v2-1.combat_abilities.known_weaknesses | type: text -->

Questions:

- RESTORED) (Are there any specific vulnerabilities?

Examples:

- Aversion to fire
- Vulnerable to sonic attacks
- Cannot cross running water

## Harvestable Components
<!-- section: fauna-v2-1.harvestable_components -->

#### Component Name
<!-- path: fauna-v2-1.harvestable_components.component_name | type: text -->

Examples:

- A rare feather
- Basilisk Eye

#### Harvesting
<!-- path: fauna-v2-1.harvestable_components.harvesting | type: text -->

A brief note on acquiring it.

#### Properties & Uses
<!-- path: fauna-v2-1.harvestable_components.properties_uses | type: text -->

Questions:

- What is it for?

Examples:

- Prized fletching for arrows
- Key ingredient in petrification antidotes

## Domestication & Taming
<!-- section: fauna-v2-1.domestication_taming -->

#### Taming Difficulty
<!-- path: fauna-v2-1.domestication_taming.taming_difficulty | type: text -->

Questions:

- Can this creature be tamed?
- Is it common or exceedingly rare?

#### Uses
<!-- path: fauna-v2-1.domestication_taming.uses | type: text -->

Questions:

- If domesticated, what is it used for?

Examples:

- Mount
- Beast of burden
- Familiar
- Guardian

## Lore & Significance
<!-- section: fauna-v2-1.lore_significance -->

#### Cultural Significance
<!-- path: fauna-v2-1.lore_significance.cultural_significance | type: link -->

Its role in local myths, legends, or heraldry. Link to the Myth & Legend Entry template if applicable.

Links to: `myth-legend-entry`

#### History
<!-- path: fauna-v2-1.lore_significance.history | type: text -->

Questions:

- Any major historical events involving this creature?

# Flora
<!-- id: flora | category: Species & Ecosystems | kind: template | sig: FLO | sig_status: source | origin: source | domains: fiction, science -->

*Display name: The Botanist's Scroll: A Flora Codex*

Describes a plant, fungus or other flora in depth: biology, habitat, uses, dangers and cultural significance.

## Flora Identification & Overview
<!-- section: flora.flora_identification_overview -->

### Plant Name & Designations
<!-- subsection: flora.flora_identification_overview.plant_name_designations -->

#### Formal Botanical Name
<!-- path: flora.flora_identification_overview.plant_name_designations.formal_botanical_name | type: text -->

Examples:

- A named world lux
- Nocturnus sanguis

#### Common Name(s)
<!-- path: flora.flora_identification_overview.plant_name_designations.common_names | type: text -->

Examples:

- A sun-tracking flower
- A red-rooted medicinal plant
- A sound-producing tree
- A shade-loving vine

#### Local Nicknames/Slang
<!-- path: flora.flora_identification_overview.plant_name_designations.local_nicknames_slang | type: text -->

Examples:

- A luminous weed
- A plant that emits sound when cut
- A poison with an evocative folk name

#### Associated Legends/Folklore
<!-- path: flora.flora_identification_overview.plant_name_designations.associated_legends_folklore | type: text -->

Link to relevant "Whispers of Antiquity: A Myth & Legend Codex" entries if applicable.

### Type & Classification
<!-- subsection: flora.flora_identification_overview.type_classification -->

#### Primary Classification
<!-- path: flora.flora_identification_overview.type_classification.primary_classification | type: text -->

Examples:

- Tree
- Shrub
- Herb
- Fungus
- Vine
- Moss
- Aquatic Plant
- Parasite
- Bioluminescent Organism
- Sentient Plant
- Symbiotic Organism

#### Growth Habit
<!-- path: flora.flora_identification_overview.type_classification.growth_habit | type: text -->

Examples:

- Single stalk
- Sprawling
- Climbing
- Arboreal
- Subterranean
- Floating

#### Related Species/Family (if applicable)
<!-- path: flora.flora_identification_overview.type_classification.related_species_family_if_applicable | type: text -->

Questions:

- Does it belong to a broader botanical family within the setting?

### Habitat & Environment
<!-- subsection: flora.flora_identification_overview.habitat_environment -->

#### Native Region(s)
<!-- path: flora.flora_identification_overview.habitat_environment.native_regions | type: text -->

Link to "the Region template" or "Hearth & Haunt: A Local Area Gazetteer" entries.

#### Specific Biome/Ecosystem
<!-- path: flora.flora_identification_overview.habitat_environment.specific_biome_ecosystem | type: text -->

Examples:

- Dense forest floor
- High mountain peaks
- Volcanic plains
- Deep ocean trenches
- Arid desert
- Magically saturated swamp
- Urban cracks

#### Required Environmental Conditions
<!-- path: flora.flora_identification_overview.habitat_environment.required_environmental_conditions | type: text -->

Examples:

- Full sun
- Perpetual shade
- High humidity
- Specific soil type
- Volcanic heat
- Magical energy
- Cold temperatures
- Proximity to specific minerals

#### Interaction with Ecosystem
<!-- path: flora.flora_identification_overview.habitat_environment.interaction_with_ecosystem | type: text -->

Examples:

- Pioneer species
- Keystone species
- Invasive
- Rare
- Endangered

## Physical Characteristics & Life Cycle
<!-- section: flora.physical_characteristics_life_cycle -->

### Size & Appearance
<!-- subsection: flora.physical_characteristics_life_cycle.size_appearance -->

#### Typical Size
<!-- path: flora.physical_characteristics_life_cycle.size_appearance.typical_size | type: text -->

Height, width, diameter.

#### Coloration
<!-- path: flora.physical_characteristics_life_cycle.size_appearance.coloration | type: text -->

Leaves, flowers, bark, fruit/spores.

Questions:

- Are colors stable or do they shift with time/conditions?

#### Texture & Form
<!-- path: flora.physical_characteristics_life_cycle.size_appearance.texture_form | type: text -->

Examples:

- Smooth
- Rough
- Spiny
- Delicate
- Robust
- Crystalline
- Fleshy
- Fibrous

#### Distinctive Features
<!-- path: flora.physical_characteristics_life_cycle.size_appearance.distinctive_features | type: text -->

Examples:

- Peculiar leaf shapes
- Glowing veins
- Unique flower structures
- Unusual bark patterns
- Thorns
- Tendrils
- Root systems

#### Root System Description
<!-- path: flora.physical_characteristics_life_cycle.size_appearance.root_system_description | type: text -->

Deep taproot, shallow and spreading, aerial roots, symbiotic fungal network.

### Life Cycle & Reproduction
<!-- subsection: flora.physical_characteristics_life_cycle.life_cycle_reproduction -->

#### Lifespan
<!-- path: flora.physical_characteristics_life_cycle.life_cycle_reproduction.lifespan | type: number -->

Annual, perennial, centuries, millennia.

#### Growth Rate
<!-- path: flora.physical_characteristics_life_cycle.life_cycle_reproduction.growth_rate | type: text -->

Slow, moderate, rapid.

#### Reproductive Method
<!-- path: flora.physical_characteristics_life_cycle.life_cycle_reproduction.reproductive_method | type: text -->

Seeds, spores, cuttings, budding, asexual, sexual, magical propagation, hybridizing.

#### Pollination/Dispersal Method
<!-- path: flora.physical_characteristics_life_cycle.life_cycle_reproduction.pollination_dispersal_method | type: text -->

Wind, insects, animals, magical currents, explosive dehiscence.

#### Flowering/Fruiting Cycle
<!-- path: flora.physical_characteristics_life_cycle.life_cycle_reproduction.flowering_fruiting_cycle | type: text -->

Seasonal, rare, specific triggers.

### Anatomy & Internal Structure
<!-- subsection: flora.physical_characteristics_life_cycle.anatomy_internal_structure -->

#### Internal Composition
<!-- path: flora.physical_characteristics_life_cycle.anatomy_internal_structure.internal_composition | type: text -->

Examples:

- Woody
- Pulpy
- Crystalline
- Metallic
- Fluid-filled
- Empty

#### Vascular System
<!-- path: flora.physical_characteristics_life_cycle.anatomy_internal_structure.vascular_system | type: text -->

Questions:

- Does it have sap, blood, a unique fluid, or magical channels?

#### Defense Mechanisms
<!-- path: flora.physical_characteristics_life_cycle.anatomy_internal_structure.defense_mechanisms | type: text -->

Examples:

- Thorns
- Poisons
- Camouflage
- Rapid movement
- Hard shell
- Symbiotic protectors
- Magical wards

## Unique Properties & Interactions
<!-- section: flora.unique_properties_interactions -->

### Magical/Supernatural Properties
<!-- subsection: flora.unique_properties_interactions.magical_supernatural_properties -->

#### Inherent Supernatural Aura
<!-- path: flora.unique_properties_interactions.magical_supernatural_properties.inherent_magical_aura | type: text -->

Questions:

- Does it radiate a specific type of magic ?

Examples:

- Healing
- Destructive
- Illusory
- Elemental

#### Supernatural Uses/Components
<!-- path: flora.unique_properties_interactions.magical_supernatural_properties.magical_uses_components | type: text -->

Questions:

- Can parts of it be used in spellcasting, potion brewing, enchanting, or rituals?
- What effects do they have?

#### Planar Connections
<!-- path: flora.unique_properties_interactions.magical_supernatural_properties.planar_connections | type: text -->

Questions:

- Does it grow near or create weak spots to other planes, or does it draw energy from them?

#### Sentience/Communication
<!-- path: flora.unique_properties_interactions.magical_supernatural_properties.sentience_communication | type: text -->

Questions:

- Is the plant sentient, semi-sentient, or does it communicate in any way ?

Examples:

- Telepathically
- Through vibrations
- Through scent

### Biological/Chemical Properties
<!-- subsection: flora.unique_properties_interactions.biological_chemical_properties -->

#### Toxicity/Beneficial Effects
<!-- path: flora.unique_properties_interactions.biological_chemical_properties.toxicity_beneficial_effects | type: text -->

Questions:

- Is any part of it poisonous, medicinal, psychoactive, or nourishing?

#### Chemical Composition
<!-- path: flora.unique_properties_interactions.biological_chemical_properties.chemical_composition | type: text -->

Questions:

- Are there unique compounds it produces ?

Examples:

- Rare metals
- Exotic gases
- Strange oils
- Glowing sap

#### Adaptations
<!-- path: flora.unique_properties_interactions.biological_chemical_properties.adaptations | type: text -->

Questions:

- Any unique adaptations to its environment ?

Examples:

- Surviving extreme temperatures
- Drawing nutrients from unusual sources
- Resisting radiation

#### Symbiotic/Parasitic Relationships
<!-- path: flora.unique_properties_interactions.biological_chemical_properties.symbiotic_parasitic_relationships | type: text -->

Questions:

- Does it have essential relationships with other flora, fauna, or fungi?

### Resource & Utilitarian Uses
<!-- subsection: flora.unique_properties_interactions.resource_utilitarian_uses -->

#### Economic Value
<!-- path: flora.unique_properties_interactions.resource_utilitarian_uses.economic_value | type: text -->

Questions:

- Is it harvested for timber, fibers, food, medicine, dyes, rare minerals, magical reagents, or other valuable resources?

#### Crafting/Construction
<!-- path: flora.unique_properties_interactions.resource_utilitarian_uses.crafting_construction | type: text -->

Questions:

- Can its parts be used to create tools, weapons, armor, buildings, or clothing?

#### Culinary Uses
<!-- path: flora.unique_properties_interactions.resource_utilitarian_uses.culinary_uses | type: text -->

Questions:

- Is it edible?
- What are its flavors, nutritional values, and preparation methods?

#### Other Practical Uses
<!-- path: flora.unique_properties_interactions.resource_utilitarian_uses.other_practical_uses | type: text -->

Examples:

- Fuel
- Illumination
- Shelter
- Air purification
- Defense

## Cultural Significance & Mature Theme Integration
<!-- section: flora.cultural_significance_mature_theme | flag: shadow -->

### Cultural Perceptions & Uses
<!-- subsection: flora.cultural_significance_mature_theme.cultural_perceptions_uses -->

#### Symbolism
<!-- path: flora.cultural_significance_mature_theme.cultural_perceptions_uses.symbolism | type: text -->

Questions:

- What does this plant symbolize to various cultures or factions ?

Examples:

- Life
- Death
- Fertility
- Purity
- Corruption
- Forbidden knowledge
- Resilience
- Suffering

#### Ritual/Ceremonial Role
<!-- path: flora.cultural_significance_mature_theme.cultural_perceptions_uses.ritual_ceremonial_role | type: text -->

Questions:

- Is it used in religious ceremonies, rites of passage, funerary rites, or magical rituals?

#### Folklore & Superstitions
<!-- path: flora.cultural_significance_mature_theme.cultural_perceptions_uses.folklore_superstitions | type: text -->

Are there common beliefs, proverbs, or superstitions associated with it?

Examples:

- Don't walk under a sound-producing tree after dusk
- A red-rooted medicinal plant brings dark dreams

#### Aesthetic/Artistic Inspiration
<!-- path: flora.cultural_significance_mature_theme.cultural_perceptions_uses.aesthetic_artistic_inspiration | type: text -->

Questions:

- Does it appear in art, literature, music, or architecture?

### Mature Theme Integration
<!-- subsection: flora.cultural_significance_mature_theme.mature_theme_integration | flag: shadow -->

#### Desire & Pleasure
<!-- path: flora.cultural_significance_mature_theme.mature_theme_integration.desire_pleasure | type: text -->

Are its fruits or flowers symbols of sensuality, temptation, or forbidden delights?

Questions:

- Does the plant produce intoxicating effects, aphrodisiacs, hallucinogens that induce intense pleasure, or components for elaborate sexual rituals?

Examples:

- A narcotic flower" that cause euphoric addiction
- A sensation-enhancing nectar" that enhances physical sensation

#### Corruption & Decay
<!-- path: flora.cultural_significance_mature_theme.mature_theme_integration.corruption_decay | type: text -->

Does it cause physical or mental degradation in those who consume or interact with it?

Questions:

- Does it thrive in environments of decay, feed on negative emotions, or represent moral corruption?

Examples:

- Grave Moss" that grows only on sites of mass death
- Corrupting Vine" that slowly turns victims into sentient mulch

#### Violence & Sacrifice
<!-- path: flora.cultural_significance_mature_theme.mature_theme_integration.violence_sacrifice | type: text -->

Does its cultivation or harvesting require painful or morally compromising methods?

Questions:

- Is it used in brutal rituals, as a source for potent poisons, or does it actively consume living beings?

Examples:

- Crimson Thorns" that demand blood sacrifices to flower
- Carnivorous vines" that ensnare and digest intelligent creatures

#### Oppression & Control
<!-- path: flora.cultural_significance_mature_theme.mature_theme_integration.oppression_control | type: text -->

Is its magic or resource used to control others?

Questions:

- Is its growth or harvesting linked to exploitative labor, slavery, or the suppression of certain populations?

Examples:

- Mind-Meld Fungi" used by a ruling class to control dissent
- Slave Blossom" whose spores pacify workers

#### Trauma & Loss
<!-- path: flora.cultural_significance_mature_theme.mature_theme_integration.trauma_loss | type: text -->

Does the plant grow on sites of great tragedy, or does it evoke feelings of grief, despair, or past trauma?

Examples:

- Widow's Tears" that grow only where tears of sorrow have fallen
- Echo-Weed" that carries the psychic imprints of past suffering

#### Forbidden Knowledge & Taboos
<!-- path: flora.cultural_significance_mature_theme.mature_theme_integration.forbidden_knowledge_taboos | type: text -->

Is its study or use forbidden?

Questions:

- Does it yield insights or abilities that are considered taboo or dangerous, perhaps at a terrible cost to sanity or morality?

Examples:

- Oracle Leaves" that grant prophetic visions but drive users mad
- A wood believed to reveal lies" whose sap forces confessions
- Regardless of consequence

## Narrative Hooks & Potential
<!-- section: flora.narrative_hooks_potential -->

#### Primary Conflicts or Mysteries
<!-- path: flora.narrative_hooks_potential.primary_conflicts_or_mysteries | type: list -->

Questions:

- What dangers or unanswered questions does this plant pose to characters or societies?
- Is there a mystery surrounding its origin, unusual properties, or a hidden use?

#### Story Potential
<!-- path: flora.narrative_hooks_potential.adventure_story_potential | type: text -->

What kinds of quests or plotlines could involve this flora? How can its unique characteristics fuel stories involving mature themes?

Examples:

- Seeking a rare bloom for a cure
- Destroying an invasive magical plant
- Discovering its hidden properties
- Surviving its dangers
- A quest for "a narcotic flower" forcing moral compromises
- A struggle against a "Corrupting Vine" that tests internal fortitude
- A rebellion sparked by the abuse of "Slave Blossom

#### Integration with Other Elements
<!-- path: flora.narrative_hooks_potential.integration_with_other_elements | type: text -->

# Flora (Quick Compendium)
<!-- id: flora-v2-1 | category: Species & Ecosystems | kind: template | sig: FLO | sig_status: source | version: 2.1 | supersedes: flora | origin: source | domains: fiction, science -->

*Display name: The Botanist's Compendium (Version 2.1): A Flora Codex*

A compact version of the flora template focused on identification, habitat and practical uses.

## Overview
<!-- section: flora-v2-1.overview -->

#### Name
<!-- path: flora-v2-1.overview.name | type: text -->

Common name of the plant & any scholarly or regional names.

#### Flora Type
<!-- path: flora-v2-1.overview.flora_type | type: text -->

Examples:

- Tree
- Flower
- Fungus
- Vine
- Algae
- Magical Plant

#### Location
<!-- path: flora-v2-1.overview.location | type: link -->

The Regions or Continents it's found in. Link to Region template.

Links to: `region`

#### Climate
<!-- path: flora-v2-1.overview.climate | type: text -->

The general climate it thrives in.

Examples:

- Arid
- Temperate
- Arctic

#### TTRPG Link
<!-- path: flora-v2-1.overview.ttrpg_link | type: link -->

(ADDED) Link to the Foe / Adversary template.

Links to: `foe`

## Physical Description
<!-- section: flora-v2-1.physical_description -->

#### Appearance
<!-- path: flora-v2-1.physical_description.appearance | type: text -->

Size, shape, coloration, flowers, fruits, root system.

#### Senses
<!-- path: flora-v2-1.physical_description.senses | type: text -->

Questions:

- RESTORED) (How does it perceive its environment?

Examples:

- Responds to touch
- Follows sources of light
- Sensitive to magical auras

#### Life Cycle & Reproduction
<!-- path: flora-v2-1.physical_description.life_cycle_reproduction | type: text -->

How it reproduces—seeds, spores, runners—and its growth stages.

#### Seasonality
<!-- path: flora-v2-1.physical_description.seasonality | type: text -->

RESTORED) (Its behavior throughout the year.

Questions:

- When does it bloom, bear fruit, or lie dormant?

## Harvestable Properties & Uses
<!-- section: flora-v2-1.harvestable_properties_uses -->

This section details the practical uses of the plant's components.

#### Edible
<!-- path: flora-v2-1.harvestable_properties_uses.edible | type: text -->

Questions:

- Is it edible?
- Which parts?
- Any special preparation needed?

#### Medicinal
<!-- path: flora-v2-1.harvestable_properties_uses.medicinal | type: text -->

Its use in healing, alchemy, or potions.

Questions:

- What does it treat?

#### Poisonous / Toxic
<!-- path: flora-v2-1.harvestable_properties_uses.poisonous_toxic | type: link -->

Its toxic properties. Link to Affliction or Condition.

Questions:

- What are its effects?

Links to: `affliction`, `condition`

#### Crafting
<!-- path: flora-v2-1.harvestable_properties_uses.crafting | type: text -->

Its use in making objects.

Examples:

- Wood for bows
- Fibers for rope
- Dyes

#### Supernatural
<!-- path: flora-v2-1.harvestable_properties_uses.magical | type: text -->

Questions:

- Any inherent magical properties?

Examples:

- Glows in the dark
- Resists fire
- A key component in spell rituals

## Ecology & Cultivation
<!-- section: flora-v2-1.ecology_cultivation -->

#### Habitat
<!-- path: flora-v2-1.ecology_cultivation.habitat | type: text -->

The specific type of environment it grows in.

Examples:

- Shaded forest floor
- Sun-drenched riverbanks
- Parasitic on other trees

#### Role in Ecosystem
<!-- path: flora-v2-1.ecology_cultivation.role_in_ecosystem | type: text -->

Its function.

Examples:

- Primary food source for deer
- Fixes nitrogen in the soil
- Chokes out competing species

#### Cultivation
<!-- path: flora-v2-1.ecology_cultivation.cultivation | type: text -->

Questions:

- Can it be farmed?
- How difficult is it to grow?

## Lore & Significance
<!-- section: flora-v2-1.lore_significance -->

#### Cultural Significance
<!-- path: flora-v2-1.lore_significance.cultural_significance | type: text -->

Its role in local myths, symbols, or traditions.

Questions:

- Is it a royal symbol, a religious icon, a common weed?

#### History
<!-- path: flora-v2-1.lore_significance.history | type: text -->

Questions:

- Any major historical events involving this plant?

## Narrative Data
<!-- section: flora-v2-1.narrative_data -->

#### Narrative Hooks
<!-- path: flora-v2-1.narrative_data.narrative_hooks | type: list -->

List 2-3 adventure ideas.

Examples:

- A quest to find this rare flower to cure a poisoned king
- A blight is killing all the crops, and its cause must be found
- A new, highly addictive drug is being made from this plant's pollen

#### Thematic Resonance
<!-- path: flora-v2-1.narrative_data.thematic_resonance | type: text -->

Questions:

- How does this plant represent a theme?

Examples:

- The rare, resilient flower that only grows on battlefields represents hope in the midst of conflict

# People / Sentient Species
<!-- id: race | category: Species & Ecosystems | kind: template | sig: RAC | sig_status: source | origin: source | domains: fiction, science -->

*Display name: The Loom of Life: A Race Codex Template*

Describes a sapient species or people: biology, psychology, society, culture, history and relations with others.

## Race Identification & Overview
<!-- section: race.race_identification_overview -->

### Race Name & Designations
<!-- subsection: race.race_identification_overview.race_name_designations -->

#### Formal Name
<!-- path: race.race_identification_overview.race_name_designations.formal_name | type: text -->

Examples:

- A draconic humanoid species (scientific name)
- An ancient city
- An earth-worshipping sect

#### Common Names/Nicknames
<!-- path: race.race_identification_overview.race_name_designations.common_names_nicknames | type: text -->

Examples:

- Dragon-kin
- A subgroup of a sapient species
- A subterranean subgroup of a sapient species

#### Self-Designation
<!-- path: race.race_identification_overview.race_name_designations.self_designation | type: text -->

Questions:

- What do they call themselves?

#### Derogatory Terms (if any)
<!-- path: race.race_identification_overview.race_name_designations.derogatory_terms_if_any | type: text -->

Questions:

- What slurs or insults are used against them, and why?

#### Classification
<!-- path: race.race_identification_overview.race_name_designations.classification | type: text -->

Examples:

- Humanoid
- Beastfolk
- Construct
- Elemental
- Ethereal
- Planar Native

### Origin & History
<!-- subsection: race.race_identification_overview.origin_history -->

#### Creation Myth/Origin Story
<!-- path: race.race_identification_overview.origin_history.creation_myth_origin_story | type: text -->

Questions:

- How do they believe they came to be ?

Examples:

- Divine creation
- Evolution
- Magical experiment
- Ancient curse

#### Historical Genesis
<!-- path: race.race_identification_overview.origin_history.historical_genesis | type: text -->

Questions:

- What is their known historical origin ?

Examples:

- Split from a parent species
- Emerged from a specific location or event

#### First Appearance in History
<!-- path: race.race_identification_overview.origin_history.first_appearance_in_history | type: text -->

Questions:

- When did they first become a recognized presence in the world?

#### Major Migrations/Dispersals
<!-- path: race.race_identification_overview.origin_history.major_migrations_dispersals | type: list -->

Questions:

- Have they moved significantly across the world, and if so, when and why?

#### Periods of Prominence/Decline
<!-- path: race.race_identification_overview.origin_history.periods_of_prominence_decline | type: text -->

Questions:

- Were there times they were powerful, or times they were nearly wiped out?

### General Demographics & Distribution
<!-- subsection: race.race_identification_overview.general_demographics_distribution -->

#### Approximate Population
<!-- path: race.race_identification_overview.general_demographics_distribution.approximate_population | type: text -->

Examples:

- Millions
- Scattered hundreds
- A dying few

#### Geographical Distribution
<!-- path: race.race_identification_overview.general_demographics_distribution.geographical_distribution | type: text -->

(Link to relevant File and File entries).

Questions:

- Where are they primarily found in the world?

#### Typical Settlement Types
<!-- path: race.race_identification_overview.general_demographics_distribution.typical_settlement_types | type: text -->

Examples:

- Vast underground cities
- Nomadic tribes
- Secluded forest villages
- Bustling port districts
- Floating sky-citadels

### Overall Impression & Reputation
<!-- subsection: race.race_identification_overview.overall_impression_reputation -->

#### Dominant Stereotype/First Impression
<!-- path: race.race_identification_overview.overall_impression_reputation.dominant_stereotype_first_impression | type: text -->

Questions:

- What do other races generally think of them ?

Examples:

- Honorable warriors
- Conniving merchants
- Savage brutes
- Wise scholars

#### Underlying Truth vs. Stereotype
<!-- path: race.race_identification_overview.overall_impression_reputation.underlying_truth_vs_stereotype | type: text -->

Questions:

- How accurate is this impression?
- What nuances are missed?

#### Relationship with Other Races
<!-- path: race.race_identification_overview.overall_impression_reputation.relationship_with_other_races | type: text -->

Questions:

- Are they generally allied, hostile, isolated, or coexisting uneasily with others?

## Biology & Physiology
<!-- section: race.biology_physiology -->

### Physical Characteristics
<!-- subsection: race.biology_physiology.physical_characteristics -->

#### Average Height & Build
<!-- path: race.biology_physiology.physical_characteristics.average_height_build | type: text -->

Examples:

- Tall and lithe
- Short and stout
- Gangly and imposing

#### Skin/Hair/Eye Coloration
<!-- path: race.biology_physiology.physical_characteristics.skin_hair_eye_coloration | type: text -->

Typical range of colors.

#### Distinguishing Features
<!-- path: race.biology_physiology.physical_characteristics.distinguishing_features | type: text -->

Examples:

- Horns
- Scales
- Fur
- Extra limbs
- Glowing eyes
- Unique bone structures
- Bioluminescent patterns
- A faint aura of psychic energy

#### Sexual Dimorphism (if any)
<!-- path: race.biology_physiology.physical_characteristics.sexual_dimorphism_if_any | type: text -->

Differences between sexes.

Examples:

- Size
- Coloration
- Presence of certain features

#### Lifespan & Stages of Life
<!-- path: race.biology_physiology.physical_characteristics.lifespan_stages_of_life | type: text -->

Questions:

- How long do they live?
- Distinct life stages (childhood, adolescence, Maturehood, elder)?

#### Aging Process
<!-- path: race.biology_physiology.physical_characteristics.aging_process | type: text -->

Questions:

- How do they age physically and mentally?

### Sensory & Adaptive Abilities
<!-- subsection: race.biology_physiology.sensory_adaptive_abilities -->

#### Dominant Senses
<!-- path: race.biology_physiology.sensory_adaptive_abilities.dominant_senses | type: text -->

Questions:

- Are any senses particularly acute or dull ?

Examples:

- Keen sight
- Echolocation
- Magical sensitivity

#### Natural Defenses/Offenses
<!-- path: race.biology_physiology.sensory_adaptive_abilities.natural_defenses_offenses | type: text -->

Examples:

- Claws
- Venom
- Tough hide
- Natural camouflage
- Innate magical abilities
- Extreme heat/cold resistance

#### Environmental Adaptations
<!-- path: race.biology_physiology.sensory_adaptive_abilities.environmental_adaptations | type: text -->

Questions:

- Are they suited to specific environments ?

Examples:

- Underwater breathing
- Flight
- Subterranean vision
- Heat resistance

### Reproductive & Biological Peculiarities
<!-- subsection: race.biology_physiology.reproductive_biological_peculiarities -->

#### Reproductive Method
<!-- path: race.biology_physiology.reproductive_biological_peculiarities.reproductive_method | type: text -->

Examples:

- Viviparous
- Oviparous
- Asexual
- Budding
- Magical creation

#### Gestation/Incubation Period
<!-- path: race.biology_physiology.reproductive_biological_peculiarities.gestation_incubation_period | type: text -->

#### Number of Offspring
<!-- path: race.biology_physiology.reproductive_biological_peculiarities.number_of_offspring | type: number -->

#### Unusual Biological Needs/Weaknesses
<!-- path: race.biology_physiology.reproductive_biological_peculiarities.unusual_biological_needs_weaknesses | type: text -->

Examples:

- Require specific magical energies
- Vulnerable to certain materials
- Need to consume unusual substances
- Susceptible to unique diseases

#### Mature Theme Link
<!-- path: race.biology_physiology.reproductive_biological_peculiarities.mature_theme_link | type: text | flag: shadow -->

Peculiarities in Mating Rituals/Physiology: Are there unusual or extreme aspects to their courtship, reproduction, or biological drives?

Examples:

- Bioluminescent displays linked to fertility
- Mating cycles that induce uncontrollable urges
- Pheromones with powerful effects
- Ritualistic combat for mates
- Specific physiological requirements for reproduction that limit or define sexual interactions

## Psychology & Mentality
<!-- section: race.psychology_mentality -->

### Core Values & Philosophical Leanings
<!-- subsection: race.psychology_mentality.core_values_philosophical_leanings -->

What do they fundamentally believe in?

#### Defining Ideals
<!-- path: race.psychology_mentality.core_values_philosophical_leanings.defining_ideals | type: text -->

Questions:

- What principles guide their decisions and actions?

### Common Personality Traits
<!-- subsection: race.psychology_mentality.common_personality_traits -->

Questions:

- Are they generally introverted/extroverted, aggressive/peaceful, emotional/stoic?

#### Tendencies
<!-- path: race.psychology_mentality.common_personality_traits.tendencies | type: text -->

Questions:

- Are there common psychological tendencies ?

Examples:

- Prone to obsession
- Deeply empathetic
- Highly logical
- Easily manipulated
- Fiercely independent

### Learning & Communication
<!-- subsection: race.psychology_mentality.learning_communication -->

How do they acquire knowledge?

#### Communication Style
<!-- path: race.psychology_mentality.learning_communication.communication_style | type: text -->

Examples:

- Direct
- Subtle
- Telepathic
- Non-verbal

#### Problem-Solving Approach
<!-- path: race.psychology_mentality.learning_communication.problem_solving_approach | type: text -->

Questions:

- Do they favor brute force, cunning, diplomacy, or magic?

### Emotional Range & Expression
<!-- subsection: race.psychology_mentality.emotional_range_expression -->

Questions:

- How do they experience and express emotions?
- Are some emotions taboo or heightened?

#### Mature Theme Link
<!-- path: race.psychology_mentality.emotional_range_expression.mature_theme_link_2 | type: text | flag: shadow -->

Questions:

- Expression of Darker Emotions/Drives: How do they handle (or fail to handle) emotions like rage, despair, lust, envy, or cruelty?
- Are there societal outlets, rituals, or suppressions for these?
- Do these emotions manifest in unique or unsettling ways?

## Culture & Society
<!-- section: race.culture_society -->

### Social Structure & Hierarchy
<!-- subsection: race.culture_society.social_structure_hierarchy -->

#### Family Units
<!-- path: race.culture_society.social_structure_hierarchy.family_units | type: text -->

Questions:

- What constitutes a family ?

Examples:

- Nuclear
- Extended
- Communal

#### Clan/Tribe/Nation Structure
<!-- path: race.culture_society.social_structure_hierarchy.clan_tribe_nation_structure | type: text -->

Questions:

- How are larger groups organized?

#### Class System (if any)
<!-- path: race.culture_society.social_structure_hierarchy.class_system_if_any | type: text -->

Questions:

- Are there distinct social classes, and how are they determined?

#### Governance & Leadership
<!-- path: race.culture_society.social_structure_hierarchy.governance_leadership | type: text -->

Examples:

- Monarchy
- Democracy
- Tribal council
- Matriarchy
- Theocracy
- Collective consciousness). (Link to relevant entries

### Laws, Ethics & Justice
<!-- subsection: race.culture_society.laws_ethics_justice -->

#### Core Legal Principles
<!-- path: race.culture_society.laws_ethics_justice.core_legal_principles | type: text -->

Questions:

- What are their most fundamental laws?

#### System of Justice
<!-- path: race.culture_society.laws_ethics_justice.system_of_justice | type: text -->

Questions:

- How are laws enforced?
- Punishments for crimes?

#### Mature Theme Link
<!-- path: race.culture_society.laws_ethics_justice.mature_theme_link_3 | type: text | flag: shadow -->

Questions:

- Laws/Customs Around Sex, Violence, & Morality: Are there unique or extreme laws/customs concerning sexual conduct ?
- How is violence treated legally and culturally ?
- Are there accepted practices that other cultures would consider morally repugnant ?

Examples:

- Polyamory
- Forced mating
- Ritualized orgies
- Sexual slavery
- Complete abstinence
- Specific sexual taboos
- Accepted brutality
- Ritual combat
- Capital punishment for minor offenses
- Cannibalism
- Ritual sacrifice
- Torture
- Mind control

### Economy & Technology
<!-- subsection: race.culture_society.economy_technology -->

#### Primary Industries
<!-- path: race.culture_society.economy_technology.primary_industries | type: list -->

Questions:

- How do they sustain themselves ?

Examples:

- Agriculture
- Mining
- Trade
- Magic
- Warfare

#### Trade Relations
<!-- path: race.culture_society.economy_technology.trade_relations | type: text -->

Questions:

- Do they trade with other races, or are they self-sufficient?

#### Technological/Supernatural Advancement
<!-- path: race.culture_society.economy_technology.technological_magical_advancement | type: text -->

Examples:

- Primitive
- Medieval
- Industrial
- Magitech
- Futuristic
- Biopunk

### Religion & Spirituality
<!-- subsection: race.culture_society.religion_spirituality -->

#### Dominant Belief Systems
<!-- path: race.culture_society.religion_spirituality.dominant_belief_systems | type: text -->

(Link to relevant entries).

Questions:

- What deities or spiritual forces do they worship or acknowledge?

#### Religious Practices/Rituals
<!-- path: race.culture_society.religion_spirituality.religious_practices_rituals | type: text -->

Examples:

- Daily prayers
- Seasonal festivals
- Blood sacrifices
- Meditative trance states

#### Role of Clergy/Spiritual Leaders
<!-- path: race.culture_society.religion_spirituality.role_of_clergy_spiritual_leaders | type: text -->

Questions:

- How do religious figures influence society?

### Arts, Crafts & Recreation
<!-- subsection: race.culture_society.arts_crafts_recreation -->

#### Artistic Expressions
<!-- path: race.culture_society.arts_crafts_recreation.artistic_expressions | type: text -->

(Link to relevant entries).

Questions:

- What forms of art are prevalent ?

Examples:

- Epic poetry
- Complex music
- Elaborate carvings
- Body modification
- Illusionary spectacles

#### Craftsmanship
<!-- path: race.culture_society.arts_crafts_recreation.craftsmanship | type: text -->

Questions:

- Are they known for any particular crafts or trades?

#### Leisure & Entertainment
<!-- path: race.culture_society.arts_crafts_recreation.leisure_entertainment | type: text -->

Questions:

- What do they do for fun or relaxation?

#### Mature Theme Link
<!-- path: race.culture_society.arts_crafts_recreation.mature_theme_link_4 | type: text | flag: shadow -->

Questions:

- Decadent or Transgressive Arts/Recreation: Are there forms of entertainment that are considered decadent, elicit, or disturbing by outside standards?

Examples:

- Gladiatorial arenas with gruesome ends
- Performance art that

# People / Sentient Species (Quick Digest)
<!-- id: race-v2-1 | category: Species & Ecosystems | kind: template | sig: RAC | sig_status: source | version: 2.1 | supersedes: race | origin: source | domains: fiction, science -->

*Display name: The Anthropologist's Digest (Version 2.1): A Race Codex*

A compact version of the sapient species template for quick reference entries.

## Overview
<!-- section: race-v2-1.overview -->

#### Name
<!-- path: race-v2-1.overview.name | type: text -->

Name of the Race and any known subraces or ethnicities.

#### Origins & Progenitors
<!-- path: race-v2-1.overview.origins_progenitors | type: text -->

A brief summary of their origin story, be it evolutionary, divine, or artificial.

#### Summary
<!-- path: race-v2-1.overview.summary | type: text -->

ADDED) (A one-sentence pitch.

Examples:

- A stoic, subterranean race of master artisans who are deeply traditional and distrustful of outsiders

#### TTRPG Link
<!-- path: race-v2-1.overview.ttrpg_link | type: link -->

(ADDED) Link to the People / Sentient Species template.

Links to: `race`

## Physical Description
<!-- section: race-v2-1.physical_description -->

#### Anatomy & Appearance
<!-- path: race-v2-1.physical_description.anatomy_appearance | type: text -->

General physiology, height/weight range, coloration, distinguishing features.

#### Senses
<!-- path: race-v2-1.physical_description.senses | type: text -->

Any senses that are notably weak, strong, or unique compared to a baseline.

#### Aging & Lifespan
<!-- path: race-v2-1.physical_description.aging_lifespan | type: text -->

Maturity rates, average lifespan, and how they perceive their own life stages.

## Culture & Society
<!-- section: race-v2-1.culture_society -->

#### Cultural Summary & Link
<!-- path: race-v2-1.culture_society.cultural_summary_link | type: text -->

NEW) (A one-paragraph summary of the race's most common cultural identity. For a deep-dive, use the dedicated template. primary Culture Template for this race.

#### Social Structure
<!-- path: race-v2-1.culture_society.social_structure | type: text -->

Questions:

- How is their society typically organized?

Examples:

- Clans
- City-states
- Caste systems
- Nomadic families

#### Beliefs & Values
<!-- path: race-v2-1.culture_society.beliefs_values | type: text -->

Questions:

- What do they hold most sacred or important?

Examples:

- Honor
- Knowledge
- Family
- Profit). Link to the Faith / Belief System template if applicable

Links to: `faith`

#### Traditions & Customs
<!-- path: race-v2-1.culture_society.traditions_customs | type: text -->

Notable rituals, holidays, or social etiquette.

#### Language
<!-- path: race-v2-1.culture_society.language | type: link -->

Link to the Language template.

Links to: `language`

#### Arts & Technology
<!-- path: race-v2-1.culture_society.arts_technology | type: text -->

Questions:

- What are their signature artistic styles and level of technological advancement?

## Abilities & Traits
<!-- section: race-v2-1.abilities_traits -->

#### Inherent Abilities
<!-- path: race-v2-1.abilities_traits.inherent_abilities | type: text -->

Any innate magical, psionic, or special physical abilities common to the race.

#### Strengths
<!-- path: race-v2-1.abilities_traits.strengths | type: text -->

Questions:

- What are they naturally good at?

#### Weaknesses
<!-- path: race-v2-1.abilities_traits.weaknesses | type: text -->

Questions:

- What are their inherent vulnerabilities, be they physical, magical, or social?

## Relations with Other Races
<!-- section: race-v2-1.relations_with_other_races -->

#### Allies & Enemies
<!-- path: race-v2-1.relations_with_other_races.allies_enemies | type: list -->

List specific races they generally get along with or are in conflict with, and why.

#### General Disposition
<!-- path: race-v2-1.relations_with_other_races.general_disposition | type: text -->

Questions:

- How do they typically view and interact with outsiders?

## Lore & History
<!-- section: race-v2-1.lore_history -->

#### Brief History
<!-- path: race-v2-1.lore_history.brief_history | type: link -->

A summary of the race's most significant historical events. Link to Event Chronicle(s).

Links to: `event`

#### Notable Figures
<!-- path: race-v2-1.lore_history.notable_figures | type: list -->

List a few of the most famous or infamous individuals from this race's history. Link to NPC template(s).

Links to: `npc`

## Narrative Data
<!-- section: race-v2-1.narrative_data -->

#### Narrative Hooks
<!-- path: race-v2-1.narrative_data.narrative_hooks | type: list -->

List 2-3 adventure ideas that are centered on this race's culture, history, or abilities.

#### Thematic Resonance
<!-- path: race-v2-1.narrative_data.thematic_resonance | type: text -->

Questions:

- What theme does this race represent in your story?

Examples:

- A dying people clinging to a lost golden age
- A young, ambitious race whose technology is outstripping their wisdom

# Ecosystem
<!-- id: ecosystem | category: Species & Ecosystems | kind: template | sig: ECO | sig_status: source | origin: source | domains: fiction, science -->

*Display name: The Wild Weaver's Guide: An Ecosystem Template*

Describes an ecosystem or biome: environment, food web, key species, cycles, threats and human or societal impact.

## Ecosystem Identity & Overview
<!-- section: ecosystem.ecosystem_identity_overview -->

#### Ecosystem Name & Designations
<!-- path: ecosystem.ecosystem_identity_overview.ecosystem_name_designations | type: text -->

Formal name, common names used by inhabitants, scientific or local classifications.

Examples:

- A misty marsh
- Blue coral reefs
- A crystalline desert
- A desert region named for its dunes

#### Type of Ecosystem
<!-- path: ecosystem.ecosystem_identity_overview.type_of_ecosystem | type: text -->

Examples:

- Forest (temperate, tropical, fungal, ancient, petrified)
- Desert (sandy, rocky, ice, magical)
- Ocean (abyssal, coastal, open)
- Freshwater (riverine, lake, swamp, bog)
- Mountain (alpine, volcanic)
- Tundra
- Cavern/Underground
- Cloud Forest
- Aerial
- Subterranean
- Floating Island
- Artificial/Terraformed

#### Location (within Planet & Region)
<!-- path: ecosystem.ecosystem_identity_overview.location_within_planet_region | type: text -->

Provide its precise location. (Link to the relevant "the Planet template" and "the Region template" entries).

#### Approximate Size & Defined Boundaries
<!-- path: ecosystem.ecosystem_identity_overview.approximate_size_defined_boundaries | type: text -->

Examples:

- Covers an area of 500 square miles
- A narrow strip along the continent's eastern coast
- Extends from the surface to a depth of 3,000 feet

#### Dominant Atmosphere/Reputation & First Impression
<!-- path: ecosystem.ecosystem_identity_overview.dominant_atmosphere_reputation_first | type: text -->

Examples:

- Lush and vibrant
- Desolate and dangerous
- Eerily silent
- Teeming with hidden life
- Magically charged
- Perpetually stormy

## Physical Environment & Abiotic Factors
<!-- section: ecosystem.physical_environment_abiotic_factors -->

#### Climate & Weather Patterns
<!-- path: ecosystem.physical_environment_abiotic_factors.climate_weather_patterns | type: text -->

Prevailing local climate. Dominant weather phenomena. Temperature ranges (average, extremes).

Examples:

- Tropical wet
- Arid
- Arctic
- Monsoon
- Stable
- Unpredictable
- Acid rain
- Perpetual fog
- Frequent blizzards
- Solar flares
- Magical storms
- Dust devils
- Psychic winds

#### Terrain & Geological Features
<!-- path: ecosystem.physical_environment_abiotic_factors.terrain_geological_features | type: text -->

Specific terrain types. Unique geological formations. Soil/Substrate composition.

Examples:

- Rolling hills
- Jagged peaks
- Flat plains
- Deep ravines
- Winding rivers
- Intricate cave systems
- Volcanic vents
- Hydrothermal vents
- Crystal spires
- Bioluminescent caverns
- Floating rock islands
- Living mountain ranges
- Geysers of arcane energy
- Fertile loam
- Rocky
- Sandy
- Volcanic ash
- Chemically rich
- Magically inert
- Metallic
- Bioluminescent substrate

#### Hydrology
<!-- path: ecosystem.physical_environment_abiotic_factors.hydrology | type: text -->

Water sources. Water characteristics. Any unique water-related phenomena.

Examples:

- Rivers
- Lakes
- Oceans
- Underground aquifers
- Atmospheric moisture
- Fresh
- Salt
- Brackish
- Acidic
- Alkaline
- Magically charged
- Polluted
- Sentient water
- Time-altering springs
- Inverted waterfalls

#### Light & Energy Sources
<!-- path: ecosystem.physical_environment_abiotic_factors.light_energy_sources | type: text -->

Primary light source (star, internal bioluminescence, geothermal vents, magical energy, artificial lighting). Light intensity and spectrum. Any unique energy fluxes.

Examples:

- Bright
- Dim
- Full spectrum
- Only certain colors
- UV-rich
- Ambient magical energy
- Radiation
- Geothermal heat
- Cosmic energy

### Other Abiotic Factors
<!-- subsection: ecosystem.physical_environment_abiotic_factors.other_abiotic_factors -->

#### Atmospheric composition (if applicable)
<!-- path: ecosystem.physical_environment_abiotic_factors.other_abiotic_factors.atmospheric_composition_if_applicable | type: text -->

breathable, toxic, dense, thin. Gravity (if non-standard).

#### Soundscape
<!-- path: ecosystem.physical_environment_abiotic_factors.other_abiotic_factors.soundscape | type: text -->

dominant natural sounds (wind, water, animal calls), unusual ambient noises.

## Biotic Components & Life Forms
<!-- section: ecosystem.biotic_components_life_forms -->

#### Microorganisms & Fungi
<!-- path: ecosystem.biotic_components_life_forms.microorganisms_fungi | type: text -->

Mention any significant microbial life, fungi, or other unseen components that play crucial roles.

Examples:

- Decomposers
- Disease vectors
- Symbiotic partners
- Architects of subterranean networks

### Defining Flora
<!-- subsection: ecosystem.biotic_components_life_forms.defining_flora -->

#### Dominant Plant Life
<!-- path: ecosystem.biotic_components_life_forms.defining_flora.dominant_plant_life | type: text -->

Key plant species that characterize the ecosystem.

Examples:

- Towering trees
- Sprawling fungi
- Resilient desert cacti
- Glowing mosses
- Sentient carnivorous plants

#### Unique Adaptations
<!-- path: ecosystem.biotic_components_life_forms.defining_flora.unique_adaptations | type: text -->

Questions:

- How do these plants survive and thrive in this environment ?

Examples:

- Drought resistance
- Bioluminescence
- Symbiotic relationships
- Energy absorption from non-solar sources
- Defensive mechanisms like toxins or psychic deterrents

#### Role in the Ecosystem
<!-- path: ecosystem.biotic_components_life_forms.defining_flora.role_in_the_ecosystem | type: text -->

Questions:

- Are they primary producers, structural elements, food sources, or sources of unique resources?

### Defining Fauna
<!-- subsection: ecosystem.biotic_components_life_forms.defining_fauna -->

#### Key Animal Life
<!-- path: ecosystem.biotic_components_life_forms.defining_fauna.key_animal_life | type: text -->

Prominent animal species.

Examples:

- Apex predators
- Large herbivores
- Significant insects
- Subterranean dwellers
- Aerial hunters
- Sentient creatures

#### Unique Adaptations
<!-- path: ecosystem.biotic_components_life_forms.defining_fauna.unique_adaptations_2 | type: text -->

Questions:

- How do these animals survive ?

Examples:

- Thermal regulation
- Camouflage
- Venom
- Unique sensory organs
- Migratory patterns
- Social structures
- Magical abilities

#### Role in the Ecosystem
<!-- path: ecosystem.biotic_components_life_forms.defining_fauna.role_in_the_ecosystem_2 | type: text -->

Questions:

- Are they herbivores, carnivores, omnivores, detritivores, pollinators, or keystone species?

### Sentient Life & Their Relationship to the Ecosystem
<!-- subsection: ecosystem.biotic_components_life_forms.sentient_life_their_relationship_to_the -->

#### Native Sentient Species
<!-- path: ecosystem.biotic_components_life_forms.sentient_life_their_relationship_to_the.native_sentient_species | type: text -->

(Link to relevant Species entries).

Questions:

- Are there any intelligent species indigenous to this ecosystem?

#### Impact of Sentients
<!-- path: ecosystem.biotic_components_life_forms.sentient_life_their_relationship_to_the.impact_of_sentients | type: text -->

Questions:

- How do these species interact with and influence the ecosystem?
- Do they live in harmony, exploit it, or actively transform it?

## Food Webs & Ecological Interactions
<!-- section: ecosystem.food_webs_ecological_interactions -->

#### Primary Producers
<!-- path: ecosystem.food_webs_ecological_interactions.primary_producers | type: list -->

Who or what forms the base of the food web?

Examples:

- Photosynthetic plants
- Chemosynthetic bacteria
- Magically generated energy
- Ambient mana

#### Major Trophic Levels & Relationships
<!-- path: ecosystem.food_webs_ecological_interactions.major_trophic_levels_relationships | type: list -->

Outline the key predator-prey relationships, herbivore-plant interactions, and decomposer cycles.

Questions:

- Are there unusual energy transfers ?

Examples:

- Creatures feeding on ambient magic
- Psychic energy
- Emotions

### Symbiotic & Parasitic Relationships
<!-- subsection: ecosystem.food_webs_ecological_interactions.symbiotic_parasitic_relationships -->

Describe notable examples of mutualism (both benefit), commensalism (one benefits, other unaffected), or parasitism (one benefits, other harmed).

#### Mature Theme Link
<!-- path: ecosystem.food_webs_ecological_interactions.symbiotic_parasitic_relationships.mature_theme_link | type: text | flag: shadow -->

Questions:

- Are there parasitic relationships that are particularly insidious, exploitative, or that rely on the slow corruption or physical/psychological degradation of the host?

### Competition & Resource Scarcity
<!-- subsection: ecosystem.food_webs_ecological_interactions.competition_resource_scarcity -->

Questions:

- What are the primary limiting resources?
- How do species compete for them?

#### Mature Theme Link
<!-- path: ecosystem.food_webs_ecological_interactions.competition_resource_scarcity.mature_theme_link_2 | type: text | flag: shadow -->

Questions:

- Does resource scarcity lead to brutal competition, territorial violence, or desperate acts by inhabitants?

## Unique Ecosystem Phenomena & Properties
<!-- section: ecosystem.unique_ecosystem_phenomena_properties -->

#### Supernatural Properties & Ley Lines
<!-- path: ecosystem.unique_ecosystem_phenomena_properties.magical_properties_ley_lines | type: text -->

Questions:

- Does the ecosystem possess a strong ambient magical field?
- Are there nexuses of power, ley lines, or regions where magic behaves unusually (amplified, nullified, warped)?
- Is the ecosystem itself a source of magic?

#### Planar Connections or Anomalies
<!-- path: ecosystem.unique_ecosystem_phenomena_properties.planar_connections_or_anomalies | type: text -->

Questions:

- Are there stable or unstable portals to other planes of existence within the ecosystem?
- Are certain regions "thin" to the veil, allowing easier passage or influence from beyond?

#### Unique Environmental Effects
<!-- path: ecosystem.unique_ecosystem_phenomena_properties.unique_environmental_effects | type: text -->

Examples:

- Zones of anti-gravity
- Areas of perpetual darkness/light
- Regions where time flows differently
- Psychic dead zones
- Reality distortions
- Geographically specific curses or blessings
- Active hauntings
- Lingering magical blight
- Areas where thoughts manifest physically

#### Environmental Sentience or "World Soul"
<!-- path: ecosystem.unique_ecosystem_phenomena_properties.environmental_sentience_or_world_soul | type: text -->

Questions:

- Is there any belief, evidence, or myth suggesting the ecosystem itself is conscious, possesses a spirit, or can influence events?

## History, Lore & Current State
<!-- section: ecosystem.history_lore_current_state -->

#### Origin & Evolution
<!-- path: ecosystem.history_lore_current_state.origin_evolution | type: text -->

Questions:

- How did this ecosystem come into being?
- Was it naturally formed, magically shaped, terraformed, or the result of a catastrophic event?
- Has it undergone significant transformations over time?

#### Lore & Legends
<!-- path: ecosystem.history_lore_current_state.lore_legends | type: text -->

(Link to "Whispers of Antiquity: A Myth & Legend Codex").

Questions:

- What myths, legends, or folk tales are associated with this ecosystem?
- Do they reflect its dangers, its wonders, or its hidden truths?

### Major Historical Events & Their Impact
<!-- subsection: ecosystem.history_lore_current_state.major_historical_events_their_impact -->

#### Mature Theme Link
<!-- path: ecosystem.history_lore_current_state.major_historical_events_their_impact.mature_theme_link_3 | type: text | flag: shadow -->

Questions:

- Have past events left behind lingering environmental scars that are toxic, dangerous, or spiritually corrupting?

### Current Status & Threats
<!-- subsection: ecosystem.history_lore_current_state.current_status_threats -->

Questions:

- Is the ecosystem healthy, thriving, endangered, recovering, or in decline?
- What are the primary natural or sentient-induced threats ?

#### Mature Theme Link
<!-- path: ecosystem.history_lore_current_state.current_status_threats.mature_theme_link_4 | type: text | flag: shadow -->

Questions:

- Is the exploitation of this ecosystem tied to themes of greed, environmental devastation, colonial abuse, or the desperation of a populace forced to destroy its own home for survival?

## Resources, Exploitation & Narrative Potential
<!-- section: ecosystem.resources_exploitation_narrative -->

#### Key Natural & Supernatural Resources
<!-- path: ecosystem.resources_exploitation_narrative.key_natural_magical_resources | type: list -->

Examples:

- Rare minerals
- Exotic plants with medicinal/magical properties
- Unique creature parts
- Potent energy sources
- Psychoactive substances
- Ancient artifacts

### B.Exploitation & Conservation Efforts
<!-- subsection: ecosystem.resources_exploitation_narrative.b_exploitation_conservation_efforts -->

#### B.Exploitation & Conservation Efforts
<!-- path: ecosystem.resources_exploitation_narrative.b_exploitation_conservation_efforts.b_exploitation_conservation_efforts | type: text -->

Questions:

- How are the ecosystem's resources currently being utilized (sustainably, unsustainably, illegally)?
- Are there any conservation efforts, protected areas, or groups actively working to preserve the ecosystem?

#### Mature Theme Link
<!-- path: ecosystem.resources_exploitation_narrative.b_exploitation_conservation_efforts.mature_theme_link_5 | type: text | flag: shadow -->

Questions:

- Are conservation efforts clashing with the needs of local populations, powerful corporations, or political agendas, leading to ethical dilemmas or conflicts?

### Narrative Hooks & Story Potential
<!-- subsection: ecosystem.resources_exploitation_narrative.narrative_hooks_story_potential -->

What intriguing mysteries, conflicts, or opportunities does this ecosystem present for a story?

#### Mature Theme Link
<!-- path: ecosystem.resources_exploitation_narrative.narrative_hooks_story_potential.mature_theme_link_6 | type: text | flag: shadow -->

Questions:

- Does the ecosystem offer a backdrop for exploring themes of survival against overwhelming odds, the moral cost of power, redemption in the face of ecological ruin, or the psychological toll of living in a harsh and unforgiving environment?

# Civilization Overview
<!-- id: civilization-overview | category: Civilization & Society | kind: template | sig: CVO | sig_status: proposed | origin: source | domains: fiction, real-world, history, research -->

*Display name: Civilization Overview Template*

Summarizes a civilization's culture, factions and governance at a high level, linking to detailed entries.

## Culture Overview
<!-- section: civilization-overview.culture_overview -->

This section offers a summary of the societal norms, values, and artistic expressions that define your civilization.

### Basic Information
<!-- subsection: civilization-overview.culture_overview.basic_information -->

#### Culture Name/Concept
<!-- path: civilization-overview.culture_overview.basic_information.culture_name_concept | type: text -->

Examples:

- The rigid traditions of northern clans
- A realm's secret arts

#### Primary Species/Race
<!-- path: civilization-overview.culture_overview.basic_information.primary_species_race | type: text -->

#### Era/Current Relevance
<!-- path: civilization-overview.culture_overview.basic_information.era_current_relevance | type: text -->

Ancient, ongoing, emerging, historical.

#### Dominant Impression
<!-- path: civilization-overview.culture_overview.basic_information.dominant_impression | type: text -->

Examples:

- Traditionalist
- Innovative
- Warlike
- Artistic
- Pragmatic

### Key Characteristics
<!-- subsection: civilization-overview.culture_overview.key_characteristics -->

#### Defining Values
<!-- path: civilization-overview.culture_overview.key_characteristics.defining_values | type: text -->

Questions:

- What core principles or beliefs shape this culture?

#### Social Structure
<!-- path: civilization-overview.culture_overview.key_characteristics.social_structure | type: text -->

Examples:

- Egalitarian
- Hierarchical
- Meritocratic
- Caste-based

#### Common Customs/Traditions
<!-- path: civilization-overview.culture_overview.key_characteristics.common_customs_traditions | type: text -->

Examples:

- Rites of passage
- Daily rituals
- Festivals

#### Artistic Expression
<!-- path: civilization-overview.culture_overview.key_characteristics.artistic_expression | type: text -->

For more detailed information, refer to the Culture template.

Examples:

- Ornate architecture
- Epic poetry
- Practical crafts

## Factions Overview
<!-- section: civilization-overview.factions_overview -->

This section summarizes the major groups or organizations within your civilization and their influence.

### Basic Information
<!-- subsection: civilization-overview.factions_overview.basic_information -->

#### Faction Name
<!-- path: civilization-overview.factions_overview.basic_information.faction_name | type: text -->

Examples:

- A secret criminal faction
- A scholars' guild
- An elite guard unit

#### Type
<!-- path: civilization-overview.factions_overview.basic_information.type | type: text -->

Examples:

- Political
- Religious
- Military
- Mercantile
- Criminal
- Revolutionary

#### Leader/Key Figures
<!-- path: civilization-overview.factions_overview.basic_information.leader_key_figures | type: text -->

Person.

#### Primary Goals
<!-- path: civilization-overview.factions_overview.basic_information.primary_goals | type: list -->

Questions:

- What does this faction seek to achieve?

#### Dominant Impression
<!-- path: civilization-overview.factions_overview.basic_information.dominant_impression_2 | type: text -->

Examples:

- Ambitious
- Secretive
- Benevolent
- Ruthless
- Opportunistic

### Key Characteristics
<!-- subsection: civilization-overview.factions_overview.key_characteristics -->

#### Ideology/Beliefs
<!-- path: civilization-overview.factions_overview.key_characteristics.ideology_beliefs | type: text -->

Questions:

- What principles guide this faction?

#### Membership/Demographics
<!-- path: civilization-overview.factions_overview.key_characteristics.membership_demographics | type: text -->

Questions:

- Who belongs to this faction, and how large is it?

#### Influence/Power Level
<!-- path: civilization-overview.factions_overview.key_characteristics.influence_power_level | type: text -->

Questions:

- How much sway does this faction hold within the civilization?

#### Relationship with other Factions
<!-- path: civilization-overview.factions_overview.key_characteristics.relationship_with_other_factions | type: text -->

For more detailed information, refer to the Factions template.

Examples:

- Allied
- Rivalrous
- At war
- Neutral

## Governance Overview
<!-- section: civilization-overview.governance_overview -->

This section focuses on the political structure and legal systems that rule your civilization.

### Basic Information
<!-- subsection: civilization-overview.governance_overview.basic_information -->

#### Governance Type
<!-- path: civilization-overview.governance_overview.basic_information.governance_type | type: text -->

Examples:

- Monarchy
- Republic
- Theocracy
- Dictatorship
- Council
- Anarchy

#### Ruling Body/Individual
<!-- path: civilization-overview.governance_overview.basic_information.ruling_body_individual | type: text -->

Examples:

- Imperial Throne
- Grand Council
- Benevolent Dictator

#### Capital City/Center of Power
<!-- path: civilization-overview.governance_overview.basic_information.capital_city_center_of_power | type: text -->

Place.

#### Era of Establishment
<!-- path: civilization-overview.governance_overview.basic_information.era_of_establishment | type: text -->

Questions:

- When was this form of governance established?

#### Dominant Impression
<!-- path: civilization-overview.governance_overview.basic_information.dominant_impression_3 | type: text -->

Examples:

- Stable
- Corrupt
- Just
- Oppressive
- Decentralized

### Key Characteristics
<!-- subsection: civilization-overview.governance_overview.key_characteristics -->

#### Key Laws/Principles
<!-- path: civilization-overview.governance_overview.key_characteristics.key_laws_principles | type: list -->

Questions:

- What are the fundamental tenets of its legal system?

#### Enforcement Mechanisms
<!-- path: civilization-overview.governance_overview.key_characteristics.enforcement_mechanisms | type: text -->

Examples:

- Standing army
- Religious police
- Vigilante groups

#### Citizen Rights/Responsibilities
<!-- path: civilization-overview.governance_overview.key_characteristics.citizen_rights_responsibilities | type: text -->

Questions:

- What freedoms or obligations do citizens have?

#### Relationship with Population
<!-- path: civilization-overview.governance_overview.key_characteristics.relationship_with_population | type: text -->

For more detailed information, refer to the Governance template.

Examples:

- Supported
- Feared
- Tolerated
- Rebelled against

## Interconnections & Narrative Hooks
<!-- section: civilization-overview.interconnections_narrative_hooks -->

This section highlights the relationships between these different civilizational components and their potential for narrative development.

#### Influence Across Categories
<!-- path: civilization-overview.interconnections_narrative_hooks.influence_across_categories | type: text -->

Questions:

- How does the prevailing Culture influence the rise and fall of Factions?
- How does the chosen form of Governance shape the Culture and allow certain Factions to thrive or be suppressed?
- Do specific Factions work to subtly (or overtly) alter the Culture or subvert the Governance?

#### Thematic Cohesion
<!-- path: civilization-overview.interconnections_narrative_hooks.thematic_cohesion | type: text -->

Questions:

- What overarching themes (including Mature themes) are woven through the various civilizational categories?
- How do the different elements reinforce or challenge these themes?

#### Story Potential
<!-- path: civilization-overview.interconnections_narrative_hooks.adventure_story_potential | type: text -->

Questions:

- What kinds of narratives can be explored by delving into the interconnectedness of these civilizational elements ?
- How can the unique characteristics of each category inform character motivations, plot twists, or world-shaking revelations?

Examples:

- A cultural clash leading to war
- A faction's coup against the government
- A legal battle that challenges societal norms

## Additional Notes
<!-- section: civilization-overview.additional_notes -->

#### Additional Notes
<!-- path: civilization-overview.additional_notes.additional_notes | type: text -->

Questions:

- This template is designed to be a starting point. Feel free to add or remove sections as needed for your specific world-building project.
- Remember to use the dedicated templates for deeper dives into each category.

# Governance
<!-- id: governance | category: Civilization & Society | kind: template | sig: GOV | sig_status: catalog | origin: source | domains: fiction, real-world, history, organization -->

*Display name: The Mandate of Power: A Governance Codex*

Describes a system of government or authority: structure, legitimacy, law, power, administration and internal tensions.

## Governance System Identification
<!-- section: governance.governance_system_identification -->

#### Governance System Name & Designations
<!-- path: governance.governance_system_identification.governance_system_name_designations | type: text -->

Formal name, common names used by citizens, historical titles, alternative names used by detractors or allies.

#### Type of Governance
<!-- path: governance.governance_system_identification.type_of_governance | type: text -->

Examples:

- Monarchy (absolute, constitutional)
- Republic (democratic, aristocratic)
- Theocracy
- Oligarchy
- Confederacy
- Technocracy
- Anarchy
- Collective
- Tyranny
- Empire
- Tribal Council
- Magical Hegemony
- Corporate State

#### Associated Civilization(s) & Era
<!-- path: governance.governance_system_identification.associated_civilizations_era | type: text -->

Link to relevant Civilization entries.

Questions:

- When did this system originate, flourish, or decline?

#### Ideology & Core Principles
<!-- path: governance.governance_system_identification.ideology_core_principles | type: text -->

What are the foundational beliefs or philosophical underpinnings of this government?

Examples:

- Justice
- Order
- Freedom
- Piety
- Efficiency
- Prosperity
- Expansion
- Survival
- Purity

#### Scope & Reach
<!-- path: governance.governance_system_identification.scope_reach | type: text -->

Questions:

- Does this governance system apply globally, regionally, to a specific city-state, or across multiple worlds/planes?

## Structure & Hierarchy
<!-- section: governance.structure_hierarchy -->

### Head of State/Leadership
<!-- subsection: governance.structure_hierarchy.head_of_state_leadership -->

Title(s). How is the leader(s) chosen?. Term length (if applicable).

#### Powers & Limitations
<!-- path: governance.structure_hierarchy.head_of_state_leadership.powers_limitations | type: text -->

Questions:

- What are their primary responsibilities and authorities?
- What checks and balances exist on their power?

### Legislative Bodies
<!-- subsection: governance.structure_hierarchy.legislative_bodies -->

Name(s).

#### Composition
<!-- path: governance.structure_hierarchy.legislative_bodies.composition | type: text -->

How are they chosen?

Questions:

- How many members?

Examples:

- Elected
- Appointed
- Inherited seats
- Representatives from specific groups/regions

#### Powers & Responsibilities
<!-- path: governance.structure_hierarchy.legislative_bodies.powers_responsibilities | type: text -->

Examples:

- Create laws
- Approve budgets
- Declare war
- Ratify treaties

### Executive Branches/Ministries
<!-- subsection: governance.structure_hierarchy.executive_branches_ministries -->

Name(s).

#### Purpose
<!-- path: governance.structure_hierarchy.executive_branches_ministries.purpose | type: text -->

Questions:

- What specific functions do they oversee?

#### Key Figures/Roles
<!-- path: governance.structure_hierarchy.executive_branches_ministries.key_figures_roles | type: list -->

Questions:

- Who leads these branches?

### Judicial System
<!-- subsection: governance.structure_hierarchy.judicial_system -->

#### Name(s) of Courts/Legal Bodies
<!-- path: governance.structure_hierarchy.judicial_system.names_of_courts_legal_bodies | type: text -->

Examples:

- High Court
- Ecclesiastical Tribunal
- A magistrates' guild
- Arbitration Chambers

#### Structure
<!-- path: governance.structure_hierarchy.judicial_system.structure | type: text -->

Examples:

- Hierarchical
- Localized
- Specialized

#### Enforcement
<!-- path: governance.structure_hierarchy.judicial_system.enforcement | type: text -->

Who enforces the laws?

Examples:

- City Guard
- Paladins
- Secret Police
- Magical Enforcers
- Automated Drones

### Administrative Divisions
<!-- subsection: governance.structure_hierarchy.administrative_divisions -->

How is the territory divided for administrative purposes?

#### Local Governance
<!-- path: governance.structure_hierarchy.administrative_divisions.local_governance | type: text -->

Questions:

- How do these divisions operate, and how much autonomy do they have?

## Laws, Rights & Social Control
<!-- section: governance.laws_rights_social_control -->

#### Sources of Law
<!-- path: governance.laws_rights_social_control.sources_of_law | type: text -->

Examples:

- Sacred texts
- Codified statutes
- Ancient traditions
- Executive decrees
- Technological mandates
- Magical principles

#### Citizen Rights & Responsibilities
<!-- path: governance.laws_rights_social_control.citizen_rights_responsibilities | type: text -->

What rights do citizens possess (if any)? What are their expected responsibilities?

Questions:

- Are these rights universal, or limited to specific groups/classes?

Examples:

- Right to free speech
- Right to bear arms
- Right to trial
- Right to magical practice
- Military service
- Tax payment
- Religious observance
- Labor contribution

#### Methods of Social Control & Enforcement
<!-- path: governance.laws_rights_social_control.methods_of_social_control_enforcement | type: text -->

Questions:

- How is dissent handled?

Examples:

- Propaganda
- Surveillance (magical, technological)
- Secret police
- Public executions
- Re-education camps
- Economic incentives/penalties
- Religious dogma
- Strict cultural norms
- Magical coercion

#### Justice System & Punishment
<!-- path: governance.laws_rights_social_control.justice_system_punishment | type: text -->

What forms of punishment are common?

Questions:

- Is the justice system fair, corrupt, brutal, or biased?

Examples:

- Imprisonment
- Execution
- Banishment
- Magical binding
- Public shaming
- Forced labor
- Re-education
- Transformation

### Key Laws & Taboos
<!-- subsection: governance.laws_rights_social_control.key_laws_taboos -->

Questions:

- What are the most fundamental laws?
- What actions are severely punished or considered utterly forbidden?

#### Mature Theme Link
<!-- path: governance.laws_rights_social_control.key_laws_taboos.mature_theme_link | type: text | flag: shadow -->

Questions:

- Are there specific laws or taboos around sexuality, gender identity, reproduction, violence, consumption of substances, or freedom of expression?
- How are these enforced?

## Economy, Resources & Infrastructure
<!-- section: governance.economy_resources_infrastructure -->

#### Economic Model
<!-- path: governance.economy_resources_infrastructure.economic_model | type: text -->

Questions:

- How does the government manage the economy?

Examples:

- Feudal
- Mercantile
- Socialist
- Capitalist
- Communal
- Resource-driven
- Magic-driven

#### Primary Industries & Resource Control
<!-- path: governance.economy_resources_infrastructure.primary_industries_resource_control | type: text -->

Questions:

- What are the major economic activities?
- Who controls vital resources ?

Examples:

- Water
- Rare minerals
- Magical reagents
- Food

#### Taxation & Wealth Distribution
<!-- path: governance.economy_resources_infrastructure.taxation_wealth_distribution | type: text -->

Questions:

- How does the government fund itself?
- What is the level of wealth disparity, and how does the government address (or exacerbate) it?

#### Public Services & Infrastructure
<!-- path: governance.economy_resources_infrastructure.public_services_infrastructure | type: text -->

What services does the government provide?

Questions:

- Who benefits most from these services?

Examples:

- Roads
- Education
- Healthcare
- Defense
- Magical defenses
- Sanitation
- Public works

## Military & Defense
<!-- section: governance.military_defense -->

#### Type of Military
<!-- path: governance.military_defense.type_of_military | type: text -->

Examples:

- Standing army
- Conscripted militia
- Magical legions
- Technological drones
- Citizen guard
- Mercenary forces
- Divine champions

#### Branches & Structure
<!-- path: governance.military_defense.branches_structure | type: text -->

Examples:

- Ground forces
- Navy
- Air force
- Space fleet
- Magical corps
- Intelligence agencies

#### Notable Military Strengths/Weaknesses
<!-- path: governance.military_defense.notable_military_strengths_weaknesses | type: list -->

Examples:

- Superior technology
- Overwhelming numbers
- Fierce warriors
- Reliance on magic
- Limited resources
- Internal divisions

#### Foreign Policy & Relations
<!-- path: governance.military_defense.foreign_policy_relations | type: text -->

How does this government interact with other civilizations/factions?

Examples:

- Aggressive
- Isolationist
- Diplomatic
- Expansionist
- Wary

## Power Dynamics & Internal Conflicts
<!-- section: governance.power_dynamics_internal_conflicts -->

#### Major Political Factions/Interest Groups
<!-- path: governance.power_dynamics_internal_conflicts.major_political_factions_interest_groups | type: list -->

Questions:

- How do these groups vie for power?

Examples:

- Noble houses
- Merchant guilds
- Religious orders
- Military leaders
- Magical academies
- Revolutionary cells
- Criminal syndicates
- Ethnic groups

#### Mechanisms for Change or Revolution
<!-- path: governance.power_dynamics_internal_conflicts.mechanisms_for_change_or_revolution | type: text -->

How can the government be changed?

Questions:

- What are the historical precedents for such changes?

Examples:

- Elections
- Coups
- Popular rebellion
- Divine intervention
- Technological singularity

### Sources of Internal Tension/Dissent
<!-- subsection: governance.power_dynamics_internal_conflicts.sources_of_internal_tension_dissent -->

#### Mature Theme Link
<!-- path: governance.power_dynamics_internal_conflicts.sources_of_internal_tension_dissent.mature_theme_link_2 | type: text | flag: shadow -->

Questions:

- Are there systemic abuses of power, widespread corruption, or normalized forms of oppression that fuel internal strife?

Examples:

- Forced prostitution
- Child labor
- Gladiator arenas
- Other forms of exploitation

## Magic, Technology & Esoteric Influence
<!-- section: governance.magic_technology_esoteric_influence -->

#### Role of Supernatural/Technology in Governance
<!-- path: governance.magic_technology_esoteric_influence.role_of_magic_technology_in_governance | type: text -->

Questions:

- Is magic or advanced technology used to maintain power, enforce laws, conduct surveillance, or manage public services?
- Is access to magic/technology controlled by the government?

#### Influence of Deities/Spirits/Supernatural Entities
<!-- path: governance.magic_technology_esoteric_influence.influence_of_deities_spirits | type: text -->

Questions:

- Do gods, spirits, demons, or other powerful entities directly influence or legitimize the government?
- Are there religious or magical councils with political power?

#### Ancient Pacts or Prophecies
<!-- path: governance.magic_technology_esoteric_influence.ancient_pacts_or_prophecies | type: text -->

Questions:

- Is the government bound by ancient pacts or prophecies?
- How do these influence its actions?

## Thematic Atmosphere & Narrative Potential
<!-- section: governance.thematic_atmosphere_narrative_potential -->

#### Overall Tone & Impression
<!-- path: governance.thematic_atmosphere_narrative_potential.overall_tone_impression | type: text -->

Examples:

- A benevolent and just regime
- A corrupt and decadent empire
- A ruthless but efficient technocracy
- A fanatical and oppressive theocracy
- A struggling democracy
- A fractured land of competing warlords

#### Hooks for Political Intrigue, Rebellion, or Reform
<!-- path: governance.thematic_atmosphere_narrative_potential.hooks_for_political_intrigue_rebellion | type: text -->

Questions:

- What are the vulnerabilities or points of friction that can drive narratives of power struggles, resistance movements, or attempts at societal transformation?

### Primary Inherent Conflicts or Moral Dilemmas
<!-- subsection: governance.thematic_atmosphere_narrative_potential.primary_inherent_conflicts_or_moral -->

Questions:

- What central tensions or moral compromises define this governance system?

#### Mature Theme Link
<!-- path: governance.thematic_atmosphere_narrative_potential.primary_inherent_conflicts_or_moral.mature_theme_link_3 | type: text | flag: shadow -->

What difficult choices do leaders or citizens face due to the nature of this government?

Examples:

- Sacrificing individual freedoms for collective security
- Maintaining order through brutal suppression
- Complicity in systemic injustices
- The normalization of moral degradation for power/pleasure

# Faction / Group
<!-- id: faction | category: Civilization & Society | kind: template | sig: FAC | sig_status: source | origin: source | domains: fiction, real-world, organization -->

*Display name: The Fabric of Power: A Faction Template*

Describes an organized group (faction, movement, organization or alliance): goals, structure, resources, relationships and conflicts.

## Faction Identification & Overview
<!-- section: faction.faction_identification_overview -->

#### Faction Name & Designations
<!-- path: faction.faction_identification_overview.faction_name_designations | type: text -->

Formal name, common names used by allies/enemies, derogatory epithets, historical names, internal code names (if any).

Examples:

- A secret criminal faction
- A faction known by a one-word title
- A night-watch unit
- An assassins' order

#### Type of Faction
<!-- path: faction.faction_identification_overview.type_of_faction | type: text -->

Examples:

- Political Party
- Religious Cult
- Military Organization
- Secret Society
- Guild
- Criminal Syndicate
- Rebel Movement
- Royal Family
- Corporate Entity
- Philosophical School
- Monster Tribe
- Ancient Order
- Revolutionary Cell

#### Founding Story or Origin
<!-- path: faction.faction_identification_overview.founding_story_or_origin | type: text -->

Questions:

- When, where, and by whom was the faction founded?
- What core event, principle, or need led to its formation?

#### Current Status & Condition
<!-- path: faction.faction_identification_overview.current_status_condition | type: text -->

Examples:

- Thriving
- Expanding
- On the verge of collapse
- In hiding
- Actively at war
- Peacefully coexisting
- Internally fractured
- Reformed
- Lost influence

#### Dominant Atmosphere/Reputation & First Impression
<!-- path: faction.faction_identification_overview.dominant_atmosphere_reputation_first | type: text -->

Examples:

- Feared and ruthless
- Respected and honorable
- Corrupt and decadent
- Mysterious and elusive
- Noble but struggling
- Fanatical and dangerous
- Oppressive
- Liberating

## Ideology, Goals & Motivation
<!-- section: faction.ideology_goals_motivation -->

#### Core Ideology/Belief System
<!-- path: faction.ideology_goals_motivation.core_ideology_belief_system | type: text -->

Questions:

- What fundamental principles, philosophies, or religious tenets define the faction's worldview?

Examples:

- Absolute adherence to ancient prophecy
- Technological advancement at any cost
- Racial purity
- Total freedom for all sentient beings

#### Primary Goals & Objectives
<!-- path: faction.ideology_goals_motivation.primary_goals_objectives | type: list -->

What does the faction ultimately want to achieve?

Examples:

- World domination
- Spiritual enlightenment
- Technological singularity
- Overthrowing an oppressive regime
- Preserving ancient knowledge
- Resource control

#### Motivations (Overt & Covert)
<!-- path: faction.ideology_goals_motivation.motivations_overt_covert | type: text -->

Questions:

- What drives the faction's actions?
- Are there hidden agendas, desperate needs, or darker impulses beneath their stated goals?

#### Moral & Ethical Stance
<!-- path: faction.ideology_goals_motivation.moral_ethical_stance | type: text -->

Where does the faction stand on the moral spectrum?

Questions:

- How far are they willing to go to achieve their goals?
- What lines will they not cross, or have they already crossed?

Examples:

- Lawful good
- Chaotic evil
- Morally ambiguous
- Pragmatic

## Structure, Membership & Resources
<!-- section: faction.structure_membership_resources -->

#### Organizational Structure
<!-- path: faction.structure_membership_resources.organizational_structure | type: text -->

Questions:

- How is power distributed?
- Who makes decisions?

Examples:

- Hierarchical
- Decentralized
- Meritocracy
- Cult of personality
- Democratic council
- Familial
- Cell-based

#### Leadership
<!-- path: faction.structure_membership_resources.leadership | type: text -->

Key figures, their titles, and their individual motivations and personalities. (Link to relevant Character Profiles).

#### Resources & Assets
<!-- path: faction.structure_membership_resources.resources_assets | type: text -->

What does the faction possess?

Examples:

- Wealth
- Political influence
- Military might
- Magical artifacts
- Technological superiority
- Unique knowledge
- Network of spies
- Control over key locations

#### Headquarters/Primary Bases
<!-- path: faction.structure_membership_resources.headquarters_primary_bases | type: text -->

(Link to relevant Locations entries).

Questions:

- Where is the faction primarily located?
- Are they hidden, prominent, mobile?

### Membership
<!-- subsection: faction.structure_membership_resources.membership -->

#### Demographics
<!-- path: faction.structure_membership_resources.membership.demographics | type: text -->

Typical races/species, social classes, or backgrounds of members.

#### Recruitment
<!-- path: faction.structure_membership_resources.membership.recruitment | type: text -->

How does the faction gain new members?

Examples:

- Invitation
- Forced conscription
- Birthright
- Ideological conversion
- Clandestine initiation

#### Size
<!-- path: faction.structure_membership_resources.membership.size | type: text -->

Approximate number of members.

Examples:

- A few dozen
- Hundreds of thousands
- Unknown, but pervasive

## Internal Dynamics & Culture
<!-- section: faction.internal_dynamics_culture -->

#### Internal Culture & Daily Life
<!-- path: faction.internal_dynamics_culture.internal_culture_daily_life | type: text -->

Questions:

- What are the common practices, customs, and norms within the faction?
- How do members interact with each other?

Examples:

- Strict discipline and austere living
- Decadent feasts and rivalrous plots
- Constant training and martial exercises
- Scholarly pursuits and quiet contemplation

#### Communication & Information Flow
<!-- path: faction.internal_dynamics_culture.communication_information_flow | type: text -->

Questions:

- How do members communicate internally?
- Are secrets heavily guarded or openly shared?

#### Internal Conflicts & Factions
<!-- path: faction.internal_dynamics_culture.internal_conflicts_factions | type: text -->

Questions:

- Are there rivalries, power struggles, or dissenting sub-factions within the main group?
- What are their grievances or competing visions?

#### Training & Specializations
<!-- path: faction.internal_dynamics_culture.training_specializations | type: text -->

Questions:

- What skills, disciplines, or magical arts are commonly taught or practiced by members?
- Are there specialized roles or divisions?

#### Loyalty & Discipline
<!-- path: faction.internal_dynamics_culture.loyalty_discipline | type: text -->

What are the punishments for dissent or betrayal?

Questions:

- How is loyalty maintained?

Examples:

- Excommunication
- Torture
- Death
- Mind-wiping

## External Relations & Influence
<!-- section: faction.external_relations_influence -->

#### Relationship with Other Factions/Governments
<!-- path: faction.external_relations_influence.relationship_with_other_factions | type: text -->

Examples:

- Allies
- Rivals
- Open enemies
- Secret partners
- Tolerated nuisance
- Unrecognized threat
- Overtly hostile to the Imperial Guard, covertly allied with a criminal syndicate

#### Methods of Influence
<!-- path: faction.external_relations_influence.methods_of_influence | type: text -->

How does the faction achieve its goals and exert its will on the world?

Examples:

- Open warfare
- Political maneuvering
- Economic leverage
- Espionage
- Propaganda
- Magical manipulation
- Terrorism
- Humanitarian aid

#### Public Perception
<!-- path: faction.external_relations_influence.public_perception | type: text -->

Questions:

- How is the faction generally viewed by the common people, authorities, and other major powers?
- Does this differ from their true nature?

#### Key Operations or Interventions
<!-- path: faction.external_relations_influence.key_operations_or_interventions | type: list -->

Mention any significant events where the faction has played a crucial role or made a public statement. (Link to relevant Events entries).

## Mature Theme Integration & Exploration
<!-- section: faction.mature_theme_integration_exploration | flag: shadow -->

#### What secrets of a mature nature might be uncovered within this Faction?
<!-- path: faction.mature_theme_integration_exploration.what_secrets_of_a_mature_nature_might | type: text | flag: shadow -->

Questions:

- What secrets of a mature nature might be uncovered within this Faction?

Examples:

- Evidence of hidden atrocities
- Forbidden experiments
- Illicit alliances
- The true nature of their leaders
- The exploitation of resources/people
- A hidden cult of perverse desires
- Evidence of systematic abuse or torture

#### How might this Faction trigger character emotions or traumas related to Mature themes?
<!-- path: faction.mature_theme_integration_exploration.how_might_this_faction_trigger | type: text | flag: shadow -->

Questions:

- How might this Faction trigger character emotions or traumas related to Mature themes?

Examples:

- Characters encountering the faction's victims
- Being forced to participate in their activities
- Witnessing their brutality
- Being tempted by their illicit power/pleasures

### How does this Faction connect to or facilitate Mature themes?
<!-- subsection: faction.mature_theme_integration_exploration.how_does_this_faction_connect_to_or | flag: shadow -->

#### Power & Corruption
<!-- path: faction.mature_theme_integration_exploration.how_does_this_faction_connect_to_or.power_corruption | type: text -->

Questions:

- Is the faction's pursuit or exercise of power inherently corrupting?
- Are members pushed to moral compromises or atrocities for the "greater good" or personal gain?

#### Oppression & Exploitation
<!-- path: faction.mature_theme_integration_exploration.how_does_this_faction_connect_to_or.oppression_exploitation | type: text -->

Questions:

- Does the faction engage in slavery, forced labor, discriminatory practices, or systematic oppression of certain groups?
- Is its prosperity built on the suffering of others?

#### Moral Ambiguity & Sacrifice
<!-- path: faction.mature_theme_integration_exploration.how_does_this_faction_connect_to_or.moral_ambiguity_sacrifice | type: text -->

Questions:

- Are members forced to make agonizing moral choices?
- Does the faction demand extreme personal sacrifices from its adherents?

#### Sexual Dynamics & Control
<!-- path: faction.mature_theme_integration_exploration.how_does_this_faction_connect_to_or.sexual_dynamics_control | type: text -->

Questions:

- Does the faction's ideology or practices involve elements of sexual control, manipulation, exploitation, or the normalization of unusual/extreme sexual mores ?

Examples:

- Mandatory procreation
- Ritualized sexual acts
- Use of sex as a weapon/reward
- Suppression of certain sexual identities

#### Violence & Brutality
<!-- path: faction.mature_theme_integration_exploration.how_does_this_faction_connect_to_or.violence_brutality | type: text -->

Questions:

- How does the faction approach violence?
- Is it a last resort, a tool, or a ritualized practice?
- Are there specific methods of brutality associated with them?

Examples:

- Torture
- Public executions
- Psychological warfare

#### Fanaticism & Extremism
<!-- path: faction.mature_theme_integration_exploration.how_does_this_faction_connect_to_or.fanaticism_extremism | type: text -->

Questions:

- Is the faction driven by fanatical devotion to an ideology, leader, or deity?
- What are the consequences of such extremism ?

Examples:

- Purges
- Genocides
- Self-destruction

#### Propaganda & Deception
<!-- path: faction.mature_theme_integration_exploration.how_does_this_faction_connect_to_or.propaganda_deception | type: text -->

Questions:

- How does the faction manipulate information or public perception?
- Are members subjected to mind-altering indoctrination?

#### Addiction & Desperation
<!-- path: faction.mature_theme_integration_exploration.how_does_this_faction_connect_to_or.addiction_desperation | type: text -->

Questions:

- Are members driven by desperation for resources, power, or survival, leading to illicit activities or self-destructive behaviors?

## Narrative Hooks & Potential
<!-- section: faction.narrative_hooks_potential -->

#### Primary Inherent Conflicts or Mysteries
<!-- path: faction.narrative_hooks_potential.primary_inherent_conflicts_or_mysteries | type: list -->

Questions:

- What central tensions, unanswered questions, or slumbering threats define this faction?

#### Narrative Hooks
<!-- path: faction.narrative_hooks_potential.hooks_for_exploration_adventure_or | type: text -->

Questions:

- What draws adventurers, spies, or desperate individuals into conflict or alliance with this faction?
- What kinds of quests or mysteries are common when dealing with them?

#### How Can the Faction's Unique Characteristics Fuel Stories Involving Mature Themes?
<!-- path: faction.narrative_hooks_potential.how_can_the_factions_unique | type: text | flag: shadow -->

Questions:

- How Can the Faction's Unique Characteristics Fuel Stories Involving Mature Themes?

Examples:

- A spy thriller uncovering their hidden depravities
- A character arc about escaping their oppressive influence
- A war story showing the brutal consequences of their ideology
- A psychological drama about indoctrination and moral decay

## Supporting Details & Visuals
<!-- section: faction.supporting_details_visuals -->

#### Related Codex Entries
<!-- path: faction.supporting_details_visuals.related_codex_entries | type: text -->

Link to relevant Races, Civilizations, Deities, Characters, Artifacts, Events, Locations, Languages, etc., to show interconnectedness.

#### Visual Aids
<!-- path: faction.supporting_details_visuals.visual_aids | type: text -->

# Guild / Corporation
<!-- id: guild-corporation | category: Civilization & Society | kind: template | sig: GLD | sig_status: catalog | origin: source | domains: fiction, real-world, organization -->

*Display name: The Iron Handshake: A Guild & Corporation Codex*

Describes an economically driven organization such as a guild, company or corporation: structure, operations, membership and influence.

## Charter & Identity
<!-- section: guild-corporation.charter_identity -->

#### Organization Name & Designations
<!-- path: guild-corporation.charter_identity.organization_name_designations | type: text -->

What is its formal name, common nickname, and any derogatory terms used by its rivals?

Examples:

- A textile merchant cartel
- A spy ring

#### Type of Organization
<!-- path: guild-corporation.charter_identity.type_of_organization | type: text -->

What form does it take?

Examples:

- Artisan Guild
- Merchant Cartel
- Workers' Union
- Corporate Conglomerate
- Criminal Enterprise masquerading as a business

#### Public Charter & Stated Purpose
<!-- path: guild-corporation.charter_identity.public_charter_stated_purpose | type: text -->

What is the organization's official, stated purpose?

Questions:

- What are the core rules, values, and oaths outlined in its public charter?

Examples:

- To uphold the standards of quality stonemasonry
- To facilitate the free flow of goods
- To protect the common worker

#### Reputation & Public Image
<!-- path: guild-corporation.charter_identity.reputation_public_image | type: text -->

How is this organization perceived by the public, the government, and its rivals?

Questions:

- How does this public face differ from its internal reality?

Examples:

- Respected institution
- Necessary evil
- Ruthless monopoly
- Benevolent provider

## Structure & Governance
<!-- section: guild-corporation.structure_governance -->

#### Leadership
<!-- path: guild-corporation.structure_governance.leadership | type: text -->

Who holds power?

Questions:

- How are they chosen, and for how long do they rule?

Examples:

- A single Guild Master
- A shadowy Board of Directors
- A democratically elected Council
- A hereditary leadership

#### Hierarchy & Advancement
<!-- path: guild-corporation.structure_governance.hierarchy_advancement | type: text -->

Is there a formal system of progression?

Questions:

- How does one rise through the ranks?
- Is it through skill, loyalty, wealth, or treachery?

Examples:

- Apprentice
- Journeyman
- Master
- Intern
- Associate
- Division Head
- CEO

#### Internal Laws & Enforcement
<!-- path: guild-corporation.structure_governance.internal_laws_enforcement | type: text -->

What are the punishments for betraying trade secrets, failing to pay dues, or dishonoring the organization?

Questions:

- What are the inviolable internal rules?
- How are they enforced?

Examples:

- Fines
- Expulsion
- Blackmail
- Targeted violence

## Economic Function & Influence
<!-- section: guild-corporation.economic_function_influence -->

#### Market Control
<!-- path: guild-corporation.economic_function_influence.market_control | type: text -->

Questions:

- Does the organization function as a cartel, setting prices and standards to create a monopoly?
- What specific trade secrets, patents, or proprietary techniques do they aggressively protect?

#### Assets & Resources
<!-- path: guild-corporation.economic_function_influence.assets_resources | type: text -->

What tangible assets does the organization control?

Examples:

- Key trade routes
- Mines
- Factories
- Enchanted forests
- Starship fleets
- Political figures

#### Primary Activities
<!-- path: guild-corporation.economic_function_influence.primary_activities | type: list -->

What is the core business of the organization?

Examples:

- Manufacturing
- Resource extraction
- Trade
- Shipping
- Assassination
- Magical research

## Membership & Ranks
<!-- section: guild-corporation.membership_ranks -->

#### Entry Requirements & Barriers
<!-- path: guild-corporation.membership_ranks.entry_requirements_barriers | type: text -->

Questions:

- How does one join this organization?
- Is membership open to all, or is it restricted by race, social class, gender, magical ability, or an exorbitant fee?

#### Rites of Initiation & Oaths of Fealty
<!-- path: guild-corporation.membership_ranks.rites_of_initiation_oaths_of_fealty | type: text -->

Questions:

- What trials, rituals, or vows are required to become a full member?
- What loyalties must a new member swear, and what loyalties must they forsake?

#### Duties & Benefits of Membership
<!-- path: guild-corporation.membership_ranks.duties_benefits_of_membership | type: text -->

What is expected of a member? What benefits does membership provide?

Examples:

- Dues
- Labor
- Secrecy
- Loyalty unto death
- Protection
- Steady work
- Access to secrets
- Social status
- Wealth

## Mature Theme Integration & Exploration
<!-- section: guild-corporation.mature_theme_integration_exploration | flag: shadow -->

#### Corruption & Violence
<!-- path: guild-corporation.mature_theme_integration_exploration.corruption_violence | type: text -->

Questions:

- How does the organization use political corruption, bribery, or outright violence to enforce its monopolies, eliminate competition, or silence dissenters?

#### Exploitation & Servitude
<!-- path: guild-corporation.mature_theme_integration_exploration.exploitation_servitude | type: text -->

Questions:

- Are apprenticeships or entry-level positions a form of exploitative indentured servitude?
- Are workers forced into unsafe conditions for the sake of profit?

#### Systemic Prejudice
<!-- path: guild-corporation.mature_theme_integration_exploration.systemic_prejudice | type: text -->

Questions:

- Do the organization's entry barriers and internal policies reflect and enforce the systemic prejudices of the wider society?
- Are certain groups deliberately kept in lower-ranking positions?

#### Political Manipulation
<!-- path: guild-corporation.mature_theme_integration_exploration.political_manipulation | type: text -->

Questions:

- How does the organization's wealth allow it to manipulate governments, rewrite laws to its benefit, and act with impunity?

## Narrative Hooks & Potential
<!-- section: guild-corporation.narrative_hooks_potential -->

#### Primary Inherent Conflicts
<!-- path: guild-corporation.narrative_hooks_potential.primary_inherent_conflicts | type: list -->

What central tensions define this organization?

Examples:

- A brutal trade war with a rival guild
- A rebellion brewing among its exploited workers
- A government investigation threatening to expose its dark secrets

#### Narrative Hooks
<!-- path: guild-corporation.narrative_hooks_potential.narrative_hooks | type: text -->

What might draw characters into their orbit?

Examples:

- Being hired to perform corporate espionage
- Needing to join a guild to acquire a vital skill
- Being tasked to break a ruthless monopoly
- Seeking to expose the corruption of its leadership from within

## Media
<!-- block: media -->

- the guild's sigil or the corporation's logo
- an illustration of a grand guildhall, a grimy factory floor, or an opulent corporate headquarters

# Illicit Trade / Black Market
<!-- id: illicit-trade | category: Civilization & Society | kind: template | sig: CRM | sig_status: catalog | origin: source | domains: fiction, real-world, history, research -->

*Display name: The Shadow Market: A Codex of Illicit Trade*

Describes an illicit economy or black market: structure, goods and services, key players, rules and social cost.

## Nature of the Black Market
<!-- section: illicit-trade.nature_of_the_black_market -->

#### Structure & Form
<!-- path: illicit-trade.nature_of_the_black_market.structure_form | type: text -->

What form does the shadow economy take?

Examples:

- Is it a single
- Hidden physical place like a midnight bazaar
- A decentralized
- Clandestine network of contacts and dead drops
- A semi-legitimate organization operating behind a respectable facade?

#### Access & Secrecy
<!-- path: illicit-trade.nature_of_the_black_market.access_secrecy | type: text -->

How does one find and gain entry into this illicit world?

Examples:

- Does it require knowing the right people
- Speaking specific code words
- Possessing a special token
- Performing a dangerous favor to prove one's trustworthiness?

## Illicit Goods & Services
<!-- section: illicit-trade.illicit_goods_services -->

#### Contraband Goods
<!-- path: illicit-trade.illicit_goods_services.contraband_goods | type: text -->

What is being traded that is illegal or heavily regulated by the powers that be?

Examples:

- Forbidden magical artifacts
- Illegal cybernetics
- Addictive substances
- Military-grade weapons
- Dangerous creatures
- Cursed tomes
- Stolen souls

#### Illicit Services
<!-- path: illicit-trade.illicit_goods_services.illicit_services | type: text -->

What forbidden services can be purchased for the right price?

Examples:

- Assassination
- Smuggling
- Forgery
- Body disposal
- Memory wiping
- Trafficking of sentient beings

## Key Players & Enforcement
<!-- section: illicit-trade.key_players_enforcement -->

#### Controlling Powers
<!-- path: illicit-trade.key_players_enforcement.controlling_powers | type: text -->

Who truly controls the market?

Examples:

- Is it dominated by a single
- Powerful crime syndicate
- A council of pirate lords
- A shadowy guild
- Is it a chaotic free-for-all of competing freelancers and smaller gangs?

#### The Unwritten "Laws"
<!-- path: illicit-trade.key_players_enforcement.the_unwritten_laws | type: text -->

What are the inviolable, internal rules of the black market?

Questions:

- How is this "justice" enforced, and what are the brutal consequences for those who cheat, steal, or inform?

Examples:

- Never cheat a client
- No bloodshed on neutral ground
- Informants forfeit their lives

## The Currency of Secrets
<!-- section: illicit-trade.the_currency_of_secrets -->

#### Medium of Exchange
<!-- path: illicit-trade.the_currency_of_secrets.medium_of_exchange | type: text -->

How are transactions conducted in the shadows?

Examples:

- Does the market use official currency
- A unique untraceable scrip
- Anonymous credsticks
- Is it a complex barter system based on the exchange of goods
- Secrets
- Sworn favors?

## Mature Theme Integration & Exploration
<!-- section: illicit-trade.mature_theme_integration_exploration | flag: shadow -->

#### The Marketplace of Desperation
<!-- path: illicit-trade.mature_theme_integration_exploration.the_marketplace_of_desperation | type: text -->

Questions:

- How does the shadow economy prey on the impoverished, refugees, and those pushed to the margins of society?
- What desperate choices does it force upon those who have no other options to survive?

#### Addiction & Vice
<!-- path: illicit-trade.mature_theme_integration_exploration.addiction_vice | type: text -->

Questions:

- What addictive substances, dangerous experiences, or forbidden technologies are traded here, and what is their devastating societal and personal cost?

#### Trafficking & Commodification of Life
<!-- path: illicit-trade.mature_theme_integration_exploration.trafficking_commodification_of_life | type: text -->

Questions:

- How does the black market facilitate the trafficking of sentient beings for slavery, forced labor, ritual sacrifice, or other horrific purposes, treating life as just another commodity?

#### The Absence of Morality
<!-- path: illicit-trade.mature_theme_integration_exploration.the_absence_of_morality | type: text -->

Questions:

- In what ways does this environment illustrate a world where morality is a luxury and survival is the only law that truly matters?

## Narrative Hooks & Potential
<!-- section: illicit-trade.narrative_hooks_potential -->

#### Primary Inherent Conflicts
<!-- path: illicit-trade.narrative_hooks_potential.primary_inherent_conflicts | type: list -->

What are the core tensions that can drive stories within this underworld?

Examples:

- A bloody turf war between rival syndicates
- A brutal crackdown by authorities that endangers everyone
- The introduction of a new
- Highly dangerous drug or technology

#### Narrative Hooks
<!-- path: illicit-trade.narrative_hooks_potential.narrative_hooks | type: text -->

How can characters be drawn into this web?

Examples:

- Needing to acquire a forbidden item to save a life
- Being forced to go undercover to dismantle a trafficking ring
- Becoming indebted to a black market kingpin
- Accidentally stumbling upon a secret auction for a world-ending artifact

## Media
<!-- block: media -->

- a map of a hidden bazaar or a network chart of key players
- an illustration of a notorious crime lord, a piece of high-value contraband, or a tense back-alley deal

# Education & Healthcare
<!-- id: education-healthcare | category: Civilization & Society | kind: template | sig: SOC | sig_status: catalog | origin: source | domains: fiction, real-world, history, research -->

*Display name: The Scholar's Scalpel: An Education & Healthcare Codex*

Describes a society's education and healthcare systems: access, practices, providers and inequalities.

## The Education System
<!-- section: education-healthcare.the_education_system -->

#### Accessibility & Structure
<!-- path: education-healthcare.the_education_system.accessibility_structure | type: text -->

Questions:

- Is education a universal right or a privilege for the wealthy elite?
- Is it provided by the state, religious institutions, or private tutors?

#### Curriculum
<!-- path: education-healthcare.the_education_system.curriculum | type: text -->

Questions:

- What subjects are taught ?
- What knowledge is considered essential, and what might be deliberately suppressed by those in power?

Examples:

- Literacy
- Mathematics
- History
- Magic

#### Higher Learning
<!-- path: education-healthcare.the_education_system.higher_learning | type: text -->

Questions:

- How does one receive specialized training?
- Is it through apprenticeships with guilds, or at formal colleges and universities specializing in fields like magic, medicine, or engineering?

## The Healthcare System
<!-- section: education-healthcare.the_healthcare_system -->

#### Medical Knowledge & Practices
<!-- path: education-healthcare.the_healthcare_system.medical_knowledge_practices | type: text -->

Questions:

- What is the prevailing level of medical understanding?
- Is it based on science, herbalism, faith healing, or magic?

#### Providers & Accessibility
<!-- path: education-healthcare.the_healthcare_system.providers_accessibility | type: text -->

Questions:

- Who provides medical care—physicians, priests, shamans, or magical healers?
- Is healthcare available to all, or is its quality dependent on social class?

#### Cultural Views
<!-- path: education-healthcare.the_healthcare_system.cultural_views | type: text -->

Questions:

- How are diseases, disabilities, and mental health perceived and treated by the society?
- Are they seen as physical ailments, divine punishments, or moral failings?

## Mature Theme Integration & Exploration
<!-- section: education-healthcare.mature_theme_integration_exploration | flag: shadow -->

#### Mature Theme Integration & Exploration
<!-- path: education-healthcare.mature_theme_integration_exploration.mature_theme_integration_exploration | type: text | flag: shadow -->

Questions:

- How do education and healthcare systems create or reinforce social stratification?
- Are marginalized groups denied access to knowledge or medical care?
- Are there ethical dilemmas surrounding magical healing versus mundane medicine?
- Does the healthcare system involve unethical experimentation on the poor or imprisoned, or the black market harvesting of organs for the wealthy?

Examples:

- Its cost
- Its limitations
- Its moral implications

## Narrative Hooks & Potential
<!-- section: education-healthcare.narrative_hooks_potential -->

#### Inherent Conflicts
<!-- path: education-healthcare.narrative_hooks_potential.inherent_conflicts | type: text -->

What conflicts can arise from these systems?

Examples:

- A plague sweeping through a city with unequal healthcare
- A debate over a radical new curriculum that challenges the state religion
- A struggle for control of a prestigious magical university

#### Narrative Hooks
<!-- path: education-healthcare.narrative_hooks_potential.narrative_hooks | type: text -->

How might characters be drawn into these worlds?

Examples:

- A quest to find a rare herb to cure a disease disproportionately affecting the poor
- A character must infiltrate a guarded academy to learn a forbidden secret
- Uncovering a conspiracy of unethical medical experiments conducted on the vulnerable

## Media
<!-- block: media -->

- an illustration of a grand university, a humble healer's clinic, or a page from a forbidden textbook or anatomical scroll

# Legal System
<!-- id: legal-system | category: Civilization & Society | kind: template | sig: LAW | sig_status: catalog | origin: source | domains: fiction, real-world, history -->

*Display name: The Lawgiver's Gavel: A Legal System Codex*

Describes a system of law and justice: sources of law, enforcement, courts, punishment and inequities.

## The Source of Law & Authority
<!-- section: legal-system.the_source_of_law_authority -->

#### Legal Foundation
<!-- path: legal-system.the_source_of_law_authority.legal_foundation | type: text -->

Questions:

- From where does the law derive its authority?
- Is it from a divine text, a constitution written by a legislative body, the absolute decree of a monarch, or unwritten ancient traditions?

## The Structure of Justice
<!-- section: legal-system.the_structure_of_justice -->

#### Separation of Powers
<!-- path: legal-system.the_structure_of_justice.separation_of_powers | type: text -->

Questions:

- Are the legislative (law-making), executive (law-enforcing), and judicial (law-interpreting) powers separate or concentrated in a single entity?

#### Court System
<!-- path: legal-system.the_structure_of_justice.court_system | type: text -->

Describe the hierarchy of courts.

Questions:

- Are there different courts for different types of crimes ?

Examples:

- Civil
- Criminal
- Religious

## Enforcement & Jurisdiction
<!-- section: legal-system.enforcement_jurisdiction -->

#### Enforcers
<!-- path: legal-system.enforcement_jurisdiction.enforcers | type: text -->

Questions:

- Who enforces the law?
- A city guard, a secret police force, religious inquisitors, or another body?

#### Jurisdiction
<!-- path: legal-system.enforcement_jurisdiction.jurisdiction | type: text -->

Questions:

- What are the limits of their power and authority?

## The Trial & The Sentence
<!-- section: legal-system.the_trial_the_sentence -->

#### Judicial Process
<!-- path: legal-system.the_trial_the_sentence.judicial_process | type: text -->

Questions:

- What does a trial entail?
- Is it a trial by jury, by a single judge, or by ordeal/combat?
- What rights does the accused possess?

#### Sentencing
<!-- path: legal-system.the_trial_the_sentence.sentencing | type: text -->

What are the common forms of punishment?

Examples:

- Fines
- Imprisonment
- Forced labor
- Public shaming
- Exile
- Magical binding
- Execution

## Mature Theme Integration
<!-- section: legal-system.mature_theme_integration | flag: shadow -->

#### Mature Theme Integration
<!-- path: legal-system.mature_theme_integration.mature_theme_integration | type: text | flag: shadow -->

Questions:

- How is the legal system used as a tool of oppression against certain classes or races?
- Are there laws that are inherently unjust or that criminalize identity?
- What are the conditions within prisons?
- Is torture a legally sanctioned part of interrogation or punishment?

## Narrative Hooks & Potential
<!-- section: legal-system.narrative_hooks_potential -->

#### Inherent Conflicts
<!-- path: legal-system.narrative_hooks_potential.inherent_conflicts | type: text -->

What conflicts can arise from this legal system?

Examples:

- A legal battle over an oppressive new law
- A city guard captain struggling with corruption in the ranks
- A miscarriage of justice that sparks a rebellion

#### Narrative Hooks
<!-- path: legal-system.narrative_hooks_potential.narrative_hooks | type: text -->

How might characters be drawn into this system?

Examples:

- Defending an innocent person in a corrupt trial
- Breaking a political prisoner out of an inescapable dungeon
- Investigating a series of crimes where the law itself is the obstacle
- Serving as enforcers in a morally grey case

## Media
<!-- block: media -->

- an illustration of a courtroom, a city guard's uniform/sigil, or a legal document/scroll

# Commerce
<!-- id: commerce | category: Civilization & Society | kind: template | sig: COM | sig_status: catalog | origin: source | domains: fiction, real-world, organization -->

*Display name: The Gilded Chain: A Commerce Codex*

Describes how value is stored and exchanged: currency, trade, markets, routes and financial institutions.

## Currency & Value
<!-- section: commerce.currency_value -->

#### Issuance & Control
<!-- path: commerce.currency_value.issuance_control | type: text -->

Who mints, prints, or otherwise creates and controls the currency?

Questions:

- How is its value stabilized and protected from inflation or collapse?
- How is counterfeiting prevented and punished?
- Is it a common problem?

Examples:

- A central government
- Powerful banking guilds
- Religious institutions
- Individual city-states

### Medium of Exchange
<!-- subsection: commerce.currency_value.medium_of_exchange -->

What form does currency take?

Questions:

- Are there multiple currencies in circulation?
- How do they convert?

#### For TTRPGs
<!-- path: commerce.currency_value.medium_of_exchange.for_ttrpgs | type: text -->

Questions:

- Is wealth tracked literally, or through an abstract system for high-level transactions?

Examples:

- Wealth levels
- Resource dice

## Trade Networks
<!-- section: commerce.trade_networks -->

#### Routes & Hubs
<!-- path: commerce.trade_networks.routes_hubs | type: text -->

Name and describe them. (Link to relevant Locals entries).

Questions:

- What are the major trade routes by land, sea, air, or even planar gateways?
- What are the key cities, spaceports, or trade hubs where these routes converge and goods are exchanged?

Examples:

- A historic trade road
- The coastal sea lanes
- A city's sky-bridges

#### Goods & Services
<!-- path: commerce.trade_networks.goods_services | type: text -->

Questions:

- What essential goods (food, textiles, ore) and luxury goods (spices, magical reagents, art) are commonly traded along these routes?
- What does this region reliably export (its surplus), and what must it import to survive or thrive (its scarcities)?

#### Infrastructure & Transport
<!-- path: commerce.trade_networks.infrastructure_transport | type: text -->

How are goods transported? What are the primary dangers of travel and transport?

Questions:

- What is the condition of the infrastructure (roads, bridges, ports)?

Examples:

- By caravan
- Cargo ship
- Airship
- Magically-propelled barges
- Teleportation circles
- Banditry
- Piracy
- Monstrous creatures
- Treacherous terrain
- Magical storms
- Corrupt toll collectors

## Economic Dynamics
<!-- section: commerce.economic_dynamics -->

#### Supply & Demand
<!-- path: commerce.economic_dynamics.supply_demand | type: text -->

What factors can suddenly alter supply or demand? In a TTRPG context, how do local conditions affect prices?

Questions:

- How do scarcity and abundance affect the price of goods?

Examples:

- War
- Famine
- Plague
- New technology
- A dragon hoarding a region's gold
- A besieged city will have exorbitant food prices and cheap luxury goods

#### Types of Marketplaces
<!-- path: commerce.economic_dynamics.types_of_marketplaces | type: text -->

Describe the different kinds of markets. Are there specialized markets for specific goods?

Questions:

- What is the difference in goods, atmosphere, and clientele between a sprawling city bazaar, a remote village market, and a clandestine roadside trading post?

Examples:

- A weapons market
- A magical components district
- A livestock auction

## Mature Theme Integration & Exploration
<!-- section: commerce.mature_theme_integration_exploration | flag: shadow -->

#### Illicit Trade
<!-- path: commerce.mature_theme_integration_exploration.illicit_trade | type: text -->

Questions:

- How do established trade routes and their infrastructure facilitate the slave trade, the smuggling of addictive substances, forbidden artifacts, or illegal bio-tech?

#### Wealth & Desperation
<!-- path: commerce.mature_theme_integration_exploration.wealth_desperation | type: text -->

Questions:

- How does extreme wealth disparity manifest visually and socially in the major trade hubs and along the routes?
- Do the opulent merchant caravans pass settlements of the desperately poor who were exploited for those resources?

#### Debt & Bondage
<!-- path: commerce.mature_theme_integration_exploration.debt_bondage | type: text -->

Questions:

- Does debt serve as a mechanism for control or enslavement?
- Are individuals or entire communities trapped in debt peonage to powerful guilds, corporations, or criminal syndicates?

## Narrative Hooks & Potential
<!-- section: commerce.narrative_hooks_potential -->

#### Primary Inherent Conflicts or Mysteries
<!-- path: commerce.narrative_hooks_potential.primary_inherent_conflicts_or_mysteries | type: list -->

What central tensions define the world of commerce?

Examples:

- A burgeoning trade war between rival guilds
- The mystery of a "ghost ship" that plagues a vital sea lane
- The struggle to control the only source of a life-saving resource

#### Narrative Hooks
<!-- path: commerce.narrative_hooks_potential.hooks_for_exploration_adventure_or | type: text -->

What draws characters into this world?

Examples:

- Hired to guard a caravan
- Tasked with smuggling illicit goods
- Investigating a counterfeiting ring
- Seeking to break a trade monopoly
- Hunting pirates
- A desperate attempt to pay off a life-crushing debt

## Media
<!-- block: media -->

- a map of major trade routes
- images of different types of currency, coins, or notes
- an illustration of a bustling city market or a shadowy black market alley

# Economic Framework
<!-- id: economics | category: Civilization & Society | kind: template | sig: ECN | sig_status: proposed | origin: source | domains: fiction, real-world, history, research -->

*Display name: The Macro-Economic Framework*

Describes the core economic model of a region or society: production, labor, wealth distribution and economic pressures.

## Economic Model & Core Principles
<!-- section: economics.economic_model_core_principles -->

#### Economic Model
<!-- path: economics.economic_model_core_principles.economic_model | type: text -->

Define the core system.

Questions:

- Is it Feudalism, where land is wealth and labor is exchanged for protection?
- Mercantilism, where the state controls trade to accumulate wealth?
- Capitalism, driven by private ownership and markets?
- Or a Barter-based system, where goods and services are exchanged directly?

#### Cultural Attitudes Toward Wealth and Labor
<!-- path: economics.economic_model_core_principles.cultural_attitudes_toward_wealth_and | type: text -->

Questions:

- What are the society's cultural attitudes toward wealth and labor?
- Is wealth seen as a divine blessing, a sign of corruption, or a practical necessity?
- Is labor glorified, disdained, or seen as a punishment?

#### Primary Economic Goal
<!-- path: economics.economic_model_core_principles.primary_economic_goal | type: text -->

What is the overarching economic objective of the society?

Examples:

- Expansion
- Stability
- Self-sufficiency
- Accumulation of magical power
- Spiritual purity
- Military strength

## Resources & Production
<!-- section: economics.resources_production -->

#### Natural Resources
<!-- path: economics.resources_production.natural_resources | type: text -->

Questions:

- What resources are abundant and which are scarce ?
- How does geography dictate this distribution?

Examples:

- Lumber
- Fertile land
- Iron
- Magical crystals

#### Extraction & Production Chain
<!-- path: economics.resources_production.extraction_production_chain | type: text -->

Detail the path from raw material to finished good—for example, a sword requires iron ore (miners), coal or charcoal (foresters/miners), a smithy (masons/carpenters), and a blacksmith.

Questions:

- How are raw materials acquired (mining, farming, logging, magical harvesting)?
- Who controls these means of extraction?

#### Technological & Supernatural Influence on Production
<!-- path: economics.resources_production.technological_magical_influence_on | type: text -->

How do prevailing technologies or magical systems impact efficiency, scale, or the type of goods produced?

Examples:

- Magical crop enhancements
- Automated mining constructs
- Alchemical manufacturing

## Labor & Employment
<!-- section: economics.labor_employment -->

#### Workforce
<!-- path: economics.labor_employment.workforce | type: text -->

Questions:

- What are the common professions?
- Is there a rigid caste system or social mobility?

#### Labor Conditions
<!-- path: economics.labor_employment.labor_conditions | type: text -->

Questions:

- Does slavery or indentured servitude exist?
- Under what conditions can one be enslaved?
- What are the rights and protections afforded to workers, if any?

#### Guilds, Unions, or Labor Organizations
<!-- path: economics.labor_employment.guilds_unions_or_labor_organizations | type: text -->

Questions:

- Do formal or informal organizations exist to protect worker rights, control trade secrets, or influence labor practices?

#### Impact of Supernatural/Technology on Labor
<!-- path: economics.labor_employment.impact_of_magic_technology_on_labor | type: text -->

How do magical abilities or advanced technologies augment, replace, or create new forms of labor?

Examples:

- Golems performing heavy labor
- Automation leading to unemployment
- Mages specializing in resource manipulation

## Trade, Currency & Markets
<!-- section: economics.trade_currency_markets -->

#### Currency System
<!-- path: economics.trade_currency_markets.currency_system | type: text -->

Questions:

- What form does currency take ?
- How is its value maintained or influenced?

Examples:

- Standardized coinage
- Rare magical crystals
- Specific resources
- Bartering for unique services

#### Internal Trade
<!-- path: economics.trade_currency_markets.internal_trade | type: text -->

Questions:

- What are the primary internal trade routes and major market hubs?
- What goods are commonly exchanged within the region?

#### External Trade
<!-- path: economics.trade_currency_markets.external_trade | type: text -->

Questions:

- Does the region engage in trade with other civilizations or regions?
- What are its main imports and exports?
- What are the diplomatic or military implications of this trade?

#### Regulation of Markets
<!-- path: economics.trade_currency_markets.regulation_of_markets | type: text -->

Questions:

- Are markets free, heavily regulated, or controlled by monopolies/cartels?

## Government's Role
<!-- section: economics.governments_role -->

#### Fiscal Policy
<!-- path: economics.governments_role.fiscal_policy | type: text -->

Questions:

- How does the government fund itself through taxation or tribute?
- Is the tax burden equitable?
- How is government spending prioritized ?

Examples:

- Military
- Public works
- Social programs
- Luxury for elites

#### Regulation
<!-- path: economics.governments_role.regulation | type: text -->

Questions:

- Does the government regulate industries, set prices, or control the supply of certain goods?
- Does it intervene in disputes between labor and capital?

#### Social Welfare
<!-- path: economics.governments_role.social_welfare | type: text -->

Questions:

- Does the state provide any social safety nets, such as centralized healthcare or aid during famine?
- Are there public works programs, education systems, or other services aimed at improving the general welfare?

#### Economic Goals of the Government
<!-- path: economics.governments_role.economic_goals_of_the_government | type: text -->

Beyond funding itself, what are the government's specific economic objectives?

Examples:

- Full employment
- Technological advancement
- Wealth redistribution
- Maintaining a specific social order

## Mature Theme Integration & Exploration
<!-- section: economics.mature_theme_integration_exploration | flag: shadow -->

#### Systemic Inequality & Class Struggle
<!-- path: economics.mature_theme_integration_exploration.systemic_inequality_class_struggle | type: text -->

Questions:

- How does the economic model create or perpetuate systemic inequality and class struggle?
- Are there inherent mechanisms that concentrate wealth and power, leading to widespread poverty or exploitation?

#### Human & Environmental Costs of Resource Extraction
<!-- path: economics.mature_theme_integration_exploration.human_environmental_costs_of_resource | type: text -->

Questions:

- What are the human and environmental costs of resource extraction ?

Examples:

- Dangerous mining conditions
- Deforestation
- Pollution
- Displacement of native populations
- Magical blights from over-harvesting

#### Exploitative Labor Practices
<!-- path: economics.mature_theme_integration_exploration.exploitative_labor_practices | type: text -->

This could include slavery, indentured servitude, child labor, unsafe working conditions, or debt bondage.

Questions:

- Does the system rely on exploitative labor practices to function?
- What are the societal attitudes towards these practices?

#### Black Markets & Illicit Economies
<!-- path: economics.mature_theme_integration_exploration.black_markets_illicit_economies | type: text -->

Questions:

- What forms of illicit trade or black markets flourish within this economic framework?
- Are these driven by necessity, greed, or the demand for forbidden goods/services ?

Examples:

- Illegal magical components
- Sentient beings as property
- Dangerous drugs
- Banned technologies

#### Moral Compromises & Survival
<!-- path: economics.mature_theme_integration_exploration.moral_compromises_survival | type: text -->

Questions:

- How does the economic reality of the world force characters or entire societies to make morally ambiguous or brutal choices for survival or advancement?

#### Consequences of Economic Collapse
<!-- path: economics.mature_theme_integration_exploration.consequences_of_economic_collapse | type: text -->

Questions:

- What are the potential mature themes that emerge from economic instability or collapse ?

Examples:

- Famine
- Civil unrest
- Widespread desperation
- Increased crime
- Rise of extremist ideologies offering simplistic solutions

## Narrative Hooks & Potential
<!-- section: economics.narrative_hooks_potential -->

#### Central Economic Conflicts
<!-- path: economics.narrative_hooks_potential.central_economic_conflicts | type: text -->

Questions:

- What are the primary economic tensions that can drive plot ?

Examples:

- A looming famine
- A trade war
- A rebellion of exploited workers
- A resource curse

#### Narrative Opportunities
<!-- path: economics.narrative_hooks_potential.opportunities_for_adventure | type: text -->

Questions:

- How do economic factors create opportunities for adventurers ?

Examples:

- Protecting trade caravans
- Uncovering smuggling rings
- Seeking rare resources
- Disrupting exploitative operations

#### Character Motivations
<!-- path: economics.narrative_hooks_potential.character_motivations | type: text -->

Questions:

- How can the economic landscape shape character motivations, driving them to ambition, desperation, rebellion, or acts of charity?

# Culture
<!-- id: culture | category: Civilization & Society | kind: template | sig: CUL | sig_status: source | origin: source | domains: fiction, real-world, history, research -->

*Display name: The Loom of Culture: A Cultural Codex*

Describes a culture in depth: values, social structure, customs, rites of passage, arts, beliefs and relations with others.

## Cultural Identity & Overview
<!-- section: culture.cultural_identity_overview -->

#### Culture Name & Designations
<!-- path: culture.cultural_identity_overview.culture_name_designations | type: text -->

Formal name, common names used by other groups, self-designations, derogatory terms used by rivals.

#### Core Identity/Defining Trait
<!-- path: culture.cultural_identity_overview.core_identity_defining_trait | type: text -->

What is the single most important characteristic that defines this culture?

Examples:

- Honor-bound
- Highly innovative
- Deeply spiritual
- Ruthlessly pragmatic
- Fiercely independent
- Constantly expanding

#### Associated Race(s) & Species
<!-- path: culture.cultural_identity_overview.associated_races_species | type: text -->

(File).

Questions:

- Which species primarily identifies with this culture?
- Are there significant minorities or absorbed groups?

#### Geographic Location & Environment
<!-- path: culture.cultural_identity_overview.geographic_location_environment | type: text -->

(File).

Questions:

- Where does this culture primarily reside?
- How has its environment shaped its development?

#### General Demographics & Population
<!-- path: culture.cultural_identity_overview.general_demographics_population | type: text -->

Approximate population size, density, and distribution.

Examples:

- Primarily urban
- Nomadic
- Scattered rural settlements

## History & Defining Moments
<!-- section: culture.history_defining_moments -->

#### Origin Story & Foundational Myths
<!-- path: culture.history_defining_moments.origin_story_foundational_myths | type: text -->

(File).

Questions:

- How did this culture come into being?
- What are its creation myths or foundational legends?

#### Major Historical Periods & Transformations
<!-- path: culture.history_defining_moments.major_historical_periods_transformations | type: list -->

Key eras of growth, decline, conflict, or enlightenment. (File).

Questions:

- When did it experience significant shifts?

#### Pivotal Events & Cataclysms
<!-- path: culture.history_defining_moments.pivotal_events_cataclysms | type: text -->

Wars, migrations, natural disasters, technological breakthroughs, or spiritual awakenings that irrevocably shaped the culture. (File).

#### Ancient Influences & Legacies
<!-- path: culture.history_defining_moments.ancient_influences_legacies | type: text -->

Questions:

- What past civilizations, events, or beings still cast a long shadow or offer profound influence on the current culture?

## Social Structure & Governance
<!-- section: culture.social_structure_governance -->

#### Form of Government
<!-- path: culture.social_structure_governance.form_of_government | type: text -->

Examples:

- Monarchy
- Republic
- Theocracy
- Oligarchy
- Tribal Council
- Anarchy
- Corporate State
- Magocracy
- Technocracy
- Meritocracy

#### Leadership & Power Dynamics
<!-- path: culture.social_structure_governance.leadership_power_dynamics | type: text -->

Questions:

- Who holds power?
- How is it acquired, maintained, and transferred?
- Are there hidden power structures or influential clandestine groups?

#### Social Hierarchy & Classes
<!-- path: culture.social_structure_governance.social_hierarchy_classes | type: text -->

Questions:

- Are there strict classes, castes, or social strata?
- How permeable are these divisions?
- How is status earned or lost?

#### Family & Kinship
<!-- path: culture.social_structure_governance.family_kinship | type: text -->

Dominant family structures. Role of elders, children, and gender.

Examples:

- Nuclear
- Extended
- Communal
- Matriarchal
- Patriarchal

#### Laws, Justice & Crime
<!-- path: culture.social_structure_governance.laws_justice_crime | type: text -->

Core legal principles, common punishments, methods of enforcement.

Questions:

- What acts are considered taboo or unforgivable?
- How is justice administered?

#### Economy & Commerce
<!-- path: culture.social_structure_governance.economy_commerce | type: text -->

Primary industries, trade goods, economic philosophy. Role of wealth and poverty.

Examples:

- Mercantilist
- Communal
- Capitalist
- Barter-based

#### Community & Social Interaction
<!-- path: culture.social_structure_governance.community_social_interaction | type: text -->

Importance of public gatherings, festivals, or rituals.

Questions:

- How do individuals interact?
- Is collectivism or individualism prioritized?

## Belief Systems & Ideologies
<!-- section: culture.belief_systems_ideologies -->

#### Dominant Religion(s) or Spiritual Paths
<!-- path: culture.belief_systems_ideologies.dominant_religions_or_spiritual_paths | type: text -->

Main deities, spirits, or philosophical tenets. (File).

Questions:

- How do these beliefs influence daily life and societal norms?

#### Core Values & Moral Code
<!-- path: culture.belief_systems_ideologies.core_values_moral_code | type: text -->

Questions:

- What virtues are most prized ?
- What are considered unforgivable sins?

Examples:

- Courage
- Wisdom
- Obedience
- Cunning
- Compassion

#### Philosophy & Worldview
<!-- path: culture.belief_systems_ideologies.philosophy_worldview | type: text -->

Questions:

- How do they perceive the universe, life, death, and their place within it?
- Is it a deterministic, chaotic, or divinely ordered cosmos?

#### Taboos & Superstitions
<!-- path: culture.belief_systems_ideologies.taboos_superstitions | type: text -->

Specific actions, words, or objects considered forbidden, unlucky, or cursed.

Questions:

- What are the consequences of violating a taboo?

#### View of Outsiders/Other Cultures
<!-- path: culture.belief_systems_ideologies.view_of_outsiders_other_cultures | type: text -->

Questions:

- Are they welcoming, suspicious, hostile, expansionist, isolationist, or exploitative towards other cultures?

## Arts, Knowledge & Technology
<!-- section: culture.arts_knowledge_technology -->

#### Artistic Expression
<!-- path: culture.arts_knowledge_technology.artistic_expression | type: text -->

Dominant art forms. Their aesthetic style and cultural significance. (File).

Examples:

- Music
- Dance
- Sculpture
- Literature
- Architecture
- Body art

#### Education & Knowledge
<!-- path: culture.arts_knowledge_technology.education_knowledge | type: text -->

Importance of literacy, scholarship, oral tradition.

Questions:

- How is knowledge acquired and transmitted?
- What knowledge is valued, suppressed, or forbidden?

#### Language & Communication
<!-- path: culture.arts_knowledge_technology.language_communication | type: text -->

Primary languages, dialects, and writing systems. (File).

Questions:

- Are there secret languages, ritualistic tongues, or magical scripts?

#### Technology & Innovation
<!-- path: culture.arts_knowledge_technology.technology_innovation | type: text -->

General technological level.

Questions:

- What drives innovation ?
- What are its limits or ethical considerations?

Examples:

- Medieval
- Industrial
- Magical
- Advanced
- Necessity
- Philosophy
- Warfare
- Magic

#### Supernatural & Supernatural
<!-- path: culture.arts_knowledge_technology.magic_supernatural | type: text -->

Role of magic in daily life, governance, warfare, or religion. (File).

Questions:

- Is it common or rare?
- Inherited or learned?
- Feared or revered?

## Military & Conflict
<!-- section: culture.military_conflict -->

#### Military Structure & Philosophy
<!-- path: culture.military_conflict.military_structure_philosophy | type: text -->

Type of armed forces. Their code of conduct and strategic approach.

Examples:

- Professional army
- Militia
- Magical legions
- Mercenary bands

#### History of Conflict & Warfare
<!-- path: culture.military_conflict.history_of_conflict_warfare | type: text -->

Common enemies, historical victories or defeats, and their impact on the cultural psyche.

#### View on Violence & Diplomacy
<!-- path: culture.military_conflict.view_on_violence_diplomacy | type: text -->

Questions:

- Is conflict seen as a necessary evil, a glorious pursuit, or something to be avoided at all costs?
- How do they engage in diplomacy?

## Mature Theme Integration & Exploration
<!-- section: culture.mature_theme_integration_exploration | flag: shadow -->

#### Sexuality, Relationships & Family
<!-- path: culture.mature_theme_integration_exploration.sexuality_relationships_family | type: text -->

Cultural norms around sexual expression, marriage, procreation, gender identity, and non-traditional relationships.

Questions:

- Are there taboos or celebrated practices related to these?
- Is consent universally valued, or are there power dynamics that complicate it?

#### Power & Oppression
<!-- path: culture.mature_theme_integration_exploration.power_oppression | type: text -->

Questions:

- How is power exercised, and how does it manifest in oppression?
- Are there accepted forms of slavery, serfdom, or caste-based discrimination?
- Are certain groups routinely exploited or marginalized?

#### Vice & Illicit Activities
<!-- path: culture.mature_theme_integration_exploration.vice_illicit_activities | type: text -->

Questions:

- What are the prevalent forms of vice ?
- Are these normalized, tolerated, or severely punished?
- Are there established black markets or criminal underworlds?

Examples:

- Drugs
- Prostitution
- Gambling

#### Violence & Cruelty
<!-- path: culture.mature_theme_integration_exploration.violence_cruelty | type: text -->

Questions:

- How is violence portrayed or normalized?
- Are there rituals involving pain or sacrifice?
- Is cruelty accepted in certain contexts ?
- Are there methods of warfare or torture considered acceptable within this culture?

Examples:

- Punishment
- Entertainment
- Warfare

#### Death, Grief & Afterlife
<!-- path: culture.mature_theme_integration_exploration.death_grief_afterlife | type: text -->

Cultural practices surrounding death, mourning, and the deceased.

Questions:

- Are there beliefs that lead to grim or unsettling funerary rites, ancestor worship that demands gruesome acts, or practices involving the manipulation of the dead?

#### Existential & Moral Dilemmas
<!-- path: culture.mature_theme_integration_exploration.existential_moral_dilemmas | type: text -->

Questions:

- What fundamental moral compromises or existential questions does this culture frequently face due to its beliefs, history, or circumstances?
- How does it grapple with societal guilt or collective trauma?

#### Body Autonomy & Modification
<!-- path: culture.mature_theme_integration_exploration.body_autonomy_modification | type: text -->

Questions:

- Are there cultural practices involving extreme body modification, scarification, or the control/ownership of another's body ?

Examples:

- In forced labor or ritualistic contexts

## Narrative Hooks & Potential
<!-- section: culture.narrative_hooks_potential -->

#### Inherent Conflicts & Mysteries
<!-- path: culture.narrative_hooks_potential.inherent_conflicts_mysteries | type: text -->

Questions:

- What central tensions, internal struggles, or unanswered questions define this culture?

#### Story Potential
<!-- path: culture.narrative_hooks_potential.adventure_story_potential | type: text -->

Questions:

- What kinds of narratives can be explored within this culture?

Examples:

- Political thrillers
- Social dramas
- Moral allegories
- Tales of rebellion

#### How can the culture's unique characteristics fuel stories involving mature themes?
<!-- path: culture.narrative_hooks_potential.how_can_the_cultures_unique | type: text | flag: shadow -->

Questions:

- How can the culture's unique characteristics fuel stories involving mature themes?

Examples:

- Exploring the consequences of systemic oppression
- The allure and danger of forbidden desires
- The brutal realities of survival
- The struggle for identity in a rigid society
- The dark side of devotion

# Cuisine
<!-- id: culinary | category: Civilization & Society | kind: template | sig: CUI | sig_status: catalog | origin: source | domains: fiction, real-world, history, research -->

*Display name: The Hearth & Harvest: A Culinary Codex*

Describes a culture's food: ingredients, cuisine, dining customs, food economy and the social meaning of eating.

## Staple Ingredients & Flavors
<!-- section: culinary.staple_ingredients_flavors -->

#### Local Flora & Fauna
<!-- path: culinary.staple_ingredients_flavors.local_flora_fauna | type: text -->

Questions:

- What are the primary crops (grains, vegetables, fruits) and domesticated animals available, based on the region's climate and geography?
- Are there any unique or magical ingredients, such as glowing fungi, self-heating roots, or the meat of magical beasts, that are central to the cuisine?

#### Spices & Flavor Profiles
<!-- path: culinary.staple_ingredients_flavors.spices_flavor_profiles | type: text -->

Questions:

- What spices are common?Is the food generally plain, heavily spiced, sweet, savory, or something else entirely?

## Signature Dishes & Meals
<!-- section: culinary.signature_dishes_meals -->

#### Common Meals
<!-- path: culinary.signature_dishes_meals.common_meals | type: text -->

Questions:

- What does a typical daily meal consist of for different social classes?
- What is a pauper's meal versus a merchant's meal versus a noble's meal?

#### Feast & Festival Foods
<!-- path: culinary.signature_dishes_meals.feast_festival_foods | type: text -->

Questions:

- What special dishes are prepared for celebrations, religious holidays, or state functions?

#### Street Food & Delicacies
<!-- path: culinary.signature_dishes_meals.street_food_delicacies | type: text -->

Questions:

- What foods are commonly sold in open-air markets or by street vendors?
- What is considered a rare or expensive delicacy?

## Culinary Practices & Etiquette
<!-- section: culinary.culinary_practices_etiquette -->

#### Preparation Methods
<!-- path: culinary.culinary_practices_etiquette.preparation_methods | type: text -->

Questions:

- How is food typically cooked?

Examples:

- Open fire
- Complex ovens
- Magical heating
- Alchemical processes
- Fermentation
- Eaten raw

#### Dining Etiquette
<!-- path: culinary.culinary_practices_etiquette.dining_etiquette | type: text -->

What utensils are used, if any?

Questions:

- Do people eat together in large communal groups or in private?
- Are there specific table manners or rituals associated with dining that would mark an outsider?

Examples:

- Forks
- Chopsticks
- Ritual daggers
- Hands

#### Food Preservation
<!-- path: culinary.culinary_practices_etiquette.food_preservation | type: text -->

How is food preserved for lean times or long journeys?

Examples:

- Salting
- Smoking
- Pickling
- Drying
- Magical stasis

## Beverages & Libations
<!-- section: culinary.beverages_libations -->

#### Common Beverages
<!-- path: culinary.beverages_libations.common_beverages | type: text -->

Questions:

- What are the common drinks?Is the water generally safe to drink, or must it be boiled or purified?

#### Alcoholic & Ritual Drinks
<!-- path: culinary.beverages_libations.alcoholic_ritual_drinks | type: text -->

Questions:

- What is the role of alcoholic beverages like wine, beer, or spirits in social life?
- Are there specific libations used in religious or magical ceremonies?

## Social & Cultural Significance
<!-- section: culinary.social_cultural_significance -->

#### Food & Social Status
<!-- path: culinary.social_cultural_significance.food_social_status | type: text -->

Questions:

- How does food and dining intersect with social status?
- Are certain ingredients or dishes reserved for the elite?

#### Religious Taboos & Rituals
<!-- path: culinary.social_cultural_significance.religious_taboos_rituals | type: text -->

Questions:

- Are there any foods that are forbidden by religious or cultural law ?
- Are meals preceded by prayers or other rituals?

Examples:

- Specific meats
- Mind-altering plants

#### Cultural Identity
<!-- path: culinary.social_cultural_significance.cultural_identity | type: text -->

Questions:

- How does the cuisine act as a source of cultural identity or pride?
- Is the sharing of a meal a significant act of hospitality, trust, or diplomacy?

## Mature Theme Integration & Exploration
<!-- section: culinary.mature_theme_integration_exploration | flag: shadow -->

#### Famine & Scarcity
<!-- path: culinary.mature_theme_integration_exploration.famine_scarcity | type: text -->

Questions:

- How does the culture react in times of famine?
- Does it lead to widespread desperation, violent hoarding, black markets for food, or even sanctioned cannibalism?

#### Gluttony & Decadence
<!-- path: culinary.mature_theme_integration_exploration.gluttony_decadence | type: text -->

Questions:

- Do the elite indulge in grotesque, wasteful feasts as a display of power while the lower classes starve?

#### Ritual & Taboo Meats
<!-- path: culinary.mature_theme_integration_exploration.ritual_taboo_meats | type: text -->

Questions:

- Does the cuisine involve ritual sacrifice?
- Is the consumption of sentient or monstrous flesh a taboo practice, a dark secret, or a source of forbidden power?

#### Poison & Politics
<!-- path: culinary.mature_theme_integration_exploration.poison_politics | type: text -->

Questions:

- How is food and drink used as a weapon in the world of politics and intrigue?
- Is poisoning a common fear or a practiced art?

## Narrative Hooks & Potential
<!-- section: culinary.narrative_hooks_potential -->

#### Inherent Conflicts
<!-- path: culinary.narrative_hooks_potential.inherent_conflicts | type: text -->

What conflicts can arise from this cuisine?

Examples:

- A trade war over a rare spice
- A mystery involving a poisoned noble
- A struggle for control of the last fertile lands

#### Narrative Hooks
<!-- path: culinary.narrative_hooks_potential.narrative_hooks | type: text -->

What might draw characters into this world?

Examples:

- A quest to find a rare ingredient for a life-saving meal
- A diplomatic mission revolving around a state dinner
- A high-stakes cooking competition with deadly consequences

## Media
<!-- block: media -->

- illustrations of signature dishes, unique ingredients, or a cultural dining scene

# Entertainment & Recreation
<!-- id: entertainment | category: Civilization & Society | kind: template | sig: ENT | sig_status: catalog | origin: source | domains: fiction, real-world, history, research -->

*Display name: The Mask & The Arena: An Entertainment & Recreation Codex*

Describes how a society spends leisure time: performance, sport, games, festivals and what they reveal about its values.

## Games & Sports
<!-- section: entertainment.games_sports -->

#### Popular Activities
<!-- path: entertainment.games_sports.popular_activities | type: text -->

Questions:

- What physical sports or tabletop games are common?

Examples:

- Jousting
- Archery tournaments
- Dice
- Cards

#### Cultural Value
<!-- path: entertainment.games_sports.cultural_value | type: text -->

Questions:

- Are these contests seen as honorable tests of skill, brutal blood sports, or simple pastimes?
- How do they reflect the culture's attitude toward violence and competition?

## Performance Arts
<!-- section: entertainment.performance_arts -->

#### Forms
<!-- path: entertainment.performance_arts.forms | type: text -->

Questions:

- What forms of theatre, music, and dance exist?
- Are there bards, minstrels, or acting troupes?

#### Accessibility
<!-- path: entertainment.performance_arts.accessibility | type: text -->

Questions:

- Is performance art reserved for the elite in grand theaters, or is it a common form of street entertainment?

## Social Gatherings
<!-- section: entertainment.social_gatherings -->

#### Social Gatherings
<!-- path: entertainment.social_gatherings.social_gatherings | type: text -->

Questions:

- What are the major festivals and holidays?
- What activities are common in taverns or public houses?

## Illicit Entertainment
<!-- section: entertainment.illicit_entertainment -->

#### Illicit Entertainment
<!-- path: entertainment.illicit_entertainment.illicit_entertainment | type: text -->

Questions:

- What forms of recreation are illegal or operate in the shadows?

## Mature Theme Integration
<!-- section: entertainment.mature_theme_integration | flag: shadow -->

#### Mature Theme Integration
<!-- path: entertainment.mature_theme_integration.mature_theme_integration | type: text | flag: shadow -->

Questions:

- How are blood sports and gladiatorial combat used as tools of social control or entertainment?
- How does gambling addiction affect individuals and families?
- Does the performance industry rely on the exploitation of its artists?

## Narrative Hooks & Potential
<!-- section: entertainment.narrative_hooks_potential -->

#### Inherent Conflicts
<!-- path: entertainment.narrative_hooks_potential.inherent_conflicts | type: text -->

What conflicts can arise from the world of entertainment?

Examples:

- A high-stakes tournament with deadly political consequences
- A moral crusade to shut down illegal fighting pits
- A celebrated playwright whose work contains subversive secrets

#### Narrative Hooks
<!-- path: entertainment.narrative_hooks_potential.narrative_hooks | type: text -->

How might characters be drawn into this world?

Examples:

- A character must compete in a gladiatorial arena to win freedom or fortune
- A party is hired to investigate a cheating scandal at a high-stakes card game
- A quest to rescue a famed singer from an exploitative patron

## Media
<!-- block: media -->

- an illustration of a popular sport in action, a grand theatre, or a shadowy gambling den

# Fashion & Adornment
<!-- id: fashion | category: Civilization & Society | kind: template | sig: FAS | sig_status: catalog | origin: source | domains: fiction, real-world, history, research -->

*Display name: The Weaver's Garb: A Fashion & Adornment Codex*

Describes clothing and adornment: styles, materials, status markers, regulations and symbolism.

## Materials & Production
<!-- section: fashion.materials_production -->

#### Textiles & Resources
<!-- path: fashion.materials_production.textiles_resources | type: text -->

Questions:

- What materials are used for clothing ?
- How do the climate and economy affect the availability and cost of these materials?

Examples:

- Wool
- Cotton
- Leather
- Silk
- Spider-silk
- Magically-derived fabrics like fire-retardant salamander hide or ever-clean shimmerweave

#### Craftsmanship & Industry
<!-- path: fashion.materials_production.craftsmanship_industry | type: text -->

Questions:

- How are garments produced?
- Is it a home-based craft, an industry with specialized guilds, or magically conjured?

## Styles & Silhouettes
<!-- section: fashion.styles_silhouettes -->

#### Garment Types
<!-- path: fashion.styles_silhouettes.garment_types | type: text -->

Describe the common styles of dress for different genders, professions, and social classes.

Questions:

- Is the clothing loose and flowing, or tailored and restrictive?

#### Influence of Environment
<!-- path: fashion.styles_silhouettes.influence_of_environment | type: text -->

Questions:

- How do the climate and daily activities shape fashion choices ?

Examples:

- Practical gear for cold climates
- Light fabrics for deserts
- Specialized attire for spellcasting or labor

#### Adornments & Accessories
<!-- path: fashion.styles_silhouettes.adornments_accessories | type: text -->

Questions:

- What jewelry, headwear, footwear, or other accessories are common?
- Do they have practical or purely symbolic purposes?

## Symbolism & Social Significance
<!-- section: fashion.symbolism_social_significance -->

#### Status Indicators
<!-- path: fashion.symbolism_social_significance.status_indicators | type: text -->

How does clothing signify wealth, rank, marital status, or military affiliation?

Examples:

- Specific colors
- Materials
- Badges

#### Cultural & Religious Expression
<!-- path: fashion.symbolism_social_significance.cultural_religious_expression | type: text -->

Questions:

- Are certain colors, patterns, or symbols reserved for specific groups, families, or religious ceremonies?

#### Social Taboos
<!-- path: fashion.symbolism_social_significance.social_taboos | type: text -->

What are the cultural taboos regarding dress?

Examples:

- Rules of modesty
- Exposure of certain body parts
- Wearing the colors of a rival faction

## Mature Theme Integration & Exploration
<!-- section: fashion.mature_theme_integration_exploration | flag: shadow -->

#### Enforcement of Social Hierarchies
<!-- path: fashion.mature_theme_integration_exploration.enforcement_of_social_hierarchies | type: text -->

Questions:

- Does fashion enforce oppressive gender roles or class divisions?
- Is specific clothing used to brand or identify slaves, prisoners, or outcasts?

#### The Cost of Luxury
<!-- path: fashion.mature_theme_integration_exploration.the_cost_of_luxury | type: text -->

Questions:

- Are certain luxurious materials acquired through violent, unethical, or exploitative means, such as poaching, dangerous labor, or conquest?

Examples:

- Rare furs
- Exotic silks
- Specific dyes

#### Seduction & Control
<!-- path: fashion.mature_theme_integration_exploration.seduction_control | type: text -->

Questions:

- How is clothing used as a tool for seduction, power plays, or control within social and sexual dynamics?

## Narrative Hooks & Potential
<!-- section: fashion.narrative_hooks_potential -->

#### Inherent Conflicts
<!-- path: fashion.narrative_hooks_potential.inherent_conflicts | type: text -->

What conflicts can arise from fashion?

Examples:

- A trade war over rare textile resources
- A social scandal caused by a taboo choice of dress
- The rise of a new style that challenges the old guard

#### Narrative Hooks
<!-- path: fashion.narrative_hooks_potential.narrative_hooks | type: text -->

What might draw characters into this world?

Examples:

- A quest to acquire a rare material for a royal garment
- A mystery where a piece of clothing is a key clue
- A character using a disguise to infiltrate a high-society event

## Media
<!-- block: media -->

- fashion sketches, illustrations of specific garments, or mood boards for different cultural styles

# Language
<!-- id: language | category: Civilization & Society | kind: template | sig: LAN | sig_status: source | origin: source | domains: fiction, real-world, history, research -->

*Display name: The Lexicon Weaver's Guide: A Language Creation Template*

Describes a language: sounds, writing, grammar, vocabulary, dialects, history and social use.

## Language Identification & Overview
<!-- section: language.language_identification_overview -->

### Language Name & Designations
<!-- subsection: language.language_identification_overview.language_name_designations -->

#### Formal Name
<!-- path: language.language_identification_overview.language_name_designations.formal_name | type: text -->

Examples:

- An elder sapient species
- An insectoid species
- A forest-dwelling sapient species
- A named world
- Common Tongue

#### Common Names/Nicknames
<!-- path: language.language_identification_overview.language_name_designations.common_names_nicknames | type: text -->

Examples:

- Elvish
- Deep Speech
- Trade Cant

#### Associated Race(s) / Culture(s)
<!-- path: language.language_identification_overview.language_name_designations.associated_races_cultures | type: text -->

File.

#### Status
<!-- path: language.language_identification_overview.language_name_designations.status | type: text -->

Examples:

- Living
- Ancient
- Dead
- Revived
- Secret
- Universal

#### Approximate Number of Speakers
<!-- path: language.language_identification_overview.language_name_designations.approximate_number_of_speakers | type: text -->

#### Geographical Distribution
<!-- path: language.language_identification_overview.language_name_designations.geographical_distribution | type: text -->

Link to relevant File entries.

### Type & Classification
<!-- subsection: language.language_identification_overview.type_classification -->

#### Linguistic Family
<!-- path: language.language_identification_overview.type_classification.linguistic_family | type: text -->

Examples:

- Does it belong to a broader family
- Is it an isolate?

#### Typology
<!-- path: language.language_identification_overview.type_classification.typology | type: text -->

Examples:

- Agglutinative
- Fusional
- Isolating
- Polysynthetic

#### Sound System Characteristics
<!-- path: language.language_identification_overview.type_classification.sound_system_characteristics | type: text -->

Examples:

- Vowel-rich
- Consonant-heavy
- Tonal
- Clicks present
- Guttural

## The Sounds of the Language
<!-- section: language.the_sounds_of_the_language -->

### Consonants
<!-- subsection: language.the_sounds_of_the_language.consonants -->

#### Inventory
<!-- path: language.the_sounds_of_the_language.consonants.inventory | type: list -->

List or describe the unique consonant sounds, including any that don't exist in common languages, like clicks, glottal stops, specific fricatives.

#### Allophony
<!-- path: language.the_sounds_of_the_language.consonants.allophony | type: text -->

Questions:

- How do sounds change based on their position in a word?

#### Phonotactics
<!-- path: language.the_sounds_of_the_language.consonants.phonotactics | type: text -->

Questions:

- What combinations of consonants are allowed/forbidden?

### Vowels
<!-- subsection: language.the_sounds_of_the_language.vowels -->

#### Inventory
<!-- path: language.the_sounds_of_the_language.vowels.inventory_2 | type: list -->

List or describe the unique vowel sounds.

#### Vowel Harmony
<!-- path: language.the_sounds_of_the_language.vowels.vowel_harmony | type: text -->

Questions:

- Do vowels in a word need to match in some way?

#### Diphthongs/Triphthongs
<!-- path: language.the_sounds_of_the_language.vowels.diphthongs_triphthongs | type: text -->

### Suprasegmentals
<!-- subsection: language.the_sounds_of_the_language.suprasegmentals -->

#### Stress/Accent
<!-- path: language.the_sounds_of_the_language.suprasegmentals.stress_accent | type: text -->

Questions:

- Is stress fixed, or does it vary?

Examples:

- Always on the first syllable

#### Tone
<!-- path: language.the_sounds_of_the_language.suprasegmentals.tone | type: text -->

If so, describe tones.

Questions:

- Is it a tonal language where pitch changes meaning?

#### Intonation
<!-- path: language.the_sounds_of_the_language.suprasegmentals.intonation | type: text -->

Questions:

- How does sentence-level pitch convey emotion or grammar?

### Phonological Rules & Sound Changes
<!-- subsection: language.the_sounds_of_the_language.phonological_rules_sound_changes -->

#### Assimilation/Dissimilation
<!-- path: language.the_sounds_of_the_language.phonological_rules_sound_changes.assimilation_dissimilation | type: text -->

Questions:

- How do sounds influence neighboring sounds?

#### Reduction/Elision
<!-- path: language.the_sounds_of_the_language.phonological_rules_sound_changes.reduction_elision | type: text -->

Questions:

- Are sounds dropped in certain contexts?

## The Building Blocks of Meaning
<!-- section: language.the_building_blocks_of_meaning -->

#### Other Parts of Speech
<!-- path: language.the_building_blocks_of_meaning.other_parts_of_speech | type: text -->

Conjunctions, prepositions/postpositions, articles, particles, interjections.

### Word Structure
<!-- subsection: language.the_building_blocks_of_meaning.word_structure -->

#### Roots, Stems, Affixes
<!-- path: language.the_building_blocks_of_meaning.word_structure.roots_stems_affixes | type: text -->

Questions:

- How are words formed from basic units?

#### Compounding
<!-- path: language.the_building_blocks_of_meaning.word_structure.compounding | type: text -->

Questions:

- Is it common to combine words to form new ones?

### Nouns
<!-- subsection: language.the_building_blocks_of_meaning.nouns -->

#### Cases
<!-- path: language.the_building_blocks_of_meaning.nouns.cases | type: text -->

Questions:

- Does it have nominative, accusative, genitive, etc.?

#### Number
<!-- path: language.the_building_blocks_of_meaning.nouns.number | type: text -->

Questions:

- Singular, plural, dual, trial?

#### Gender/Class
<!-- path: language.the_building_blocks_of_meaning.nouns.gender_class | type: text -->

Questions:

- Grammatical gender, noun classes?

#### Animacy
<!-- path: language.the_building_blocks_of_meaning.nouns.animacy | type: text -->

Questions:

- Does it distinguish between animate and inanimate nouns?

### Verbs
<!-- subsection: language.the_building_blocks_of_meaning.verbs -->

#### Tense, Aspect, Mood
<!-- path: language.the_building_blocks_of_meaning.verbs.tense_aspect_mood | type: text -->

Questions:

- How are these expressed?

#### Conjugation
<!-- path: language.the_building_blocks_of_meaning.verbs.conjugation | type: text -->

Questions:

- How do verbs change based on subject, tense, etc.?

#### Voice
<!-- path: language.the_building_blocks_of_meaning.verbs.voice | type: text -->

Questions:

- Active, passive, middle?

#### Valency
<!-- path: language.the_building_blocks_of_meaning.verbs.valency | type: text -->

Questions:

- How does it handle intransitive, transitive, ditransitive verbs?

### Adjectives & Adverbs
<!-- subsection: language.the_building_blocks_of_meaning.adjectives_adverbs -->

#### Agreement
<!-- path: language.the_building_blocks_of_meaning.adjectives_adverbs.agreement | type: text -->

Questions:

- Do adjectives agree with nouns?

#### Derivation
<!-- path: language.the_building_blocks_of_meaning.adjectives_adverbs.derivation | type: text -->

Questions:

- How are adverbs formed from adjectives, or vice versa?

### Pronouns
<!-- subsection: language.the_building_blocks_of_meaning.pronouns -->

#### Person, Number, Gender, Case
<!-- path: language.the_building_blocks_of_meaning.pronouns.person_number_gender_case | type: text -->

#### Clusivity (Inclusive/Exclusive "We")
<!-- path: language.the_building_blocks_of_meaning.pronouns.clusivity_inclusive_exclusive_we | type: text -->

Questions:

- Does it distinguish?

#### Honorifics/Politeness Levels
<!-- path: language.the_building_blocks_of_meaning.pronouns.honorifics_politeness_levels | type: text -->

## Sentence Structure
<!-- section: language.sentence_structure -->

#### Negation
<!-- path: language.sentence_structure.negation | type: text -->

Questions:

- How are sentences made negative?

#### Questions
<!-- path: language.sentence_structure.questions | type: text -->

Questions:

- How are questions formed?

### Word Order
<!-- subsection: language.sentence_structure.word_order -->

#### Basic Sentence Order (SVO, SOV, VSO, etc.)
<!-- path: language.sentence_structure.word_order.basic_sentence_order_svo_sov_vso_etc | type: text -->

#### Exceptions/Variations
<!-- path: language.sentence_structure.word_order.exceptions_variations | type: text -->

Questions:

- When does word order change?

### Clause Structure
<!-- subsection: language.sentence_structure.clause_structure -->

#### Subordinate/Independent Clauses
<!-- path: language.sentence_structure.clause_structure.subordinate_independent_clauses | type: text -->

#### Relative Clauses
<!-- path: language.sentence_structure.clause_structure.relative_clauses | type: text -->

## Meaning and Vocabulary
<!-- section: language.meaning_and_vocabulary -->

#### Core Vocabulary & Unique Concepts
<!-- path: language.meaning_and_vocabulary.core_vocabulary_unique_concepts | type: text -->

Questions:

- What words exist in this language that have no direct translation to common tongues?
- What concepts are particularly important or nuanced in this culture, reflected in their vocabulary?

Examples:

- Multiple words for different types of snow
- Specific terms for familial bonds
- Concepts of honor
- Death
- Suffering

#### Euphemisms & Taboo Language
<!-- path: language.meaning_and_vocabulary.euphemisms_taboo_language | type: text -->

Questions:

- What subjects are spoken about indirectly?
- What words are considered forbidden or highly offensive?

#### Slang & Dialects
<!-- path: language.meaning_and_vocabulary.slang_dialects | type: text -->

Questions:

- Are there regional dialects or social registers ?

Examples:

- Formal vs. informal speech
- Slang for specific groups

### Figurative Language
<!-- subsection: language.meaning_and_vocabulary.figurative_language -->

#### Metaphors, Similes, Idioms
<!-- path: language.meaning_and_vocabulary.figurative_language.metaphors_similes_idioms | type: text -->

Provide examples unique to the language.

#### Proverbs, Sayings, Curses
<!-- path: language.meaning_and_vocabulary.figurative_language.proverbs_sayings_curses | type: text -->

#### Poetic Devices
<!-- path: language.meaning_and_vocabulary.figurative_language.poetic_devices | type: text -->

Rhyme, meter, alliteration, assonance.

## The Written Form
<!-- section: language.the_written_form -->

#### Punctuation & Capitalization
<!-- path: language.the_written_form.punctuation_capitalization | type: text -->

#### Unique Features
<!-- path: language.the_written_form.unique_features | type: text -->

Examples:

- Ligatures
- Diacritics
- Characters with multiple readings

### Writing System
<!-- subsection: language.the_written_form.writing_system -->

#### Type
<!-- path: language.the_written_form.writing_system.type | type: text -->

Examples:

- Alphabetic
- Abjad
- Abugida
- Syllabary
- Logographic

#### Direction
<!-- path: language.the_written_form.writing_system.direction | type: text -->

Left-to-right, right-to-left, top-to-bottom.

#### Appearance
<!-- path: language.the_written_form.writing_system.appearance | type: text -->

Describe the aesthetic of the script – angular, flowing, runic, pictographic.

## History & Evolution of the Language
<!-- section: language.history_evolution_of_the_language -->

#### Origin Story
<!-- path: language.history_evolution_of_the_language.origin_story | type: text -->

Examples:

- Developed naturally
- Divinely gifted
- Created by a specific entity
- Influenced by contact with other languages

#### Major Periods of Change
<!-- path: language.history_evolution_of_the_language.major_periods_of_change | type: text -->

Examples:

- Old Language
- Middle Language
- Modern Language – and what caused the shifts

#### Influence from/on Other Languages
<!-- path: language.history_evolution_of_the_language.influence_from_on_other_languages | type: text -->

Questions:

- Are there loanwords?
- Did it heavily influence a creole?

#### Historical Texts/Literature
<!-- path: language.history_evolution_of_the_language.historical_texts_literature | type: text -->

Questions:

- What are the most significant ancient texts or literary works in this language?

## Societal & Cultural Impact
<!-- section: language.societal_cultural_impact -->

#### Social Hierarchies & Power Dynamics
<!-- path: language.societal_cultural_impact.social_hierarchies_power_dynamics | type: text -->

Questions:

- Does the language possess features that reinforce or reflect social status ?
- How is language used to exert control, demean, or elevate others?

Examples:

- Complex honorifics
- Different registers for nobility vs. commoners
- Specific vocabulary used only by certain castes

#### Expression of Sexuality & Intimacy
<!-- path: language.societal_cultural_impact.expression_of_sexuality_intimacy | type: text -->

Questions:

- How does the language allow for the expression of romantic love, carnal desire, or specific sexual acts/identities?
- Are there subtle metaphors, explicit terms, or a rich vocabulary for these concepts?
- Are certain terms for relationships or intimacy considered taboo, sacred, or purely functional?

#### Portrayal of Violence, Suffering & Trauma
<!-- path: language.societal_cultural_impact.portrayal_of_violence_suffering_trauma | type: text -->

Questions:

- What specific vocabulary or linguistic constructs exist to describe various forms of violence, pain, loss, or psychological trauma?
- Is there a rich lexicon for different types of suffering, or is it often glossed over?
- How does the language allow for the expression of rage, grief, fear, or despair?

#### Legal & Philosophical Concepts
<!-- path: language.societal_cultural_impact.legal_philosophical_concepts | type: text -->

Questions:

- How does the language articulate concepts of justice, law, rights, freedom, sin, morality, and the consequences of actions?
- Are there nuances that reflect the culture's unique ethical framework?

#### Ritual & Sacred Language
<!-- path: language.societal_cultural_impact.ritual_sacred_language | type: text -->

Questions:

- Are there specific registers or archaic forms of the language used for religious rituals, magical incantations, or sacred texts?
- Are there forbidden words or phrases?

#### Propaganda & Manipulation
<!-- path: language.societal_cultural_impact.propaganda_manipulation | type: text -->

Questions:

- How can the language be subtly or overtly manipulated for political propaganda, persuasion, or deception?
- Are there specific rhetorical devices used to sway public opinion or control narratives?

## Narrative Hooks & Potential
<!-- section: language.narrative_hooks_potential -->

#### Linguistic Challenges
<!-- path: language.narrative_hooks_potential.linguistic_challenges | type: text -->

Examples:

- A lost dialect key to an ancient secret
- A magical spell requiring precise pronunciation
- A language barrier leading to misunderstanding or conflict

#### Cultural Insight
<!-- path: language.narrative_hooks_potential.cultural_insight | type: text -->

Examples:

- Discovering a unique word reveals a hidden

# Artistic Expression
<!-- id: art | category: Civilization & Society | kind: template | sig: ART | sig_status: catalog | origin: source | domains: fiction, real-world, history, research -->

*Display name: The Muse's Veil: An Artistic Expression Codex*

Describes an art form or artistic tradition: media, techniques, themes, artists, patronage and social impact.

## Art Form / Movement / Work Identification
<!-- section: art.art_form_movement_work_identification -->

#### Name/Title
<!-- path: art.art_form_movement_work_identification.name_title | type: text -->

Examples:

- A set of mourning songs of
- Light sculptures
- A cycle of betrayal songs
- A body-art tradition
- The Satirical Puppet Shows

#### Primary Medium/Discipline
<!-- path: art.art_form_movement_work_identification.primary_medium_discipline | type: text -->

Examples:

- Music (specify genre, common instrumentation, vocal styles)
- Visual Art (painting, sculpture, mosaic, carving, calligraphy)
- Literature (poetry, epic sagas, dramatic plays, philosophical treatises, forbidden texts)
- Performance Art (theatre, dance, opera, ritualistic performance, shadow puppetry)
- Architecture (styles, symbolic structures)
- Body Art (tattooing, scarification, ritualistic painting, magical sigil-weaving on flesh)
- Craft (textiles, ceramics, metalwork imbued with artistic or symbolic intent)
- Digital/Magical/Illusory Art Forms

#### Originating Culture/Civilization & Era
<!-- path: art.art_form_movement_work_identification.originating_culture_civilization_era | type: text -->

Link to relevant Civilization, Crucible of Culture, or Historical Era templates.

#### Known Creators / Key Figures / Schools of Thought
<!-- path: art.art_form_movement_work_identification.known_creators_key_figures_schools_of | type: text -->

Questions:

- Are there renowned individual artists, influential schools or guilds, anonymous folk traditions, or divinely inspired (or cursed) creators associated with this art?

#### Rarity & Accessibility
<!-- path: art.art_form_movement_work_identification.rarity_accessibility | type: text -->

Questions:

- Is this art form commonplace, exclusive to elites or specific social strata, a lost art being rediscovered, actively suppressed, or perhaps dangerously arcane?

## Aesthetics, Style & Technique
<!-- section: art.aesthetics_style_technique -->

#### Dominant Visual / Auditory / Kinetic Characteristics
<!-- path: art.aesthetics_style_technique.dominant_visual_auditory_kinetic | type: text -->

Describe its defining style.

Examples:

- For visual art: realism
- Abstraction
- Brutalism
- Symbolism
- Impressionism
- Use of color
- Light/shadow
- Scale
- Perspective. For music: melodic
- Dissonant
- Rhythmic complexity
- Common scales/modes. For performance: naturalistic
- Stylized
- Choreographed
- Improvisational
- Minimalist
- Opulent

#### Materials & Tools Used
<!-- path: art.aesthetics_style_technique.materials_tools_used | type: text -->

Questions:

- What materials give it its unique texture, form, or quality?
- Are they mundane (wood, stone, common pigments), rare (star-metal, dragonbone, specific magical woods), or perhaps ethically dubious or supernaturally potent ?

Examples:

- Bone
- Blood-ink
- Soul-infused gems
- Living shadow

#### Signature Techniques or Processes
<!-- path: art.aesthetics_style_technique.signature_techniques_or_processes | type: text -->

Questions:

- What makes its creation unique, difficult, or imbued with special meaning?
- Does it require years of training, specific rituals, magical assistance, or dangerous components?

#### Sensory Experience Evoked
<!-- path: art.aesthetics_style_technique.sensory_experience_evoked | type: text -->

Questions:

- What does it make the observer, listener, or participant feel on a visceral level – awe, dread, tranquility, arousal, discomfort, confusion, ecstasy, sorrow?

## Themes, Subject Matter & Symbolism
<!-- section: art.themes_subject_matter_symbolism -->

#### Common or Central Themes Explored
<!-- path: art.themes_subject_matter_symbolism.common_or_central_themes_explored | type: text -->

Examples:

- Divinity and the profane
- Mortality and the eternal
- War and its aftermath
- Love in its myriad forms (pure, obsessive, tragic, forbidden)
- Nature's beauty and cruelty
- Social order and rebellion
- Chaos and reason
- The grotesque and the sublime
- Psychological states
- Historical reverence or revisionism

#### Typical Subject Matter Depicted/Narrated
<!-- path: art.themes_subject_matter_symbolism.typical_subject_matter_depicted_narrated | type: text -->

Specific myths, historical figures, legendary events, societal struggles, personal confessions, religious tenets, forbidden desires, or abstract concepts.

#### Key Symbols & Their Meanings (Overt & Covert)
<!-- path: art.themes_subject_matter_symbolism.key_symbols_their_meanings_overt_covert | type: text -->

Questions:

- What recurring motifs, figures, colors, or abstract symbols are used?
- What do they represent within the cultural and thematic context of the art?
- Are there meanings known only to initiates or the subversive?

#### Subtext & Hidden Messages
<!-- path: art.themes_subject_matter_symbolism.subtext_hidden_messages | type: text -->

Questions:

- Are there layers of meaning not immediately apparent?
- Does the art subtly critique power, express forbidden desires, convey heretical ideas, or encode secret knowledge?

## Purpose, Function & Societal Role
<!-- section: art.purpose_function_societal_role -->

#### Intended Purpose(s)
<!-- path: art.purpose_function_societal_role.intended_purposes | type: text -->

Examples:

- Religious devotion/worship
- Political propaganda or legitimation
- Commemoration of events
- Social commentary/critique
- Rebellion
- Entertainment (public or private)
- Personal expression
- Magical ritual/warding
- Healing
- Historical record-keeping
- Status display
- Seduction
- Intimidation

#### Social Function
<!-- path: art.purpose_function_societal_role.social_function | type: text -->

Questions:

- How does this art reinforce societal norms, or does it challenge and subvert them?
- Does it serve to unite a people, or highlight divisions?
- Is it a tool of the powerful, or a voice for the marginalized?

#### Context of Creation & Consumption/Performance
<!-- path: art.purpose_function_societal_role.context_of_creation_consumption | type: text -->

Where is this art typically created, displayed, performed, or experienced?

Examples:

- Sacred temples
- Opulent courts
- Public squares
- Hidden dens of vice
- Private boudoirs
- Battlefields
- Academic institutions

#### Intended Audience & Actual Reception
<!-- path: art.purpose_function_societal_role.intended_audience_actual_reception | type: text -->

Questions:

- Who is meant to experience this art?
- How is it generally received by different segments of society – with reverence, popular acclaim, passionate debate, outrage, censorship, indifference, fear, or secret fascination?

## The Artist & The Act of Creation
<!-- section: art.the_artist_the_act_of_creation -->

#### Status & Role of the Artist/Performer in Society
<!-- path: art.the_artist_the_act_of_creation.status_role_of_the_artist_performer_in | type: text -->

Examples:

- Revered master
- Humble artisan
- Dangerous subversive
- Divinely inspired conduit
- Cursed individual
- State-sanctioned propagandist
- Independent visionary
- Entertainer of low repute

#### Process of Creation
<!-- path: art.the_artist_the_act_of_creation.process_of_creation | type: text -->

Questions:

- Is it a solitary act, a collaborative effort?
- Does the creation process involve specific rituals, trance states, extreme physical or emotional discipline, divine/demonic inspiration, the use of psychoactive substances, or adherence to rigid traditional forms?

#### Patronage & Economic Support
<!-- path: art.the_artist_the_act_of_creation.patronage_economic_support | type: text -->

Who funds or supports the arts?

Questions:

- How does this patronage (or lack thereof) influence the content, style, and themes of the art?

Examples:

- The state
- Religious institutions
- Wealthy private patrons
- Merchant guilds
- The common folk through markets or performances

## Mature Theme Integration & Exploration
<!-- section: art.mature_theme_integration_exploration | flag: shadow -->

#### Depiction/Exploration of Sexuality, Desire & Intimacy
<!-- path: art.mature_theme_integration_exploration.depiction_exploration_of_sexuality | type: text -->

Questions:

- Does the art portray eroticism, romantic love, carnal lust, sexual power dynamics, fertility, or specific sexual acts/identities?
- Is its approach explicit, symbolic, celebratory, cautionary, or transgressive?

#### Representation of Power, Oppression & Control
<!-- path: art.mature_theme_integration_exploration.representation_of_power_oppression | type: text -->

Questions:

- Does it glorify rulers and systems of power, or does it expose tyranny, depict the suffering of the oppressed, or subtly critique societal injustices?
- Does it serve as a tool for maintaining control or inspiring rebellion?

Examples:

- Awe-inspiring architecture of dominance

#### Engagement with Trauma, Violence, Death & The Grotesque
<!-- path: art.mature_theme_integration_exploration.engagement_with_trauma_violence_death | type: text -->

Questions:

- How are themes of suffering, loss, war, sacrifice, murder, physical decay, or the grotesque portrayed?
- Is the depiction realistic, stylized, cathartic, fetishized, or exploitative?

#### Challenging Taboos & Social Norms
<!-- path: art.mature_theme_integration_exploration.challenging_taboos_social_norms | type: text -->

Questions:

- Does the art deliberately transgress sexual, religious, political, or ethical boundaries established within the culture?
- What are the consequences for the artist and the art itself?

#### Use in Rituals or Practices with Mature Elements
<!-- path: art.mature_theme_integration_exploration.use_in_rituals_or_practices_with_mature | type: text | flag: shadow -->

Questions:

- Is the art itself integral to rituals involving pain, pleasure, psychoactive substances, sacrifice, sexual acts, or communion with powerful or morally ambiguous entities?

Examples:

- A specific song
- Dance
- Idol
- Painting

#### Censorship, Forbidden Art & Underground Expression
<!-- path: art.mature_theme_integration_exploration.censorship_forbidden_art_underground | type: text -->

Questions:

- What kinds of artistic expression are suppressed, banned, or destroyed by authorities (state, religious, or societal)?
- Why?
- What are the risks for artists who create such "forbidden art"?
- Does a clandestine art scene or black market for such works exist?

#### Art as a Reflection or Catalyst of Decadence or Corruption
<!-- path: art.mature_theme_integration_exploration.art_as_a_reflection_or_catalyst_of | type: text -->

Questions:

- Does the prevailing art of an era or place reflect a society's moral decay, obsession with hedonism, exploitation, or the dark underbelly of its power structures?
- Can art itself be a corrupting influence?

## Influence & Legacy
<!-- section: art.influence_legacy -->

#### Impact on Subsequent Art & Culture
<!-- path: art.influence_legacy.impact_on_subsequent_art_culture | type: text -->

Questions:

- Has this art form, movement, or specific work inspired new styles, techniques, or thematic explorations by other artists?
- Has it become foundational to the culture?

#### Historical Significance
<!-- path: art.influence_legacy.historical_significance | type: text -->

Questions:

- Has it marked a turning point in artistic or cultural history?
- Did it capture the zeitgeist of a particular era, serve as a rallying point for a cause, or accurately commemorate (or deliberately misrepresent) major historical events?

#### Preservation & Loss
<!-- path: art.influence_legacy.preservation_loss | type: text -->

Questions:

- How well is this art form or specific works preserved?
- Are there lost masterpieces, forgotten techniques, or traditions on the verge of extinction?

## Notable Examples or Masterpieces
<!-- section: art.notable_examples_or_masterpieces -->

#### Notable Examples or Masterpieces
<!-- path: art.notable_examples_or_masterpieces.notable_examples_or_masterpieces | type: list -->

Questions:

- List or describe 2-3 seminal works that exemplify this art, perhaps noting their specific thematic weight or controversial aspects.

## Visual/Auditory References
<!-- section: art.visual_auditory_references -->

#### Visual/Auditory References
<!-- path: art.visual_auditory_references.visual_auditory_references | type: text -->

Questions:

- *.

# Faith Overview
<!-- id: faith-overview | category: Faith & Belief | kind: template | sig: FTO | sig_status: proposed | origin: source | domains: fiction, real-world, history -->

*Display name: Faith & Pantheon Overview*

Summarizes a belief system, its deities and other spiritual entities at a high level, linking to detailed entries.

## The Faith Overview
<!-- section: faith-overview.the_faith_overview -->

This section offers a summary of the foundational beliefs, practices, and societal role of a specific religion within the setting.

### Basic Information
<!-- subsection: faith-overview.the_faith_overview.basic_information -->

#### Faith Name
<!-- path: faith-overview.the_faith_overview.basic_information.faith_name | type: text -->

Examples:

- A pilgrimage route
- A secretive cult
- A blood-sealed treaty

#### Type of Religion
<!-- path: faith-overview.the_faith_overview.basic_information.type_of_religion | type: text -->

Examples:

- Monotheistic
- Polytheistic
- Animistic
- Ancestor Worship
- Philosophy-as-Religion
- Mystical Order
- Forbidden Cult

#### Origin & Founding
<!-- path: faith-overview.the_faith_overview.basic_information.origin_founding | type: text -->

Examples:

- Divine revelation
- Philosophical movement
- Historical event
- Charismatic leader

#### Prevalence
<!-- path: faith-overview.the_faith_overview.basic_information.prevalence | type: text -->

Examples:

- Dominant state religion
- Minority faith
- Underground movement
- Dying tradition

#### Overall Impression
<!-- path: faith-overview.the_faith_overview.basic_information.overall_impression | type: text -->

Examples:

- Benevolent
- Oppressive
- Mysterious
- Pragmatic
- Fanatical

### Core Beliefs & Practices
<!-- subsection: faith-overview.the_faith_overview.core_beliefs_practices -->

#### Central Tenets/Dogma
<!-- path: faith-overview.the_faith_overview.core_beliefs_practices.central_tenets_dogma | type: text -->

Questions:

- What are the undeniable truths or core principles of this faith?

#### Moral Code & Ethics
<!-- path: faith-overview.the_faith_overview.core_beliefs_practices.moral_code_ethics | type: text -->

Questions:

- What behaviors are encouraged or forbidden?
- How does it define good and evil?

#### Key Rituals/Ceremonies
<!-- path: faith-overview.the_faith_overview.core_beliefs_practices.key_rituals_ceremonies | type: list -->

Questions:

- What are the most important religious observances?

Examples:

- Daily prayers
- Seasonal festivals
- Rites of passage
- Sacrifices

#### Sacred Texts/Lore
<!-- path: faith-overview.the_faith_overview.core_beliefs_practices.sacred_texts_lore | type: text -->

Questions:

- Are there holy books, oral traditions, or foundational myths?

#### Conversion/Recruitment
<!-- path: faith-overview.the_faith_overview.core_beliefs_practices.conversion_recruitment | type: text -->

Questions:

- How does one join or leave this faith?

### Social & Political Role
<!-- subsection: faith-overview.the_faith_overview.social_political_role -->

#### Relationship with Governance
<!-- path: faith-overview.the_faith_overview.social_political_role.relationship_with_governance | type: text -->

Questions:

- How does the faith interact with political power?

Examples:

- Theocracy
- Separate but influential
- Suppressed

#### Impact on Daily Life
<!-- path: faith-overview.the_faith_overview.social_political_role.impact_on_daily_life | type: text -->

Questions:

- How does the faith shape the lives of ordinary adherents?

Examples:

- Diet
- Dress
- Social interactions
- Work

#### Major Factions/Schisms
<!-- path: faith-overview.the_faith_overview.social_political_role.major_factions_schisms | type: list -->

Questions:

- Are there different sects or interpretations within the faith?

#### Common Stereotypes/Perceptions
<!-- path: faith-overview.the_faith_overview.social_political_role.common_stereotypes_perceptions | type: text -->

For more detailed information, refer to the Faith / Belief System template template.

Questions:

- How is this faith viewed by outsiders or those of other beliefs?

## Deities Overview
<!-- section: faith-overview.deities_overview -->

This section summarizes the primary divine beings worshipped or recognized by the faith.

### Basic Information
<!-- subsection: faith-overview.deities_overview.basic_information -->

#### Deity Name
<!-- path: faith-overview.deities_overview.basic_information.deity_name | type: text -->

Examples:

- A sun deity with an epithet
- A death deity with an epithet
- A spider-like deity epithet

#### Domain(s)/Portfolio
<!-- path: faith-overview.deities_overview.basic_information.domains_portfolio | type: text -->

Questions:

- What aspects of reality, concepts, or phenomena does this deity govern?

Examples:

- War
- Love
- Death
- Harvest
- Knowledge
- Storms

#### Gender/Appearance (Common Perception)
<!-- path: faith-overview.deities_overview.basic_information.gender_appearance_common_perception | type: text -->

Questions:

- How is the deity typically depicted or understood?

#### Alignment/Nature
<!-- path: faith-overview.deities_overview.basic_information.alignment_nature | type: text -->

Examples:

- Benevolent
- Cruel
- Indifferent
- Chaotic
- Lawful

#### Worship Status
<!-- path: faith-overview.deities_overview.basic_information.worship_status | type: text -->

Examples:

- Widely revered
- Feared
- Secretly worshipped
- Forgotten

### Key Characteristics & Lore
<!-- subsection: faith-overview.deities_overview.key_characteristics_lore -->

#### Origin Story
<!-- path: faith-overview.deities_overview.key_characteristics_lore.origin_story | type: text -->

Questions:

- How did this deity come into being?

#### Mythological Role
<!-- path: faith-overview.deities_overview.key_characteristics_lore.mythological_role | type: text -->

Questions:

- What significant actions or events are attributed to them in religious texts or legends?

#### Sacred Symbols/Creatures
<!-- path: faith-overview.deities_overview.key_characteristics_lore.sacred_symbols_creatures | type: text -->

Questions:

- What iconography or beings are associated with them?

#### Relationship with Other Deities
<!-- path: faith-overview.deities_overview.key_characteristics_lore.relationship_with_other_deities | type: text -->

Questions:

- How do they interact with other gods in the pantheon?

#### Blessings/Curses/Interventions
<!-- path: faith-overview.deities_overview.key_characteristics_lore.blessings_curses_interventions | type: text -->

For more detailed information, refer to the Deity template template.

Questions:

- How do they typically affect the mortal world?

## Entities Overview
<!-- section: faith-overview.entities_overview -->

This section focuses on significant supernatural or powerful beings that are not typically worshipped as deities but hold a crucial role in the faith's lore or practices.

### Basic Information
<!-- subsection: faith-overview.entities_overview.basic_information -->

#### Entity Name
<!-- path: faith-overview.entities_overview.basic_information.entity_name | type: text -->

Examples:

- An ancient forest spirit
- An underworld beast epithet
- A reclusive scholar

#### Type of Entity
<!-- path: faith-overview.entities_overview.basic_information.type_of_entity | type: text -->

Examples:

- Demigod
- Archdemon
- Angel
- Elemental Lord
- Ancient Spirit
- Primordial Beast
- Undead Overlord
- Cosmic Horror
- Celestial Guardian

#### Primary Association
<!-- path: faith-overview.entities_overview.basic_information.primary_association | type: text -->

Questions:

- To what concept, domain, or location is it tied?

#### Alignment/Nature
<!-- path: faith-overview.entities_overview.basic_information.alignment_nature_2 | type: text -->

Examples:

- Benign
- Malevolent
- Neutral
- Chaotic
- Lawful
- Predatory

#### Perceived Power Level
<!-- path: faith-overview.entities_overview.basic_information.perceived_power_level | type: text -->

Examples:

- Regional threat
- World-shaker
- Minor nuisance

### Key Characteristics & Interactions
<!-- subsection: faith-overview.entities_overview.key_characteristics_interactions -->

#### Origin Story
<!-- path: faith-overview.entities_overview.key_characteristics_interactions.origin_story_2 | type: text -->

Questions:

- How did this entity come into being?

#### Role in Lore/Myth
<!-- path: faith-overview.entities_overview.key_characteristics_interactions.role_in_lore_myth | type: text -->

Questions:

- What significant actions or influence does it have in the faith's stories?

#### Interaction with Mortals
<!-- path: faith-overview.entities_overview.key_characteristics_interactions.interaction_with_mortals | type: text -->

Questions:

- How does it typically interact with people?

Examples:

- Offers pacts
- Possesses
- Hunts
- Guides
- Tempts

#### Weaknesses/Vulnerabilities
<!-- path: faith-overview.entities_overview.key_characteristics_interactions.weaknesses_vulnerabilities | type: text -->

Questions:

- Are there known ways to defeat or ward it off?

#### Known Cults/Followers
<!-- path: faith-overview.entities_overview.key_characteristics_interactions.known_cults_followers | type: text -->

For more detailed information, refer to the Supernatural Entity template template.

Questions:

- Does it have dedicated worshippers or servants?

## Interconnections & Narrative Hooks
<!-- section: faith-overview.interconnections_narrative_hooks -->

This section highlights the relationships between these different religious components and their potential for narrative development.

#### Influence Across Categories
<!-- path: faith-overview.interconnections_narrative_hooks.influence_across_categories | type: text -->

Questions:

- How does a specific Faith's tenets shape the perceived nature of its Deities or the interactions with its Entities?
- How do the actions or domains of Deities inspire the core rituals or moral codes of a Faith?
- How do the presence or threat of certain Entities influence a Faith's practices or the way its Deities are understood?

#### Thematic Cohesion
<!-- path: faith-overview.interconnections_narrative_hooks.thematic_cohesion | type: text -->

Questions:

- What overarching themes (including Mature themes like fanaticism, corruption, redemption, sacrifice, abuse of power, or the darker aspects of belief) are woven through the various religious categories?
- How do the different elements reinforce or challenge these themes?

#### Story Potential
<!-- path: faith-overview.interconnections_narrative_hooks.adventure_story_potential | type: text -->

Questions:

- What kinds of narratives can be explored by delving into the interconnectedness of these religious elements ?
- How can the unique characteristics of each category inform character motivations, plot twists, or world-shaking revelations?

Examples:

- Uncovering a forgotten cult
- Seeking a divine blessing
- Battling a demonic entity
- Fulfilling a dark prophecy
- Exploring the moral compromises demanded by a faith

## Additional Notes
<!-- section: faith-overview.additional_notes -->

#### Additional Notes
<!-- path: faith-overview.additional_notes.additional_notes | type: text -->

Questions:

- This template is designed to be a starting point. Feel free to add or remove sections as needed for your specific world-building project.
- Remember to use the dedicated templates for deeper dives into each category.

# Faith / Belief System
<!-- id: faith | category: Faith & Belief | kind: template | sig: REL | sig_status: source | origin: source | domains: fiction, real-world, history -->

*Display name: Theology & Dogma: A Faith System Template*

Describes a religion or belief system in depth: cosmology, doctrine, practices, clergy, institutions, schisms and social role.

## Core Identity & Overview
<!-- section: faith.core_identity_overview -->

#### Type of Faith System
<!-- path: faith.core_identity_overview.type_of_faith_system | type: text -->

Questions:

- Is it an established religion, a burgeoning movement, a dying faith, or a hidden sect?

Examples:

- Monotheistic
- Polytheistic
- Animistic
- Pantheistic
- Ancestor Worship
- Philosophical/Ethical System (without deities)
- Mystical Order
- Nature Worship
- Demonolatry
- Spiritism
- Atheistic Philosophy
- Cult of Personality

#### Central Tenet(s) / Core Philosophy
<!-- path: faith.core_identity_overview.central_tenets_core_philosophy | type: text -->

What is the single most defining belief or principle of this faith?

Examples:

- All life is interconnected
- The cosmos is a divine machine
- Only through suffering can one find truth
- Power is the ultimate good
- Death is but a transition

### Faith Name & Designations
<!-- subsection: faith.core_identity_overview.faith_name_designations -->

#### Formal Name
<!-- path: faith.core_identity_overview.faith_name_designations.formal_name | type: text -->

Examples:

- An enlightenment sect
- A star-worshipping cult
- A peace treaty
- A nomadic philosophy

#### Common Names/Nicknames
<!-- path: faith.core_identity_overview.faith_name_designations.common_names_nicknames | type: text -->

Examples:

- The Illumination
- Star-Cult
- A philosophical sect
- A desert nomad people

#### Historical Names/Former Titles
<!-- path: faith.core_identity_overview.faith_name_designations.historical_names_former_titles | type: text -->

### Origin & Founding
<!-- subsection: faith.core_identity_overview.origin_founding -->

#### Founding Figure(s) / Divine Revelation
<!-- path: faith.core_identity_overview.origin_founding.founding_figures_divine_revelation | type: text -->

Questions:

- Who or what started this faith?

Examples:

- A prophet
- A divine being
- A philosophical movement
- An ancient cataclysm
- A collective spiritual awakening

#### Approximate Era of Origin
<!-- path: faith.core_identity_overview.origin_founding.approximate_era_of_origin | type: text -->

Link to a relevant Events entry if applicable.

#### Founding Location
<!-- path: faith.core_identity_overview.origin_founding.founding_location | type: text -->

Place (Link to a relevant Point of Interest or Locals entry if applicable).

### Demographics & Geographic Reach
<!-- subsection: faith.core_identity_overview.demographics_geographic_reach -->

#### Primary Adherents
<!-- path: faith.core_identity_overview.demographics_geographic_reach.primary_adherents | type: list -->

(Link to relevant Race or Civilization entries).

Questions:

- Which races, civilizations, or social classes primarily follow this faith?

#### Geographic Distribution
<!-- path: faith.core_identity_overview.demographics_geographic_reach.geographic_distribution | type: text -->

(Link to relevant Regions or Locals entries).

Questions:

- Where is this faith predominantly practiced?
- Is it widespread, regional, or confined to a single area?

#### Current Status
<!-- path: faith.core_identity_overview.demographics_geographic_reach.current_status | type: text -->

Examples:

- Dominant state religion
- Persecuted minority
- Underground movement
- Widely tolerated
- Undergoing revival
- In decline

## Pantheon & Entities
<!-- section: faith.pantheon_entities -->

#### Lesser Spirits / Demigods / Saints / Ancestors
<!-- path: faith.pantheon_entities.lesser_spirits_demigods_saints_ancestors | type: text -->

Questions:

- Are there other beings venerated or interacted with?
- What is their role?

#### Adversaries / Demonic Entities / Forces of Opposition
<!-- path: faith.pantheon_entities.adversaries_demonic_entities_forces_of | type: text -->

Questions:

- Who or what does this faith consider evil, corrupting, or antithetical to its beliefs?

### Primary Deities / Spirits / Entities
<!-- subsection: faith.pantheon_entities.primary_deities_spirits_entities -->

#### For each significant entity, provide
<!-- path: faith.pantheon_entities.primary_deities_spirits_entities.for_each_significant_entity_provide | type: text -->

#### Name(s)
<!-- path: faith.pantheon_entities.primary_deities_spirits_entities.names | type: text -->

Examples:

- A father-god epithet
- A serpent mother-goddess epithet
- A god-of-bondage epithet
- A fate-weaving entity epithet
- A sleeping-entity epithet

#### Domain(s) / Sphere of Influence
<!-- path: faith.pantheon_entities.primary_deities_spirits_entities.domains_sphere_of_influence | type: text -->

Examples:

- Creation
- Destruction
- War
- Love
- Knowledge
- Death
- Chaos
- Order
- Specific natural phenomena

#### Aspects / Manifestations
<!-- path: faith.pantheon_entities.primary_deities_spirits_entities.aspects_manifestations | type: text -->

Questions:

- How do they appear or interact with the world?

#### Personality / Disposition
<!-- path: faith.pantheon_entities.primary_deities_spirits_entities.personality_disposition | type: text -->

Examples:

- Benevolent
- Vengeful
- Indifferent
- Chaotic
- Manipulative
- Wise
- Enigmatic

#### Relationship to other entities
<!-- path: faith.pantheon_entities.primary_deities_spirits_entities.relationship_to_other_entities | type: text -->

Link to relevant Deities or Entities templates for deeper dives.

Examples:

- Siblings
- Rivals
- Consorts
- Aspects of a greater whole

## Sacred Texts, Lore & Doctrines
<!-- section: faith.sacred_texts_lore_doctrines -->

#### Myths & Legends
<!-- path: faith.sacred_texts_lore_doctrines.myths_legends | type: text -->

(Link to relevant Mythos and Legend entries).

Questions:

- What foundational myths, heroic legends, or cautionary tales are central to this faith?

### Holy Texts / Foundational Scrolls / Oral Traditions
<!-- subsection: faith.sacred_texts_lore_doctrines.holy_texts_foundational_scrolls_oral -->

#### Title(s)
<!-- path: faith.sacred_texts_lore_doctrines.holy_texts_foundational_scrolls_oral.titles | type: text -->

Examples:

- A hymn to the stars
- A set of forbidden scriptures
- A forbidden book
- A seven-stage path

#### Nature
<!-- path: faith.sacred_texts_lore_doctrines.holy_texts_foundational_scrolls_oral.nature | type: text -->

Examples:

- Prophetic visions
- Historical accounts
- Divine commandments
- Philosophical treatises
- Collections of parables
- Magical grimoires
- Oral histories passed down through generations

#### Accessibility
<!-- path: faith.sacred_texts_lore_doctrines.holy_texts_foundational_scrolls_oral.accessibility | type: text -->

Questions:

- Is it widely available, hidden, or understood only by initiates?

#### Interpretation
<!-- path: faith.sacred_texts_lore_doctrines.holy_texts_foundational_scrolls_oral.interpretation | type: text -->

Link to relevant Lore or Mythos and Legend entries.

Questions:

- Is it interpreted literally, metaphorically, or does it have multiple schools of thought?

### Core Doctrines & Beliefs
<!-- subsection: faith.sacred_texts_lore_doctrines.core_doctrines_beliefs -->

#### Cosmology
<!-- path: faith.sacred_texts_lore_doctrines.core_doctrines_beliefs.cosmology | type: text -->

Questions:

- How does this faith explain the creation and structure of the universe?

#### The Nature of Life & Death
<!-- path: faith.sacred_texts_lore_doctrines.core_doctrines_beliefs.the_nature_of_life_death | type: text -->

Questions:

- What happens after death?
- Is there reincarnation, an afterlife, oblivion, or consumption by a greater entity?

#### Moral Code / Ethical Principles
<!-- path: faith.sacred_texts_lore_doctrines.core_doctrines_beliefs.moral_code_ethical_principles | type: text -->

Questions:

- What are the fundamental rights and wrongs?
- How do they dictate behavior?

#### Concept of Sin / Transgression
<!-- path: faith.sacred_texts_lore_doctrines.core_doctrines_beliefs.concept_of_sin_transgression | type: text -->

Questions:

- What actions or thoughts are considered offensive to the faith?

#### Concept of Redemption / Salvation
<!-- path: faith.sacred_texts_lore_doctrines.core_doctrines_beliefs.concept_of_redemption_salvation | type: text -->

Questions:

- How does one achieve spiritual well-being or escape negative consequences?

#### Prophecies & Destinies
<!-- path: faith.sacred_texts_lore_doctrines.core_doctrines_beliefs.prophecies_destinies | type: text -->

Questions:

- Are there foretold events, messianic figures, or predetermined fates?

## Practices, Rituals & Worship
<!-- section: faith.practices_rituals_worship -->

#### Forms of Worship / Devotion
<!-- path: faith.practices_rituals_worship.forms_of_worship_devotion | type: text -->

Examples:

- Prayer
- Meditation
- Chanting
- Sacrifice (what kind?)
- Pilgrimage
- Communal gatherings
- Solitary reflection
- Ecstatic dance
- Artistic creation

#### Sacred Objects & Relics
<!-- path: faith.practices_rituals_worship.sacred_objects_relics | type: text -->

Are there specific artifacts, symbols, or items with religious significance?

Examples:

- Idols
- Holy books
- Consecrated weapons
- Relics of saints
- Magical talismans

### Sacred Rituals & Ceremonies
<!-- subsection: faith.practices_rituals_worship.sacred_rituals_ceremonies -->

#### Key Rites of Passage
<!-- path: faith.practices_rituals_worship.sacred_rituals_ceremonies.key_rites_of_passage | type: text -->

Examples:

- Birth ceremonies
- Coming-of-age rituals
- Marriage rites
- Death rites
- Initiation ceremonies

#### Seasonal/Calendar Rituals
<!-- path: faith.practices_rituals_worship.sacred_rituals_ceremonies.seasonal_calendar_rituals | type: text -->

(Link to relevant Events entries, add Calendar event for specific event links).

Questions:

- Are there specific holidays or festivals tied to astronomical events, harvest cycles, or historical anniversaries?

#### Daily Practices
<!-- path: faith.practices_rituals_worship.sacred_rituals_ceremonies.daily_practices | type: text -->

Questions:

- What do adherents do on a regular basis?

### Places of Worship / Sacred Sites
<!-- subsection: faith.practices_rituals_worship.places_of_worship_sacred_sites -->

#### Architectural Style / Ambiance
<!-- path: faith.practices_rituals_worship.places_of_worship_sacred_sites.architectural_style_ambiance | type: text -->

Link to relevant Point of Interest or Locals entries.

## Organization & Priesthood
<!-- section: faith.organization_priesthood -->

#### Hierarchical Structure
<!-- path: faith.organization_priesthood.hierarchical_structure | type: text -->

Examples:

- Centralized church with a clear leader
- Decentralized network of independent congregations
- Monastic orders
- Secretive cells
- Informal community-based leadership

#### Lay Adherents / Membership
<!-- path: faith.organization_priesthood.lay_adherents_membership | type: text -->

Questions:

- What is expected of the average follower?
- Are there different levels of commitment or initiation?

#### Religious Orders / Knightly Orders / Sects
<!-- path: faith.organization_priesthood.religious_orders_knightly_orders_sects | type: text -->

Questions:

- Are there specific groups dedicated to certain aspects of the faith ?

Examples:

- Warrior monks
- Healing orders
- Scholarly fraternities
- Militant cults

### Priesthood / Clergy / Spiritual Leaders
<!-- subsection: faith.organization_priesthood.priesthood_clergy_spiritual_leaders -->

#### Titles & Roles
<!-- path: faith.organization_priesthood.priesthood_clergy_spiritual_leaders.titles_roles | type: text -->

Examples:

- High Priest/Priestess
- Oracle
- Shaman
- Monk
- Elder
- Inquisitor
- Theologian
- Visionary

#### Selection & Training
<!-- path: faith.organization_priesthood.priesthood_clergy_spiritual_leaders.selection_training | type: text -->

Questions:

- How are spiritual leaders chosen and prepared?

#### Authority & Influence
<!-- path: faith.organization_priesthood.priesthood_clergy_spiritual_leaders.authority_influence | type: text -->

Questions:

- How much power do they wield within the faith and in wider society?

## Societal & Political Impact
<!-- section: faith.societal_political_impact -->

#### Role in Education, Arts & Sciences
<!-- path: faith.societal_political_impact.role_in_education_arts_sciences | type: text -->

(Link to relevant Art or Technology entries).

Questions:

- Does the faith control or heavily influence education?
- Does it promote or suppress certain forms of art or scientific inquiry?

#### Wealth & Economic Power
<!-- path: faith.societal_political_impact.wealth_economic_power | type: text -->

Does the religious organization hold significant economic power.

Questions:

- Does the religious organization hold significant economic power ?
- How does this wealth impact its influence and operations?

Examples:

- Vast landholdings
- Control over trade
- Collection of tithes/taxes
- Ownership of industries

### Influence on Governance & Laws
<!-- subsection: faith.societal_political_impact.influence_on_governance_laws -->

Does this faith directly or indirectly influence the state's laws, justice system, or political structure?

#### Mature Theme Link
<!-- path: faith.societal_political_impact.influence_on_governance_laws.mature_theme_link | type: text | flag: shadow -->

Questions:

- Does the faith's dogma dictate or justify discriminatory laws against certain races, genders, sexualities, or social classes?
- Does it promote or condemn specific forms of violence, punishment, or social control?

### Impact on Social Norms & Customs
<!-- subsection: faith.societal_political_impact.impact_on_social_norms_customs -->

Questions:

- How does this faith shape daily life, family structures, gender roles, acceptable behaviors, and taboos?

#### Mature Theme Link
<!-- path: faith.societal_political_impact.impact_on_social_norms_customs.mature_theme_link_2 | type: text | flag: shadow -->

Questions:

- Are there societal customs or rituals, driven by the faith, that involve elements of sexual repression/expression, ritualized violence, or the normalization of exploitation ?

Examples:

- Arranged marriages
- Gender-segregated societies
- Purity tests
- Religiously sanctioned punitive actions

### Relationship with Other Faiths / Groups
<!-- subsection: faith.societal_political_impact.relationship_with_other_faiths_groups -->

How does this faith interact with other religious, philosophical, or cultural groups within the world?

#### Mature Theme Link
<!-- path: faith.societal_political_impact.relationship_with_other_faiths_groups.mature_theme_link_3 | type: text | flag: shadow -->

Questions:

- Does the faith engage in or justify religious persecution, forced conversions, or holy wars?
- Are there historical or ongoing conflicts rooted in religious differences, involving elements of violence, subjugation, or systematic discrimination?

## Internal Dynamics & Challenges
<!-- section: faith.internal_dynamics_challenges -->

#### Major Factions / Schisms / Heresies
<!-- path: faith.internal_dynamics_challenges.major_factions_schisms_heresies | type: list -->

Questions:

- Are there internal divisions, competing interpretations, or groups that have broken away from the mainstream faith?
- What are their core differences?

#### Internal Conflicts / Power Struggles
<!-- path: faith.internal_dynamics_challenges.internal_conflicts_power_struggles | type: text -->

Questions:

- Are there ongoing power struggles within the clergy or between different branches of the faith?

#### Challenges & Threats
<!-- path: faith.internal_dynamics_challenges.challenges_threats | type: text -->

What external or internal threats does the faith face?

Examples:

- Political opposition
- Scientific advancements
- Rival faiths
- Declining adherence
- Internal corruption
- Loss of sacred artifacts

## Unique Elements & Hooks
<!-- section: faith.unique_elements_hooks -->

#### Unique Rituals or Practices
<!-- path: faith.unique_elements_hooks.unique_rituals_or_practices | type: text -->

Questions:

- Are there any highly unusual or distinctive rituals, ceremonies, or practices that set this faith apart?

#### Taboos & Prohibitions
<!-- path: faith.unique_elements_hooks.taboos_prohibitions | type: text -->

Questions:

- What are the most significant taboos or prohibitions within this faith?

#### Artifacts / Locations of Power
<!-- path: faith.unique_elements_hooks.artifacts_locations_of_power | type: text -->

(Link to relevant Artifacts or Point of Interest entries).

Questions:

- Are there any unique or powerful artifacts, relics, or locations central to this faith that possess special properties or significance?

#### Signs & Omens
<!-- path: faith.unique_elements_hooks.signs_omens | type: text -->

Questions:

- How does this faith interpret signs, omens, or prophecies?
- Are there specific ways in which divine will or cosmic forces manifest?

#### The Faith's Role in the World's History / Future
<!-- path: faith.unique_elements_hooks.the_faiths_role_in_the_worlds_history | type: text -->

(Link to relevant Events entries).

Questions:

- What significant historical events has this faith influenced or been central to?
- Are there prophecies or aspirations regarding its future role in the world?

## Visual Elements & Symbols
<!-- section: faith.visual_elements_symbols -->

#### Primary Symbol(s)
<!-- path: faith.visual_elements_symbols.primary_symbols | type: text -->

#### Sacred Colors
<!-- path: faith.visual_elements_symbols.sacred_colors | type: text -->

Questions:

- Are there specific colors associated with the faith, its deities, or its rituals?
- What do they represent?

#### Iconography & Imagery
<!-- path: faith.visual_elements_symbols.iconography_imagery | type: text -->

Questions:

- What recurring imagery, figures, or artistic styles are common in the faith's art and architecture?

#### Clothing & Appearance
<!-- path: faith.visual_elements_symbols.clothing_appearance | type: text -->

Questions:

- Do adherents or clergy wear specific attire, hairstyles, or markings to signify their faith?

# Deity
<!-- id: deity | category: Faith & Belief | kind: template | sig: DEI | sig_status: source | origin: source | domains: fiction, real-world, history -->

*Display name: The Pantheon's Heart: A Deity Creation Codex*

Describes a god or divine being: domains, nature, worship, relationships, myths and influence on the world.

## Divine Identity & Overview
<!-- section: deity.divine_identity_overview -->

#### Deity Name & Designations
<!-- path: deity.divine_identity_overview.deity_name_designations | type: text -->

Formal name, common names used by worshipers or non-believers, epithets, titles, honorifics, or feared names.

Examples:

- A sun-father epithet
- A mourning mother-goddess epithet
- A cruel war-god epithet
- A fate-weaving entity epithet

#### Domain(s) & Portfolio(s)
<!-- path: deity.divine_identity_overview.domains_portfolios | type: text -->

What aspects of the world, existence, or concepts does this deity embody, influence, or govern? Be as specific or broad as needed.

Examples:

- War
- Love
- Death
- Creation
- Knowledge
- Storms
- Madness
- Justice
- Fertility
- Secrets
- Decay

#### Type of Deity/Entity
<!-- path: deity.divine_identity_overview.type_of_deity_entity | type: text -->

Examples:

- Traditional God/Goddess
- Primordial Force
- Abstract Concept Manifest
- Deified Mortal
- Elemental Spirit
- Outer God
- Benevolent Patron
- Malevolent Overlord
- Trickster Spirit
- Sleeping God

#### Alignment & Disposition
<!-- path: deity.divine_identity_overview.alignment_disposition | type: text -->

What is the deity's general moral stance or character? Describe their temperament.

Examples:

- Lawful Good
- Chaotic Evil
- Neutral
- Ambiguous
- Uncaring
- Benevolent
- Vengeful
- Capricious
- Stoic
- Passionate
- Cruel
- Indifferent

#### Divine Rank & Power Level
<!-- path: deity.divine_identity_overview.divine_rank_power_level | type: text -->

Questions:

- How does its power manifest and compare to others in your pantheon or cosmology?

Examples:

- Greater Deity
- Lesser Deity
- Demigod
- Archon
- Elder Power

## Appearance & Symbolism
<!-- section: deity.appearance_symbolism -->

#### Common Appearance(s)
<!-- path: deity.appearance_symbolism.common_appearances | type: text -->

Do they have a fixed form, or do they shift? Detail key features, clothing, associated objects.

Questions:

- How is the deity typically perceived or depicted?

Examples:

- Humanoid
- Monstrous
- Ethereal
- Abstract
- Animalistic

#### Sacred Animals, Plants & Objects
<!-- path: deity.appearance_symbolism.sacred_animals_plants_objects | type: text -->

What creatures, flora, or artifacts are particularly associated with this deity?

Examples:

- A specific type of bird
- A rare flower
- A unique weapon
- A constellation

#### Key Symbols & Iconography
<!-- path: deity.appearance_symbolism.key_symbols_iconography | type: text -->

What visual motifs, colors, or signs represent this deity?

Examples:

- A burning eye
- A coiled serpent
- A broken chain
- A specific sigil
- A stylized heart

#### Sensory Associations
<!-- path: deity.appearance_symbolism.sensory_associations | type: text -->

What unique smells, sounds, or other sensations are associated with their presence or influence?

Examples:

- The scent of ozone and iron
- The sound of distant thunder
- A feeling of unnerving cold
- A taste of ash and regret

## Lore & History
<!-- section: deity.lore_history -->

#### Origin Story
<!-- path: deity.lore_history.origin_story | type: text -->

How did this deity come into existence?

Examples:

- Born from a primordial force
- Created by a higher power
- Deified by mortal worship
- Emerged from a cosmic event
- Always existed

#### Significant Historical Events
<!-- path: deity.lore_history.significant_historical_events | type: text -->

What major historical events in the setting are directly attributed to or significantly influenced by this deity?

Examples:

- The creation of a race
- A great war
- A devastating plague
- The establishment of a magical law

#### Relationships with Other Deities/Entities
<!-- path: deity.lore_history.relationships_with_other_deities | type: text -->

(Link to other Deity profiles if applicable).

Questions:

- How does this deity interact with others in the pantheon or cosmology?
- Are they allies, rivals, lovers, enemies, or indifferent?

#### Major Myths & Legends
<!-- path: deity.lore_history.major_myths_legends | type: list -->

Briefly summarize key stories or narratives featuring this deity. (Link to relevant Myth & Legend entries).

#### Evolution of Worship/Perception
<!-- path: deity.lore_history.evolution_of_worship_perception | type: text -->

Questions:

- How has this deity's worship or public perception changed over time?
- Have they gained or lost power, adherents, or renown?

## Worship & Influence
<!-- section: deity.worship_influence -->

#### Primary Worshipers
<!-- path: deity.worship_influence.primary_worshipers | type: list -->

(Link to relevant Race or Civilization entries).

Questions:

- Which races, civilizations, or groups primarily worship this deity?

#### Nature of Worship & Practices
<!-- path: deity.worship_influence.nature_of_worship_practices | type: text -->

What forms does worship take?

Questions:

- What is the typical frequency and location of worship?

Examples:

- Grand temples
- Private shrines
- Blood sacrifices
- Silent meditation
- Ecstatic dances
- Ritualistic self-mutilation
- Intricate ceremonies
- Debauched orgies

#### Clergy & Cults
<!-- path: deity.worship_influence.clergy_cults | type: text -->

Describe their structure, beliefs, and practices.

Questions:

- Are there organized priesthoods, secret cults, or unique orders dedicated to this deity?

#### Commandments & Dogma
<!-- path: deity.worship_influence.commandments_dogma | type: text -->

Questions:

- What are the core tenets or rules that adherents are expected to follow?
- Are there specific sins or virtues associated with this deity?

#### Blessings & Curses
<!-- path: deity.worship_influence.blessings_curses | type: text -->

Questions:

- What boons might worshipers receive?
- What retribution might non-believers or transgressors face?
- How does divine intervention typically manifest?

#### Sacred Texts & Artifacts
<!-- path: deity.worship_influence.sacred_texts_artifacts | type: text -->

Questions:

- Are there holy scriptures, sacred relics, or powerful artifacts directly tied to this deity?

## Mature Theme Integration & Exploration
<!-- section: deity.mature_theme_integration_exploration | flag: shadow -->

#### Manifestation of Desire & Sexuality
<!-- path: deity.mature_theme_integration_exploration.manifestation_of_desire_sexuality | type: text -->

Questions:

- Does the deity embody or influence aspects of sexuality, lust, fertility, or procreation?
- Are there myths or practices involving explicit sexual acts (consensual or non-consensual), polyamory, unique sexual identities, or BDSM elements?
- How does this deity's influence relate to societal views on these topics?

#### Themes of Violence, Sacrifice & Oppression
<!-- path: deity.mature_theme_integration_exploration.themes_of_violence_sacrifice_oppression | type: text -->

Questions:

- Is the deity associated with war, torture, murder, or conquest?
- Are there rituals involving pain, blood, human/sentient sacrifice, or extreme asceticism?
- Does the deity's dogma justify oppression, slavery, or violence against specific groups?
- How does this influence the actions of their followers?

#### Madness, Depravity & Existential Dread
<!-- path: deity.mature_theme_integration_exploration.madness_depravity_existential_dread | type: text -->

Questions:

- Does the deity represent or induce madness, despair, or nihilism?
- Are there forbidden rituals, cosmic horrors, or moral inversions associated with their worship?
- Do their powers or teachings lead to psychological corruption or the shattering of sanity?

#### Moral Ambiguity & Corrupting Influence
<!-- path: deity.mature_theme_integration_exploration.moral_ambiguity_corrupting_influence | type: text -->

Questions:

- Is the deity's nature or influence inherently morally ambiguous, even if they claim a positive domain?
- Do their "blessings" come with a terrible cost?
- Can worship of this deity lead characters or societies down paths of moral degradation or profound corruption?

#### Forbidden Knowledge & Taboo Truths
<!-- path: deity.mature_theme_integration_exploration.forbidden_knowledge_taboo_truths | type: text -->

Questions:

- Does the deity guard or offer access to knowledge that is considered forbidden, dangerous, or sanity-shattering?
- What are the consequences (psychological, physical, social) of seeking or obtaining such truths?

#### Social Control & Exploitation
<!-- path: deity.mature_theme_integration_exploration.social_control_exploitation | type: text -->

Questions:

- Is the deity's worship used by powerful individuals or institutions to control, manipulate, or exploit populations ?
- Does the deity's lore or dogma actively support oppressive social structures?

Examples:

- Through fear
- False promises
- Enforced dogma

## Narrative Hooks & Potential
<!-- section: deity.narrative_hooks_potential -->

#### Primary Conflicts & Mysteries
<!-- path: deity.narrative_hooks_potential.primary_conflicts_mysteries | type: list -->

Questions:

- What central tensions, unanswered questions, or inherent dangers define this deity?

#### Narrative Hooks
<!-- path: deity.narrative_hooks_potential.hooks_for_exploration_adventure_or | type: text -->

Questions:

- What draws characters to this deity's influence ?
- What kinds of quests or revelations might involve them?

Examples:

- Seeking power
- Redemption
- Answers
- Vengeance
- Escape from fate

#### Impact on Plot & Character
<!-- path: deity.narrative_hooks_potential.impact_on_plot_character | type: text -->

How can this deity's unique characteristics and Mature theme integrations drive the overarching plot or profoundly impact individual character arcs?

Examples:

- A character seeking a deity's blessing falls into depravity
- A society's worship of a "benevolent" god leads to unseen horrors

## Additional Notes
<!-- section: deity.additional_notes -->

#### Additional Notes
<!-- path: deity.additional_notes.additional_notes | type: text -->

Questions:

- This template is designed to be a starting point. Feel free to add or remove sections as needed for your specific world-building project.
- Remember to use the dedicated templates for other related entries to build a rich, interconnected world.
- Consider how the deity's influence changes based on the perception and actions of its followers.

Examples:

- Myth & Legend
- Ritual
- Faction

Links to: `myth-legend-entry`, `faction`

# Supernatural Entity
<!-- id: entity | category: Faith & Belief | kind: template | sig: BEI | sig_status: catalog | origin: source | domains: fiction, real-world, history -->

*Display name: The Spark of Existence: An Entity Profile*

Describes a non-divine supernatural or abstract entity such as a spirit, demon, cosmic being or personified force.

## Entity Identification & Core Concept
<!-- section: entity.entity_identification_core_concept -->

#### Entity Name & Designations
<!-- path: entity.entity_identification_core_concept.entity_name_designations | type: text -->

Formal name, common names used by inhabitants, poetic titles, classifications.

Examples:

- A void-entity epithet
- An ancient forest spirit
- A destroyer-entity epithet
- Unit {serial}

#### Type of Entity
<!-- path: entity.entity_identification_core_concept.type_of_entity | type: text -->

Examples:

- Deity
- Primordial Being
- Cosmic Horror
- Elemental Spirit
- AI/Construct
- Undead
- Daemon
- Abstract Concept Personified
- Unique Creature (singular/rare)
- Sentient Object
- Force of Nature
- Planar Denizen

#### Origin & Genesis
<!-- path: entity.entity_identification_core_concept.origin_genesis | type: text -->

How did this entity come into existence?

Examples:

- Born from cosmic chaos
- Created by a god
- Evolved over eons
- Constructed by a civilization
- Manifested from a powerful emotion/concept
- A scientific anomaly
- A magical experiment

#### Core Nature & Purpose
<!-- path: entity.entity_identification_core_concept.core_nature_purpose | type: text -->

What is its primary function, goal, or driving force?

Questions:

- What is its fundamental essence?

Examples:

- To maintain cosmic balance
- To devour souls
- To inspire dreams
- To corrupt reality
- To protect a sacred place
- To understand all things

#### Perception & Recognition
<!-- path: entity.entity_identification_core_concept.perception_recognition | type: text -->

Questions:

- How is this entity generally perceived by the world's inhabitants ?
- What physical or intangible signs indicate its presence or influence?

Examples:

- Worshipped
- Feared
- Ignored
- Debated
- Unknown
- A mere legend

## Physical & Non-Physical Manifestations
<!-- section: entity.physical_non_physical_manifestations -->

#### Primary Form(s) / Manifestation(s)
<!-- path: entity.physical_non_physical_manifestations.primary_forms_manifestations | type: text -->

Describe its appearance in detail.

Questions:

- Does it have a fixed physical form, multiple forms, or is it incorporeal?

Examples:

- Colossal winged serpent
- Shimmering humanoid made of starlight
- A swirling vortex of shadow
- An ancient gnarled tree
- A faceless whispers in the mind

#### Size & Scale
<!-- path: entity.physical_non_physical_manifestations.size_scale | type: text -->

How large is it?

Examples:

- Microscopic
- Human-sized
- Building-sized
- Planetary
- Cosmic
- Formless and boundless

#### Environment / Locus of Power
<!-- path: entity.physical_non_physical_manifestations.environment_locus_of_power | type: text -->

Where does it typically reside or exert its greatest influence?

Examples:

- A specific plane of existence
- A hidden pocket dimension
- Deep space
- Within a star
- A sacred grove
- A bustling city's subconscious
- A single artifact

#### Physical / Non-Physical Characteristics
<!-- path: entity.physical_non_physical_manifestations.physical_non_physical_characteristics | type: text -->

Examples:

- Does it need sustenance? Is it vulnerable to conventional attacks? Does it leave a physical trace? Does it exist purely as an idea or emotion?

### Sensory Details
<!-- subsection: entity.physical_non_physical_manifestations.sensory_details_how_it_is_perceived -->

#### Visual
<!-- path: entity.physical_non_physical_manifestations.sensory_details_how_it_is_perceived.visual | type: text -->

Colors, luminosity, textures, recognizable features.

Questions:

- Does it defy conventional sight?

#### Auditory
<!-- path: entity.physical_non_physical_manifestations.sensory_details_how_it_is_perceived.auditory | type: text -->

Questions:

- Does it make sounds ?

Examples:

- Ethereal hum
- Guttural roar
- Psychic whispers
- Mournful cries
- Total silence

#### Olfactory
<!-- path: entity.physical_non_physical_manifestations.sensory_details_how_it_is_perceived.olfactory | type: text -->

Questions:

- Does it have a scent ?

Examples:

- Ozone
- Decay
- Fresh rain
- Burnt metal
- Flowers
- Nothing

#### Tactile
<!-- path: entity.physical_non_physical_manifestations.sensory_details_how_it_is_perceived.tactile | type: text -->

Questions:

- What does it feel like to touch or be near it ?

Examples:

- Extreme cold/heat
- Numbing vibration
- Alien texture
- Nothingness

## Powers, Abilities & Limitations
<!-- section: entity.powers_abilities_limitations -->

#### Spheres of Influence / Domains
<!-- path: entity.powers_abilities_limitations.spheres_of_influence_domains | type: text -->

What concepts, elements, or aspects of reality does it control or represent?

Examples:

- Dreams
- Death
- Creation
- Destruction
- Time
- Specific emotions
- A particular magic school
- A specific type of energy

#### Core Abilities
<!-- path: entity.powers_abilities_limitations.core_abilities | type: text -->

What are its fundamental powers?

Examples:

- Reality warping
- Mind control
- Elemental manipulation
- Foresight
- Healing
- Illusion
- Shapeshifting
- Soul absorption
- Temporal displacement

#### Unique Properties or Anomalies
<!-- path: entity.powers_abilities_limitations.unique_properties_or_anomalies | type: text -->

Are there any extraordinary effects it naturally creates or embodies?

Examples:

- Causes flora to wither
- Inspires madness
- Makes water boil
- Twists shadows
- Grants impossible luck

#### Weaknesses & Vulnerabilities
<!-- path: entity.powers_abilities_limitations.weaknesses_vulnerabilities | type: text -->

What can harm, bind, or hinder it?

Examples:

- Specific materials
- Divine blessings
- Ancient rituals
- Pure concepts
- Particular emotions
- Loss of belief
- Certain frequencies
- Lack of its core element

#### Methods of Interaction / Communication
<!-- path: entity.powers_abilities_limitations.methods_of_interaction_communication | type: text -->

How does it interact with the world or with other beings?

Examples:

- Direct speech
- Telepathy
- Dreams
- Omens
- Manifestations
- Intermediaries
- Subtle influence

## History, Lore & Impact
<!-- section: entity.history_lore_impact -->

#### Key Historical Events Associated with the Entity
<!-- path: entity.history_lore_impact.key_historical_events_associated_with | type: text -->

What significant events has it participated in, caused, or been witness to?

Examples:

- The creation of a world
- A devastating war
- A major prophecy
- The rise or fall of an empire
- A cataclysmic plague

#### Myths, Legends & Recorded Lore
<!-- path: entity.history_lore_impact.myths_legends_recorded_lore | type: link -->

(Link to relevant Myth & Legend or Lore entries).

Questions:

- What stories, prophecies, or historical accounts are tied to this entity?
- How accurate are these accounts?

Links to: `myth-legend-entry`, `lore-module`

#### Worship, Cults & Opposition
<!-- path: entity.history_lore_impact.worship_cults_opposition | type: link -->

(Link to relevant Religion or Faction entries).

Questions:

- Does it have followers, worshipers, or those who seek to manipulate it?
- What are their practices?
- Who actively opposes or seeks to destroy it?

Links to: `faith`, `faction`

#### Current Status & Activity
<!-- path: entity.history_lore_impact.current_status_activity | type: text -->

Questions:

- Is it active, dormant, imprisoned, dead, reborn, or something else entirely?
- What is its current influence on the world?

#### Long-Term Consequences of its Existence
<!-- path: entity.history_lore_impact.long_term_consequences_of_its_existence | type: text -->

How has this entity shaped the world, its people, or the very fabric of reality over eons?

Examples:

- Created a new race
- Scarred a continent
- Introduced a new form of magic
- Instilled a pervasive societal fear

## Mature Theme Integration & Narrative Potential
<!-- section: entity.mature_theme_integration_narrative | flag: shadow -->

#### Connection to Societal Oppression & Exploitation
<!-- path: entity.mature_theme_integration_narrative.connection_to_societal_oppression | type: text -->

Questions:

- Is the entity a symbol or direct cause of systemic injustice ?
- Does worship or interaction with it lead to acts of oppression or self-degradation?

Examples:

- A deity demanding blood sacrifices from the marginalized
- A cosmic horror feeding on suffering
- An AI that enforces a brutal caste system

#### Exploration of Power, Corruption & Control
<!-- path: entity.mature_theme_integration_narrative.exploration_of_power_corruption_control | type: text -->

Questions:

- How does the entity embody or influence themes of absolute power, the corrupting nature of influence, or the desire for control over others?
- Does it tempt mortals with forbidden power at a terrible price?

#### Manifestations of Violence, Trauma & Psychological Horror
<!-- path: entity.mature_theme_integration_narrative.manifestations_of_violence_trauma | type: text -->

Questions:

- Does the entity inspire or directly cause acts of extreme violence, psychological torment, or widespread trauma?
- Are its effects gruesome, unsettling, or deeply disturbing?
- Does it prey on fears, desires, or mental instability?

#### Depiction of Sexuality, Desire & Body Horror
<!-- path: entity.mature_theme_integration_narrative.depiction_of_sexuality_desire_body | type: text -->

Questions:

- Does the entity relate to themes of perverse desires, forced intimacy, unusual reproduction, or the grotesque transformation of bodies?
- Is its very presence or influence tied to sensual corruption or horrifying physical mutations?

#### Moral Ambiguity & Existential Dread
<!-- path: entity.mature_theme_integration_narrative.moral_ambiguity_existential_dread | type: text -->

Questions:

- Does the entity challenge conventional morality?
- Is its nature so alien or powerful that it forces characters to confront their own insignificance, make horrific choices, or question the fundamental nature of existence?

#### Secrets, Taboos & Forbidden Knowledge
<!-- path: entity.mature_theme_integration_narrative.secrets_taboos_forbidden_knowledge | type: text -->

Questions:

- Are there deeply disturbing truths about the entity or its origins that are kept secret or are forbidden to know?
- Does it tempt with knowledge that leads to madness, damnation, or societal collapse?

## Additional Notes
<!-- section: entity.additional_notes -->

#### Additional Notes
<!-- path: entity.additional_notes.additional_notes | type: text -->

Questions:

- This template is designed to be a starting point. Feel free to add or remove sections as needed for your specific world-building project.
- Remember to use links to other templates to create a rich, interconnected web of lore.
- Consider how the entity's existence, actions, or very nature can be woven into the core conflicts and mature themes of your narrative.

Examples:

- Races
- Civilizations
- Factions
- Deities
- Locations
- Events

# Technology Overview
<!-- id: technology-overview | category: Technology | kind: template | sig: TCO | sig_status: proposed | origin: source | domains: fiction, real-world -->

*Display name: Technology Overview Template*

Summarizes the current, lost and biological technologies of a setting, linking to detailed entries.

## Modern Technology Overview
<!-- section: technology-overview.modern_technology_overview -->

This section offers a summary of the currently prevalent and actively developed technologies in the setting.

### Basic Information
<!-- subsection: technology-overview.modern_technology_overview.basic_information -->

#### Technology Name/Concept
<!-- path: technology-overview.modern_technology_overview.basic_information.technology_name_concept | type: text -->

Examples:

- Arc-Reactors
- Grav-Vehicles
- Neural Interfaces

#### Category
<!-- path: technology-overview.modern_technology_overview.basic_information.category | type: text -->

Examples:

- Energy
- Transportation
- Communication
- Computing
- Weaponry
- Medical
- Manufacturing

#### Era/Prevalence
<!-- path: technology-overview.modern_technology_overview.basic_information.era_prevalence | type: text -->

Examples:

- Cutting-edge
- Widely adopted
- Experimental

#### Overall Impression
<!-- path: technology-overview.modern_technology_overview.basic_information.overall_impression | type: text -->

Examples:

- Clean and efficient
- Powerful but dangerous
- Mundane
- Life-changing

### Key Characteristics
<!-- subsection: technology-overview.modern_technology_overview.key_characteristics -->

#### Defining Principles
<!-- path: technology-overview.modern_technology_overview.key_characteristics.defining_principles | type: text -->

Questions:

- What fundamental scientific or magical principles does this technology utilize?

#### Major Impact
<!-- path: technology-overview.modern_technology_overview.key_characteristics.major_impact | type: text -->

Questions:

- How does this technology tangibly affect daily life, society, economy, or warfare?

#### Common Applications
<!-- path: technology-overview.modern_technology_overview.key_characteristics.common_applications | type: text -->

For more detailed information, refer to the Modern Tech template.

Questions:

- What are the primary uses of this technology?

## Lost Technology Overview
<!-- section: technology-overview.lost_technology_overview -->

This section summarizes technologies that were once known or created but are now largely forgotten, inaccessible, or only exist as ruins or relics.

### Basic Information
<!-- subsection: technology-overview.lost_technology_overview.basic_information -->

#### Technology Name/Concept
<!-- path: technology-overview.lost_technology_overview.basic_information.technology_name_concept_2 | type: text -->

Examples:

- Dimensional Gates
- Soul Forges
- Sky-Cities

#### Category
<!-- path: technology-overview.lost_technology_overview.basic_information.category_2 | type: text -->

Examples:

- Precursor
- Forbidden
- Mythical
- Cataclysmic

#### Era of Origin/Loss
<!-- path: technology-overview.lost_technology_overview.basic_information.era_of_origin_loss | type: text -->

Questions:

- When was it created and when/how was it lost?

#### Known State
<!-- path: technology-overview.lost_technology_overview.basic_information.known_state | type: text -->

Examples:

- Completely lost
- Fragmentary knowledge
- Dormant ruins
- Functional relics

#### Overall Impression
<!-- path: technology-overview.lost_technology_overview.basic_information.overall_impression_2 | type: text -->

Examples:

- Mysterious
- Dangerous
- Invaluable
- Terrifying

### Key Characteristics
<!-- subsection: technology-overview.lost_technology_overview.key_characteristics -->

#### Supposed Function/Capabilities
<!-- path: technology-overview.lost_technology_overview.key_characteristics.supposed_function_capabilities | type: text -->

Questions:

- What was this technology believed to do?

#### Reason for Loss
<!-- path: technology-overview.lost_technology_overview.key_characteristics.reason_for_loss | type: text -->

Questions:

- How and why did this technology disappear ?

Examples:

- War
- Natural disaster
- Societal collapse
- Deliberate suppression

#### Potential Impact of Rediscovery
<!-- path: technology-overview.lost_technology_overview.key_characteristics.potential_impact_of_rediscovery | type: text -->

For more detailed information, refer to the Lost Tech template.

Questions:

- What would be the consequences if this technology were fully understood or reactivated?

## Bio-Technology Overview
<!-- section: technology-overview.bio_technology_overview -->

This section focuses on technologies that involve the manipulation or integration of biological processes, organisms, or living matter.

### Basic Information
<!-- subsection: technology-overview.bio_technology_overview.basic_information -->

#### Technology Name/Concept
<!-- path: technology-overview.bio_technology_overview.basic_information.technology_name_concept_3 | type: text -->

Examples:

- Gene-Splicing
- Symbiotic Implants
- Bio-Augmentation
- Engineered Ecosystems

#### Category
<!-- path: technology-overview.bio_technology_overview.basic_information.category_3 | type: text -->

Examples:

- Genetic
- Cybernetic
- Organic Computing
- Biological Warfare
- Ecological Engineering

#### Ethical/Moral Status
<!-- path: technology-overview.bio_technology_overview.basic_information.ethical_moral_status | type: text -->

Examples:

- Widely accepted
- Highly controversial
- Morally ambiguous
- Forbidden

#### Overall Impression
<!-- path: technology-overview.bio_technology_overview.basic_information.overall_impression_3 | type: text -->

Examples:

- Miraculous
- Unsettling
- Transformative
- Monstrous

### Key Characteristics
<!-- subsection: technology-overview.bio_technology_overview.key_characteristics -->

#### Biological Principles Utilized
<!-- path: technology-overview.bio_technology_overview.key_characteristics.biological_principles_utilized | type: text -->

Questions:

- What specific biological mechanisms or life forms are leveraged?

#### Primary Applications/Effects
<!-- path: technology-overview.bio_technology_overview.key_characteristics.primary_applications_effects | type: list -->

Questions:

- How is this technology used, and what are its direct results?

#### Potential Risks/Side Effects
<!-- path: technology-overview.bio_technology_overview.key_characteristics.potential_risks_side_effects | type: text -->

For more detailed information, refer to the Bio-tec template.

Questions:

- What are the known or suspected dangers, ethical dilemmas, or unforeseen consequences of this technology?

## Interconnections & Narrative Hooks
<!-- section: technology-overview.interconnections_narrative_hooks -->

This section highlights the relationships between these different technology types and their potential for narrative development.

#### Influence Across Categories
<!-- path: technology-overview.interconnections_narrative_hooks.influence_across_categories | type: text -->

Questions:

- How might Modern Technology be influenced by the study or attempted reverse-engineering of Lost Technology?
- How does Bio-Technology intersect with or challenge the principles of Modern Technology?
- Are there Lost Technologies that were themselves forms of advanced Bio-Technology?

#### Thematic Cohesion
<!-- path: technology-overview.interconnections_narrative_hooks.thematic_cohesion | type: text -->

Questions:

- What overarching themes are woven through the various technology categories?
- How do the different technological elements reinforce or challenge these themes ?

Examples:

- The pursuit of power
- The cost of progress
- The ethics of creation
- Humanity's hubris

#### Story Potential
<!-- path: technology-overview.interconnections_narrative_hooks.adventure_story_potential | type: text -->

Questions:

- What kinds of narratives can be explored by delving into the interconnectedness of these technological elements ?
- How can the unique characteristics of each category inform character motivations, plot twists, or world-shaking revelations ?

Examples:

- A quest to rediscover a lost bio-weapon
- A conspiracy involving corporate control of modern tech
- A post-apocalyptic world shaped by ancient machines
- A character augmented with dangerous bio-tech
- A society reliant on a crumbling lost machine

## Additional Notes
<!-- section: technology-overview.additional_notes -->

#### Additional Notes
<!-- path: technology-overview.additional_notes.additional_notes | type: text -->

Questions:

- This template is designed to be a starting point. Feel free to add or remove sections as needed for your specific world-building project.
- Remember to use the dedicated templates for deeper dives into each category.

# Lost Technology
<!-- id: lost-technology | category: Technology | kind: template | sig: LTC | sig_status: proposed | origin: source | domains: fiction, real-world -->

*Display name: Echoes of Tomorrow: A Lost Technology Codex*

Describes a technology that has been lost, forgotten or survives only as remnants: origin, function, loss and rediscovery.

## Lost Technology Identification & Overview
<!-- section: lost-technology.lost_technology_identification_overview -->

#### Technology Name & Designations
<!-- path: lost-technology.lost_technology_identification_overview.technology_name_designations | type: text -->

Formal name, common names used by inhabitants, ominous epithets, faction code names.

Examples:

- A time-bending crystal shard
- Soul-Forge Engine
- Whispered messages
- A set of ancient obelisks
- A disintegration weapon

#### Type of Technology
<!-- path: lost-technology.lost_technology_identification_overview.type_of_technology | type: text -->

Examples:

- Weaponry
- Defense System
- Power Source
- Transportation
- Communication
- Medical Device
- Terraforming Tool
- Sentient AI
- Precursor Artifact
- Biological Augmentation
- Dimensional Device
- Information Storage/Retrieval

#### Originating Civilization & Era
<!-- path: lost-technology.lost_technology_identification_overview.originating_civilization_era | type: text -->

Link to relevant Civilization, Faction, or Historical Era templates.

Questions:

- When was this technology developed and primarily used?

#### Current Status & Rarity
<!-- path: lost-technology.lost_technology_identification_overview.current_status_rarity | type: text -->

Questions:

- How many known instances exist?

Examples:

- Completely lost
- Rumored to exist
- Fragmented remnants
- Rediscovered but not understood
- In limited use by a few
- Actively suppressed
- Considered mythical

#### Dominant Impression/Immediate Atmosphere
<!-- path: lost-technology.lost_technology_identification_overview.dominant_impression_immediate_atmosphere | type: text -->

Examples:

- Awe-inspiring
- Terrifying
- Enigmatic
- Dangerous
- Beautiful
- Grotesque
- A source of hope
- A harbinger of doom

## Function, Mechanics & Capabilities
<!-- section: lost-technology.function_mechanics_capabilities -->

#### Intended Purpose & Core Function
<!-- path: lost-technology.function_mechanics_capabilities.intended_purpose_core_function | type: text -->

Questions:

- What was this technology designed to do?
- What problem did it solve or what capability did it provide?

#### Known & Suspected Capabilities
<!-- path: lost-technology.function_mechanics_capabilities.known_suspected_capabilities | type: text -->

Detail its primary and secondary effects.

Questions:

- How powerful is it?
- What are its limitations?

Examples:

- Generates a localized anti-gravity field capable of lifting 100 tons
- Can broadcast thoughts directly into the minds of any sentient being within 10 miles
- Converts ambient psychic energy into destructive force
- Can repair organic tissue with a high degree of fidelity, but requires a living sacrifice

#### Underlying Principles / Theoretical Basis
<!-- path: lost-technology.function_mechanics_capabilities.underlying_principles_theoretical_basis | type: text -->

Is it based on forgotten physics, advanced magic, esoteric biological processes, or a combination?

Examples:

- Harnesses zero-point energy
- Manipulates the fundamental forces of reality
- Utilizes symbiotic alien biology
- Draws power from a different dimension

#### Known Components & How it Operates (If Fragmented/Partial Knowledge)
<!-- path: lost-technology.function_mechanics_capabilities.known_components_how_it_operates_if | type: text -->

Questions:

- What are its visible parts?
- What are the known (or guessed) steps to activate or control it?

Examples:

- Requires a rare crystal power source
- Activated by a complex mental command sequence
- Responds only to a specific genetic signature

#### Energy Source & Consumption
<!-- path: lost-technology.function_mechanics_capabilities.energy_source_consumption | type: text -->

Questions:

- How is it powered?
- Is it sustainable, requiring rare fuel, or self-sufficient?
- Does its use have environmental or magical consequences?

#### Limitations, Risks & Drawbacks
<!-- path: lost-technology.function_mechanics_capabilities.limitations_risks_drawbacks | type: text -->

What are the dangers of using or interacting with it?

Questions:

- What are its weaknesses?

Examples:

- Overheats and explodes if overcharged
- Causes severe mental degradation in users
- Attracts predatory extra-dimensional entities
- Its waste products are highly toxic or magically corrupting

## Physical Description & Appearance
<!-- section: lost-technology.physical_description_appearance -->

#### Visual Appearance & Key Features
<!-- path: lost-technology.physical_description_appearance.visual_appearance_key_features | type: text -->

Describe its form, materials, approximate size, specific distinguishing marks, inscriptions, or unique aesthetic.

Questions:

- What makes it visually striking or unsettling?

Examples:

- A seamless black obelisk, humming with faint internal light
- An intricate clockwork device of polished brass and glowing arcane symbols
- A pulsating organic mass covered in crystalline growths

#### Materials & Construction
<!-- path: lost-technology.physical_description_appearance.materials_construction | type: text -->

Questions:

- Does its construction defy current understanding of engineering or magic?

Examples:

- Unknown alloys
- Magically imbued stone
- Living metal
- Bone
- Impossibly complex clockwork
- Pure energy constructs
- Alien bioplastics

#### Condition & Deterioration
<!-- path: lost-technology.physical_description_appearance.condition_deterioration | type: text -->

Questions:

- How has time or external forces affected it?

Examples:

- Pristine and active
- Corroded but functional
- Decaying and dangerous
- Inert and purely archaeological

#### Sensory Profile (Beyond Visual)
<!-- path: lost-technology.physical_description_appearance.sensory_profile_beyond_visual | type: text -->

What might one detect when near it?

Examples:

- Eerie hum
- Faint whispers
- Chilling cold
- Strange scent like ozone or blood
- A palpable sense of dread or ancient power

## History, Discovery & Lore
<!-- section: lost-technology.history_discovery_lore -->

#### Genesis & Purpose in its Original Era
<!-- path: lost-technology.history_discovery_lore.genesis_purpose_in_its_original_era | type: text -->

Questions:

- What was its role in the civilization that created it?
- Was it widespread, or a unique prototype?

#### How was it "Lost"?
<!-- path: lost-technology.history_discovery_lore.how_was_it_lost | type: text -->

Questions:

- How was it "Lost"?

Examples:

- Cataclysm
- Intentional destruction/sealing
- Forgotten over time
- Hidden away
- Creators vanished

#### Discovery / Rediscovery
<!-- path: lost-technology.history_discovery_lore.discovery_rediscovery | type: text -->

(Link to relevant Character, Faction, or Event entries).

Questions:

- When, where, and by whom was it found?
- What were the circumstances?

#### Impact of Discovery
<!-- path: lost-technology.history_discovery_lore.impact_of_discovery | type: text -->

How did its rediscovery (or even rumor of it) affect the world, specific factions, or individuals?

Examples:

- Sparked a gold rush
- Ignited a war
- Led to a new religion
- Caused widespread panic
- Enabled a breakthrough

#### Legends, Myths & Rumors
<!-- path: lost-technology.history_discovery_lore.legends_myths_rumors | type: text -->

(Link to relevant Myth & Legend entries).

Questions:

- What tales, often distorted, are told about this technology?
- How do they differ from the truth?

#### Known Attempts at Understanding or Exploitation
<!-- path: lost-technology.history_discovery_lore.known_attempts_at_understanding_or | type: text -->

Questions:

- Who has tried to use, reverse-engineer, or control it?
- What were the outcomes (successes, failures, tragedies)?

## Ownership, Control & Strategic Importance
<!-- section: lost-technology.ownership_control_strategic_importance -->

#### Current Location & Accessibility
<!-- path: lost-technology.ownership_control_strategic_importance.current_location_accessibility | type: text -->

Questions:

- Where is it now?
- Is it hidden, guarded, publicly displayed, or lost again?
- How difficult is it to access?

#### Controlling Faction/Entity (If Any)
<!-- path: lost-technology.ownership_control_strategic_importance.controlling_faction_entity_if_any | type: text -->

(Link to relevant Faction entries).

Questions:

- Who currently claims or possesses this technology?
- How do they use it?

#### Defenses & Security Measures
<!-- path: lost-technology.ownership_control_strategic_importance.defenses_security_measures | type: text -->

What protects it?

Examples:

- Ancient wards
- Modern military defenses
- Natural hazards
- Internal security systems
- Dangerous creatures
- Curses
- Its own inherent dangers

#### Strategic Value
<!-- path: lost-technology.ownership_control_strategic_importance.strategic_value | type: text -->

Why is this technology important?

Examples:

- Can change the course of a war
- Offers limitless power
- Holds forbidden knowledge
- Is the key to escaping a doomed world
- Could eradicate a species

#### Economic/Political Impact
<!-- path: lost-technology.ownership_control_strategic_importance.economic_political_impact | type: text -->

What would be the economic or political ramifications if it fell into the wrong hands, or its secrets were widely understood?

Examples:

- Market collapse
- Shift in global power
- New arms race
- Mass societal change

## Mature Theme Integration & Narrative Hooks
<!-- section: lost-technology.mature_theme_integration_narrative_hooks | flag: shadow -->

#### Corrupting Influence
<!-- path: lost-technology.mature_theme_integration_narrative_hooks.corrupting_influence | type: text -->

Does the technology corrupt its users, its environment, or society?

Examples:

- Power addiction
- Physical/mental decay
- Fostering ruthlessness
- Environmental blight
- Moral compromise

#### Exploitation & Sacrifice
<!-- path: lost-technology.mature_theme_integration_narrative_hooks.exploitation_sacrifice | type: text -->

Questions:

- Does its use require unethical resources, living components, or sentient sacrifices?
- Does it enable forms of oppression, control, or suffering ?

Examples:

- Mind control
- Forced labor
- Biological experimentation
- Torture

#### Forbidden Knowledge & Its Cost
<!-- path: lost-technology.mature_theme_integration_narrative_hooks.forbidden_knowledge_its_cost | type: text -->

Questions:

- Does the technology reveal truths that shatter sanity, undermine societal foundations, or lead to existential despair?
- What are the consequences for those who gain this knowledge?

#### Relics of Atrocity
<!-- path: lost-technology.mature_theme_integration_narrative_hooks.relics_of_atrocity | type: text -->

Questions:

- Was the technology developed for morally reprehensible purposes ?
- Does it bear the scars of past atrocities?

Examples:

- Mass destruction
- Biological warfare
- Slavery
- Psychic manipulation

#### Desire & Temptation
<!-- path: lost-technology.mature_theme_integration_narrative_hooks.desire_temptation | type: text -->

What forbidden desires might the technology fulfill?

Questions:

- What are the prices of these fulfillments?

Examples:

- Immortality
- Ultimate power
- Control over life/death
- Reversal of tragic events
- Ultimate pleasure
- Forbidden knowledge

#### Narrative Role
<!-- path: lost-technology.mature_theme_integration_narrative_hooks.narrative_role | type: text -->

Questions:

- Is it a MacGuffin that drives the plot, a dangerous tool for a protagonist/antagonist, a lingering threat from the past, a symbol of a lost golden age or a forgotten nightmare?
- How can its unique characteristics fuel stories involving mature themes?

## Supporting Details & Visuals
<!-- section: lost-technology.supporting_details_visuals -->

#### Related Codex Entries
<!-- path: lost-technology.supporting_details_visuals.related_codex_entries | type: text -->

Link to relevant Character, Faction, Event, Location, Species, Magic System entries to show interconnectedness.

# Current Technology
<!-- id: modern-technology | category: Technology | kind: template | sig: TEC | sig_status: proposed | origin: source | domains: fiction, real-world -->

*Display name: The Inventor's Forge: A Modern Technology Codex*

Describes a technology in current use or development: function, design, production, access and social effects.

## Technology Identification & Overview
<!-- section: modern-technology.technology_identification_overview -->

#### Core Function & Purpose
<!-- path: modern-technology.technology_identification_overview.core_function_purpose | type: text -->

Questions:

- What is the primary intended use or capability of this technology?
- What problem does it solve, or what new possibilities does it enable?

#### Visual/Auditory Impression
<!-- path: modern-technology.technology_identification_overview.visual_auditory_impression | type: text -->

Describe its appearance (materials, shape, size, color, indicators).

Questions:

- What sounds does it make (humming, whirring, clicking, silent)?
- What is the immediate impression it gives (sleek, utilitarian, intimidating, elegant, clunky, unnerving)?

### Technology Name & Designations
<!-- subsection: modern-technology.technology_identification_overview.technology_name_designations -->

#### Formal Name
<!-- path: modern-technology.technology_identification_overview.technology_name_designations.formal_name | type: text -->

Examples:

- A time-displacement device
- A quantum communication array
- A regenerating synthetic prosthetic

#### Common Name(s) / Nickname(s)
<!-- path: modern-technology.technology_identification_overview.technology_name_designations.common_names_nicknames | type: text -->

Examples:

- The device
- A long-range communication network
- Synth-Arm

#### Model/Series Designation (if applicable)
<!-- path: modern-technology.technology_identification_overview.technology_name_designations.model_series_designation_if_applicable | type: text -->

#### Creator/Manufacturer (if known)
<!-- path: modern-technology.technology_identification_overview.technology_name_designations.creator_manufacturer_if_known | type: text -->

Person (Link to relevant Faction or Organization if applicable).

### Type & Classification
<!-- subsection: modern-technology.technology_identification_overview.type_classification -->

#### Primary Category
<!-- path: modern-technology.technology_identification_overview.type_classification.primary_category | type: text -->

Examples:

- Artificial Intelligence
- Robotics
- Biotechnology
- Energy Generation
- Communication
- Transportation
- Weaponry
- Medical
- Environmental
- Manufacturing
- Cybernetics

#### Sub-Category
<!-- path: modern-technology.technology_identification_overview.type_classification.sub_category | type: text -->

Examples:

- For AI: Sentient AI
- Expert System
- For Robotics: Autonomous Drone
- Android
- For Biotech: Gene Therapy
- Synthetic Organ

#### Maturity/Development Stage
<!-- path: modern-technology.technology_identification_overview.type_classification.maturity_development_stage | type: text -->

Examples:

- Prototype
- Experimental
- Mass-Produced
- Obsolete
- Theoretical

## Mechanics & Operation
<!-- section: modern-technology.mechanics_operation -->

#### Underlying Principles / Scientific Basis
<!-- path: modern-technology.mechanics_operation.underlying_principles_scientific_basis | type: text -->

What scientific or engineering principles allow this technology to function?

Questions:

- Is it based on established science, speculative science, or a unique blend?

Examples:

- Quantum entanglement
- Advanced neural networks
- Zero-point energy
- Genetic engineering
- Advanced electromagnetism

#### Key Components & Materials
<!-- path: modern-technology.mechanics_operation.key_components_materials | type: list -->

What are the crucial parts that make it work?

Questions:

- Are the materials common, rare, synthetic, or exotic?

Examples:

- Fusion core
- Bio-chip
- Specialized alloys
- Neuro-interface
- Quantum processor

#### How It Operates
<!-- path: modern-technology.mechanics_operation.how_it_operates | type: text -->

Provide a simplified explanation of its operational process.

Questions:

- What inputs does it require, and what outputs does it produce?
- Does it require human interaction, or is it largely autonomous?
- If human interaction, what is the interface like?

#### Power Source & Consumption
<!-- path: modern-technology.mechanics_operation.power_source_consumption | type: text -->

How is it powered?

Questions:

- What is its energy consumption like?

Examples:

- Miniaturized fusion reactor
- Long-lasting battery
- Renewable energy
- Exotic energy source

#### Maintenance & Durability
<!-- path: modern-technology.mechanics_operation.maintenance_durability | type: text -->

Questions:

- How durable is it?
- How often does it require maintenance, and what kind?
- Is it easily repaired, or does it require specialized facilities/expertise?

## Societal & Cultural Impact
<!-- section: modern-technology.societal_cultural_impact -->

#### Impact on Daily Life & Social Norms
<!-- path: modern-technology.societal_cultural_impact.impact_on_daily_life_social_norms | type: text -->

Questions:

- How does this technology change how people live, work, and interact?
- Does it create new social customs, anxieties, or forms of leisure/labor?

#### Economic Implications
<!-- path: modern-technology.societal_cultural_impact.economic_implications | type: text -->

Questions:

- What industries does it create, disrupt, or render obsolete?
- Who benefits most from its widespread use?
- Does it exacerbate wealth inequality?
- Does it create new forms of labor exploitation or desperate economic measures?

#### Ethical & Moral Dilemmas
<!-- path: modern-technology.societal_cultural_impact.ethical_moral_dilemmas | type: text -->

Does it blur lines between life and death, natural and artificial, free will and control?

Questions:

- What difficult choices or moral compromises does this technology force upon individuals or society?

Examples:

- Sentient AI rights
- Genetic editing of humans
- Mind uploading

#### Political & Geopolitical Ramifications
<!-- path: modern-technology.societal_cultural_impact.political_geopolitical_ramifications | type: text -->

Questions:

- How does it affect power balances between nations, corporations, or factions?
- Does it become a tool for control, surveillance, warfare, or propaganda?
- Does it lead to international treaties, arms races, or cold wars?

#### Human Relationship to the Technology
<!-- path: modern-technology.societal_cultural_impact.human_relationship_to_the_technology | type: text -->

Does it alter human physiology, psychology, or perception of reality?

Questions:

- Do people widely adopt it, resist it, fear it, worship it, or depend heavily on it?

Examples:

- Pervasive cybernetic implants
- VR addiction
- Digital consciousness

#### Darker Applications & Exploitation
<!-- path: modern-technology.societal_cultural_impact.darker_applications_exploitation | type: text -->

Beyond its intended purpose, how can this technology be misused or exploited?

Questions:

- What are the potential unintended or catastrophic consequences of its failure or malicious use?

Examples:

- Black market sales
- Illegal modifications
- Use in torture or coercion
- Development of new illicit substances/practices
- Surveillance that violates privacy
- Manipulation of consciousness

## Historical Context & Development
<!-- section: modern-technology.historical_context_development -->

#### Origin & Discovery
<!-- path: modern-technology.historical_context_development.origin_discovery | type: text -->

Questions:

- When and how was this technology first conceived or discovered?
- Were there key breakthroughs or individuals involved in its genesis?

#### Major Development Milestones
<!-- path: modern-technology.historical_context_development.major_development_milestones | type: list -->

Outline the significant steps in its development, including challenges and failures.

Questions:

- Were there ethical controversies during its development?

#### Predecessors & Successors
<!-- path: modern-technology.historical_context_development.predecessors_successors | type: text -->

Questions:

- What earlier technologies paved the way for this one?
- What future technologies might it lead to?

#### Controversies or Setbacks in its History
<!-- path: modern-technology.historical_context_development.controversies_or_setbacks_in_its_history | type: text -->

Questions:

- Has it faced public backlash, legal challenges, or catastrophic failures?
- Were there acts of sabotage, corporate espionage, or ethical violations during its development or deployment?

## Current Status & Future Potential
<!-- section: modern-technology.current_status_future_potential -->

#### Current Usage & Prevalence
<!-- path: modern-technology.current_status_future_potential.current_usage_prevalence | type: text -->

Questions:

- How widely adopted is it?
- Is it a luxury, a necessity, or niche?
- Where is it most commonly found?

#### Limitations & Weaknesses
<!-- path: modern-technology.current_status_future_potential.limitations_weaknesses | type: text -->

What are its inherent limitations, flaws, or vulnerabilities?

Examples:

- Energy requirements
- Susceptibility to EMP
- Ethical considerations limiting its full potential
- Psychological toll on users
- Limited processing power

#### Future Development & Research
<!-- path: modern-technology.current_status_future_potential.future_development_research | type: text -->

Questions:

- What are the next anticipated stages of its development?
- Are there ongoing research efforts to improve or expand its capabilities?

#### Long-Term Impact
<!-- path: modern-technology.current_status_future_potential.long_term_impact | type: text -->

Questions:

- What is its projected long-term effect on the world, society, or even the human species?
- Does it lead to a utopian or dystopian future, or something more nuanced?

## Narrative Hooks & Potential
<!-- section: modern-technology.narrative_hooks_potential -->

#### Primary Inherent Conflicts or Mysteries
<!-- path: modern-technology.narrative_hooks_potential.primary_inherent_conflicts_or_mysteries | type: list -->

Questions:

- What central tensions, unanswered questions, or inherent dangers define this technology?

#### Narrative Hooks
<!-- path: modern-technology.narrative_hooks_potential.hooks_for_exploration_adventure_or | type: text -->

What kinds of quests, mysteries, or conflicts can arise from this technology's existence?

Examples:

- Retrieving a lost prototype
- Exposing corporate malpractice
- Dealing with a rogue AI
- Surviving a technological collapse

#### How Can This Technology Fuel Stories Involving Mature Themes?
<!-- path: modern-technology.narrative_hooks_potential.how_can_this_technology_fuel_stories | type: text | flag: shadow -->

Questions:

- How Can This Technology Fuel Stories Involving Mature Themes?

Examples:

- Exploring the moral degradation caused by unchecked technological power
- The dehumanizing effects of advanced cybernetics
- The psychological trauma induced by invasive neuro-tech
- The pervasive surveillance and loss of privacy
- The commodification of human experiences or bodies through advanced tech
- The desperate measures taken for technological survival

# Biotechnology
<!-- id: biotechnology | category: Technology | kind: template | sig: BIO | sig_status: proposed | origin: source | domains: fiction, real-world -->

*Display name: Bio-Tech Compendium: Engineering Life*

Describes a biological technology or engineered organism: function, creation, applications, risks and ethics.

## Bio-Tech Identification & Overview
<!-- section: biotechnology.bio_tech_identification_overview -->

#### Bio-Tech Name & Designations
<!-- path: biotechnology.bio_tech_identification_overview.bio_tech_name_designations | type: text -->

Formal name, common names, project code names, and any colloquialisms.

#### Type & Classification
<!-- path: biotechnology.bio_tech_identification_overview.type_classification | type: text -->

Examples:

- Genetic Engineering
- Cybernetic Augmentation
- Bioweapon
- Bio-Synthetic Organism
- Terraforming Agent
- Medical Bio-Tech
- Agricultural Bio-Tech
- Bio-Architecture

#### Purpose & Function
<!-- path: biotechnology.bio_tech_identification_overview.purpose_function | type: text -->

Questions:

- What is the primary intended use or capability of this bio-tech?

#### Current Status & Availability
<!-- path: biotechnology.bio_tech_identification_overview.current_status_availability | type: text -->

Examples:

- Prototype
- Mass-produced
- Experimental
- Black market
- Restricted
- Lost technology
- Widely integrated

#### Dominant Impression/Reputation
<!-- path: biotechnology.bio_tech_identification_overview.dominant_impression_reputation | type: text -->

Examples:

- Revolutionary
- Terrifying
- Life-saving
- Morally ambiguous
- Essential
- Dangerous

## Scientific Principles & Design
<!-- section: biotechnology.scientific_principles_design -->

#### Core Biological Components
<!-- path: biotechnology.scientific_principles_design.core_biological_components | type: text -->

What biological elements are central to its function?

Examples:

- Specific genes
- Engineered cells
- Symbiotic organisms
- Neural tissue
- Synthetic proteins

#### Core Technological Components
<!-- path: biotechnology.scientific_principles_design.core_technological_components | type: text -->

What mechanical, electronic, or synthetic elements are integrated?

Examples:

- Nanites
- Microprocessors
- Energy conduits
- Synthetic matrices
- Hardlight emitters

#### Mechanism of Action
<!-- path: biotechnology.scientific_principles_design.mechanism_of_action | type: text -->

How does it work on a fundamental level?

Examples:

- Does it alter DNA
- Stimulate neural pathways
- Create new organic compounds
- Interface with existing biology?

#### Required Resources/Ingredients
<!-- path: biotechnology.scientific_principles_design.required_resources_ingredients | type: text -->

Questions:

- What raw materials, energy sources, or rare biological components are needed for its creation or maintenance?

#### Fabrication/Growth Process
<!-- path: biotechnology.scientific_principles_design.fabrication_growth_process | type: text -->

How is it created?

Examples:

- Grown in vats
- Surgically implanted
- Self-assembling
- Requiring specific environmental conditions
- Complex genetic sequencing

#### Design Philosophy
<!-- path: biotechnology.scientific_principles_design.design_philosophy | type: text -->

What principles guided its creation?

Examples:

- Efficiency
- Elegance
- Resilience
- Minimal invasiveness
- Maximum destructive potential
- Symbiosis

## Capabilities, Limitations & Side Effects
<!-- section: biotechnology.capabilities_limitations_side_effects -->

#### Primary Capabilities & Benefits
<!-- path: biotechnology.capabilities_limitations_side_effects.primary_capabilities_benefits | type: list -->

What problems does it solve?

Questions:

- What can it do?

Examples:

- Enhanced strength
- Disease immunity
- Terraforming barren worlds
- Creating new food sources
- Mind control

#### Known Limitations
<!-- path: biotechnology.capabilities_limitations_side_effects.known_limitations | type: text -->

What are its inherent weaknesses or constraints?

Examples:

- Requires constant maintenance
- Susceptible to specific EMPs
- Limited lifespan
- High energy consumption
- Psychological side effects

#### Side Effects & Unintended Consequences
<!-- path: biotechnology.capabilities_limitations_side_effects.side_effects_unintended_consequences | type: text -->

What unforeseen or undesirable outcomes can occur?

Examples:

- Mutation
- Addiction
- Rejection
- Ecosystem disruption
- New diseases
- Societal stratification
- Loss of humanity

#### Reversibility/Removability
<!-- path: biotechnology.capabilities_limitations_side_effects.reversibility_removability | type: text -->

Questions:

- Can it be undone or removed?
- What are the risks of doing so?

#### Interoperability
<!-- path: biotechnology.capabilities_limitations_side_effects.interoperability | type: text -->

Questions:

- Does it interact with other technologies or biological systems?
- Are there compatibility issues?

## Ethical, Societal & Political Impact
<!-- section: biotechnology.ethical_societal_political_impact -->

#### Moral & Ethical Considerations
<!-- path: biotechnology.ethical_societal_political_impact.moral_ethical_considerations | type: text -->

What are the major ethical debates surrounding this bio-tech?

Examples:

- Playing God
- Defining humanity
- Consent
- Sentience
- Exploitation
- Commodification of life

#### Impact on Society & Culture
<!-- path: biotechnology.ethical_societal_political_impact.impact_on_society_culture | type: text -->

How has it changed daily life, social structures, class divides, or cultural norms?

Examples:

- Creation of a new underclass/overclass
- Normalization of extreme body modification
- New forms of entertainment or control

#### Economic Impact
<!-- path: biotechnology.ethical_societal_political_impact.economic_impact | type: text -->

How does it affect resource distribution, labor markets, or economic stability?

Questions:

- Who profits from it?

Examples:

- Creation of new industries
- Collapse of old ones
- Wealth disparity

#### Political & Geopolitical Implications
<!-- path: biotechnology.ethical_societal_political_impact.political_geopolitical_implications | type: text -->

Questions:

- How does it affect power dynamics between nations, factions, or corporations?
- Is it a tool of state control, rebellion, or espionage?

#### Legal Status & Regulation
<!-- path: biotechnology.ethical_societal_political_impact.legal_status_regulation | type: text -->

Questions:

- What laws govern its use, creation, or ownership?
- Is it legal everywhere, or restricted?
- Are there ongoing legal battles?

#### Public Perception
<!-- path: biotechnology.ethical_societal_political_impact.public_perception | type: text -->

How is it generally viewed by the common populace?

Examples:

- Feared
- Embraced
- Misunderstood
- Revered
- Reviled

## History, Development & Notable Users
<!-- section: biotechnology.history_development_notable_users -->

#### Origin & Discovery/Invention
<!-- path: biotechnology.history_development_notable_users.origin_discovery_invention | type: text -->

Questions:

- How did this bio-tech come into being?
- Who or what was responsible for its creation?

#### Key Developmental Milestones
<!-- path: biotechnology.history_development_notable_users.key_developmental_milestones | type: list -->

Questions:

- What were the critical breakthroughs or failures in its development?

#### Major Figures/Organizations Involved
<!-- path: biotechnology.history_development_notable_users.major_figures_organizations_involved | type: text -->

Examples:

- Maverick scientists
- Powerful corporations
- Military divisions
- Religious orders
- Criminal syndicates

#### Notable Users or Applications
<!-- path: biotechnology.history_development_notable_users.notable_users_or_applications | type: list -->

Questions:

- Who are the most famous (or infamous) individuals or groups who use this bio-tech?
- What significant events were shaped by its use?

#### Conflicts or Controversies
<!-- path: biotechnology.history_development_notable_users.conflicts_or_controversies | type: text -->

Questions:

- What wars, moral crusades, or societal upheavals has this bio-tech caused or been central to?

## Mature Theme Integration & Narrative Hooks
<!-- section: biotechnology.mature_theme_integration_narrative_hooks | flag: shadow -->

#### Exploration of Bodily Autonomy & Consent
<!-- path: biotechnology.mature_theme_integration_narrative_hooks.exploration_of_bodily_autonomy_consent | type: text -->

Questions:

- Does the bio-tech raise questions about control over one's own body, forced augmentation, or irreversible changes without full consent?

#### Depiction of Addiction & Dependence
<!-- path: biotechnology.mature_theme_integration_narrative_hooks.depiction_of_addiction_dependence | type: text -->

Questions:

- Can users become physically, psychologically, or morally addicted to its effects or the sensations it provides?

#### The Grotesque & Body Horror
<!-- path: biotechnology.mature_theme_integration_narrative_hooks.the_grotesque_body_horror | type: text -->

Questions:

- Does the bio-tech involve disturbing physical transformations, the blending of incompatible elements, or the blurring of boundaries between living and dead, natural and artificial, in a viscerally unsettling way?

#### Exploitation & Commodification of Life
<!-- path: biotechnology.mature_theme_integration_narrative_hooks.exploitation_commodification_of_life | type: text -->

Questions:

- Is the bio-tech dependent on the exploitation of sentient or semi-sentient life forms, or does it lead to the creation of beings for a specific, often unethical, purpose ?

Examples:

- Disposable labor
- Living weapons
- Pleasure constructs

#### Power & Corruption
<!-- path: biotechnology.mature_theme_integration_narrative_hooks.power_corruption | type: text -->

Questions:

- How does the bio-tech amplify power, and how does that power corrupt its users or creators?
- Does it enable new forms of societal control, surveillance, or oppression?

#### Moral Compromise & The Cost of Progress
<!-- path: biotechnology.mature_theme_integration_narrative_hooks.moral_compromise_the_cost_of_progress | type: text -->

Questions:

- What ethical lines were crossed in its creation?
- What unspeakable acts were committed in its pursuit or application?

#### Psychological & Existential Impact
<!-- path: biotechnology.mature_theme_integration_narrative_hooks.psychological_existential_impact | type: text -->

Questions:

- Does it fundamentally alter identity, memory, emotion, or the human psyche in ways that are unsettling or lead to existential dread?

#### Narrative Hooks
<!-- path: biotechnology.mature_theme_integration_narrative_hooks.narrative_hooks | type: text -->

What specific stories, conflicts, or character arcs can be driven by this bio-tech?

Examples:

- A quest to cure a bio-engineered plague
- A rebellion against a bio-augmented tyranny
- A personal struggle with addiction to an enhancement
- The discovery of a terrifying truth about its origin

# Vehicle
<!-- id: vehicle | category: Technology | kind: template | sig: VEH | sig_status: catalog | origin: source | domains: fiction, real-world -->

*Display name: The Vehicle Codex: A Garage & Drydock Guide*

Describes a significant vehicle, vessel or craft: specifications, systems, crew, history and narrative role.

## Vehicle Identification
<!-- section: vehicle.vehicle_identification -->

#### Vehicle Model / Class
<!-- path: vehicle.vehicle_identification.vehicle_model_class | type: text -->

Examples:

- {class name}-class light freighter
- {model number} desert landspeeder
- {class name}-class airship

#### Vehicle Type
<!-- path: vehicle.vehicle_identification.vehicle_type | type: text -->

A broad classification.

Examples:

- Starship
- Ground Vehicle
- Walker
- Airship
- Sea Vessel
- Submersible

#### Manufacturer / Culture of Origin
<!-- path: vehicle.vehicle_identification.manufacturer_culture_of_origin | type: link -->

Link to a Faction / Group template or Culture template.

Questions:

- Who builds it?

Links to: `faction`, `culture`

#### Tech Level (TL)
<!-- path: vehicle.vehicle_identification.tech_level_tl | type: text -->

The technological sophistication of the vehicle.

#### Summary
<!-- path: vehicle.vehicle_identification.summary | type: text -->

A one-sentence pitch.

Examples:

- A rugged, heavily-armed patrol craft used by pirates and planetary defense forces alike

## Physical Specifications
<!-- section: vehicle.physical_specifications -->

#### Dimensions & Mass
<!-- path: vehicle.physical_specifications.dimensions_mass | type: text -->

Length, width, height, and standard tonnage.

#### Appearance & Layout
<!-- path: vehicle.physical_specifications.appearance_layout | type: text -->

A general description of its aesthetic and a brief overview of its interior layout.

Examples:

- Cramped and utilitarian
- Sleek and aerodynamic
- Bulky and industrial

#### Cargo Capacity
<!-- path: vehicle.physical_specifications.cargo_capacity | type: text -->

In tons, cubic meters, or other relevant units.

### Crew & Capacity
<!-- subsection: vehicle.physical_specifications.crew_capacity -->

#### Minimum / Optimal Crew
<!-- path: vehicle.physical_specifications.crew_capacity.minimum_optimal_crew | type: text -->

#### Passenger / Troop Capacity
<!-- path: vehicle.physical_specifications.crew_capacity.passenger_troop_capacity | type: text -->

## Performance & Propulsion
<!-- section: vehicle.performance_propulsion -->

#### Propulsion System
<!-- path: vehicle.performance_propulsion.propulsion_system | type: text -->

Questions:

- How does it move?

Examples:

- Twin Ion Engines
- Grav-repulsorlift
- Clockwork Legs
- Energy-charged sails

#### Power Source
<!-- path: vehicle.performance_propulsion.power_source | type: text -->

Examples:

- Miniature Fusion Reactor
- An energy-storing crystal
- Coal-fired steam engine

#### Maximum Speed & Maneuverability
<!-- path: vehicle.performance_propulsion.maximum_speed_maneuverability | type: text -->

Its top speed in its intended environment and a general rating for its agility.

Examples:

- Poor
- Average
- Excellent

#### FTL Drive (if applicable)
<!-- path: vehicle.performance_propulsion.ftl_drive_if_applicable | type: text -->

Type and speed rating of its faster-than-light system.

## Armaments & Defenses
<!-- section: vehicle.armaments_defenses -->

#### Weapon Systems
<!-- path: vehicle.armaments_defenses.weapon_systems | type: list -->

A list of its mounted weapons and their emplacements.

Examples:

- 2x Forward Laser Cannons
- 1x Dorsal Point-Defense Turret
- 6x Proton Torpedo Tubes

#### Defensive Systems
<!-- path: vehicle.armaments_defenses.defensive_systems | type: text -->

Examples:

- Shield Generators
- Heavy Armor Plating
- Electronic Countermeasures (ECM)
- Stealth Systems

#### TTRPG Stat Block
<!-- path: vehicle.armaments_defenses.ttrpg_stat_block | type: text -->

A dedicated space for core game stats like Hull Points/HP, Armor Class/Defense, Shield Points, Speed, etc.

## Key Systems & Modules
<!-- section: vehicle.key_systems_modules -->

#### Sensors & Communications
<!-- path: vehicle.key_systems_modules.sensors_communications | type: text -->

The range and capability of its scanners and comms arrays.

#### Life Support & Accommodations
<!-- path: vehicle.key_systems_modules.life_support_accommodations | type: text -->

The quality of life for the crew and passengers.

#### Notable Sub-systems
<!-- path: vehicle.key_systems_modules.notable_sub_systems | type: list -->

Questions:

- Any other special features or modules?

Examples:

- Medical Bay
- Onboard Workshop
- Detachable Escape Pods
- Smuggling Compartments
- Cloaking Device

## Narrative Data
<!-- section: vehicle.narrative_data -->

#### History & Common Use
<!-- path: vehicle.narrative_data.history_common_use | type: text -->

The vehicle's design history, famous models, and its typical role in the world.

Examples:

- The workhorse of the outer frontier shipping lanes
- A luxury transport for nobles

#### Strengths & Weaknesses (Narrative)
<!-- path: vehicle.narrative_data.strengths_weaknesses_narrative | type: text -->

Questions:

- What is its reputation?

Examples:

- Legendarily reliable and easy to repair
- Notoriously fuel-hungry
- Its advanced parts are incredibly rare and expensive

#### Narrative Hooks
<!-- path: vehicle.narrative_data.narrative_hooks | type: list -->

List 2-3 adventure ideas involving this vehicle.

Examples:

- A 'heist' mission to steal a prototype
- A 'delivery' mission using this beat-up but capable ship
- A 'survival' mission after crash-landing

## Media
<!-- block: media -->

- a schematic, blueprint, or illustration of the vehicle

# Magic System
<!-- id: magic-system | category: Magic & Supernatural Systems | kind: template | sig: MGS | sig_status: source | origin: source | domains: fiction, games -->

*Display name: Magic System Template*

Defines a supernatural or magic system: source, rules, users, limits, costs and effect on society.

## Basic Information
<!-- section: magic-system.basic_information -->

#### System Name
<!-- path: magic-system.basic_information.system_name | type: text -->

#### Source of Magic
<!-- path: magic-system.basic_information.source_of_magic | type: text -->

Examples:

- Divine
- Natural
- Internal
- Artifact-based

#### Users of Magic
<!-- path: magic-system.basic_information.users_of_magic | type: text -->

Questions:

- Who can use it?
- Are they born with it, or do they learn it?

#### Restrictions/Limitations
<!-- path: magic-system.basic_information.restrictions_limitations | type: text -->

Questions:

- What can't magic do?
- Are there costs or consequences?

#### Public Knowledge/Acceptance
<!-- path: magic-system.basic_information.public_knowledge_acceptance | type: text -->

Questions:

- Is magic common knowledge?
- Is it feared, respected, or hidden?

#### Power Level
<!-- path: magic-system.basic_information.power_level | type: text -->

Weak, moderate, powerful, godlike.

#### Overall Aesthetic
<!-- path: magic-system.basic_information.overall_aesthetic | type: text -->

Subtle, flashy, dangerous, elegant.

## Mechanics of Magic
<!-- section: magic-system.mechanics_of_magic -->

#### Method of Activation
<!-- path: magic-system.mechanics_of_magic.method_of_activation | type: text -->

Words, gestures, rituals, emotions, objects.

#### Fuel/Cost of Magic
<!-- path: magic-system.mechanics_of_magic.fuel_cost_of_magic | type: text -->

Mana, life force, sacrifices, time, mental strain.

#### Learning Process
<!-- path: magic-system.mechanics_of_magic.learning_process | type: text -->

Formal training, innate talent, divine gift, experimentation.

#### Types of Magic/Spells
<!-- path: magic-system.mechanics_of_magic.types_of_magic_spells | type: text -->

Elemental, healing, illusions, summoning, divination.

#### Casting Speed
<!-- path: magic-system.mechanics_of_magic.casting_speed | type: text -->

Instantaneous, slow, requires preparation.

#### Range
<!-- path: magic-system.mechanics_of_magic.range | type: text -->

Touch, short, long, unlimited.

#### Duration
<!-- path: magic-system.mechanics_of_magic.duration | type: text -->

Temporary, permanent, concentration-based.

#### Complexity
<!-- path: magic-system.mechanics_of_magic.complexity | type: text -->

Simple, complex, requires specific conditions.

#### Interactions with Technology
<!-- path: magic-system.mechanics_of_magic.interactions_with_technology | type: text -->

Questions:

- Does magic interfere with technology?
- Can they be combined?

## Limitations and Consequences
<!-- section: magic-system.limitations_and_consequences -->

#### Physical Limitations
<!-- path: magic-system.limitations_and_consequences.physical_limitations | type: text -->

Fatigue, strain, sickness.

#### Mental Limitations
<!-- path: magic-system.limitations_and_consequences.mental_limitations | type: text -->

Sanity loss, memory loss, emotional drain.

#### Ethical Limitations
<!-- path: magic-system.limitations_and_consequences.ethical_limitations | type: text -->

Laws, taboos, moral dilemmas.

#### Magical Repercussions
<!-- path: magic-system.limitations_and_consequences.magical_repercussions | type: text -->

Backlash, wild magic, corruption.

#### Environmental Impact
<!-- path: magic-system.limitations_and_consequences.environmental_impact | type: text -->

Questions:

- Does magic alter the environment?
- How?

#### Countermeasures
<!-- path: magic-system.limitations_and_consequences.countermeasures | type: text -->

Questions:

- Is there magic that cancels out or resists other magic?

#### Specific Weaknesses
<!-- path: magic-system.limitations_and_consequences.specific_weaknesses | type: text -->

Vulnerabilities to certain substances, conditions, or attacks.

## Lore and History
<!-- section: magic-system.lore_and_history -->

#### Origin of Magic
<!-- path: magic-system.lore_and_history.origin_of_magic | type: text -->

Questions:

- How did magic come to exist in the world?

#### Historical Events Involving Magic
<!-- path: magic-system.lore_and_history.historical_events_involving_magic | type: text -->

Wars, discoveries, revolutions.

#### Famous Magic Users
<!-- path: magic-system.lore_and_history.famous_magic_users | type: text -->

Their stories, achievements, and mistakes.

#### Magical Artifacts/Relics
<!-- path: magic-system.lore_and_history.magical_artifacts_relics | type: text -->

Their powers, history, and current locations.

#### Secret Societies/Organizations
<!-- path: magic-system.lore_and_history.secret_societies_organizations | type: text -->

Their goals, methods, and influence.

#### Prophecies/Legends
<!-- path: magic-system.lore_and_history.prophecies_legends | type: text -->

Relating to magic.

#### Evolution of Magic
<!-- path: magic-system.lore_and_history.evolution_of_magic | type: text -->

Questions:

- How has magic changed over time?

## Visual/Sensory Effects
<!-- section: magic-system.visual_sensory_effects -->

#### Visual Manifestations
<!-- path: magic-system.visual_sensory_effects.visual_manifestations | type: text -->

Colors, light, symbols, shapes.

#### Sound Effects
<!-- path: magic-system.visual_sensory_effects.sound_effects | type: text -->

Chants, hums, explosions.

#### Smells
<!-- path: magic-system.visual_sensory_effects.smells | type: text -->

Incense, ozone, decay.

#### Physical Sensations
<!-- path: magic-system.visual_sensory_effects.physical_sensations | type: text -->

Warmth, cold, tingling, pressure.

#### Aesthetic Style
<!-- path: magic-system.visual_sensory_effects.aesthetic_style | type: text -->

Elegant, brutal, whimsical, scientific.

## Social Impact
<!-- section: magic-system.social_impact -->

#### Role in Society
<!-- path: magic-system.social_impact.role_in_society | type: text -->

Used for defense, agriculture, healing, entertainment.

#### Status of Magic Users
<!-- path: magic-system.social_impact.status_of_magic_users | type: text -->

Feared, respected, integrated, segregated.

#### Education/Training
<!-- path: magic-system.social_impact.education_training | type: text -->

Formal schools, apprenticeships, self-study.

#### Regulation of Magic
<!-- path: magic-system.social_impact.regulation_of_magic | type: text -->

Laws, guilds, councils.

#### Impact on Economy
<!-- path: magic-system.social_impact.impact_on_economy | type: text -->

Magic-based industries, magical resources.

#### Religious Interpretations
<!-- path: magic-system.social_impact.religious_interpretations | type: text -->

Questions:

- Is magic seen as divine?
- Demonic?

## Strengths and Weaknesses
<!-- section: magic-system.strengths_and_weaknesses -->

#### Strengths
<!-- path: magic-system.strengths_and_weaknesses.strengths | type: text -->

Questions:

- What is magic exceptionally good at?

#### Weaknesses
<!-- path: magic-system.strengths_and_weaknesses.weaknesses | type: text -->

Questions:

- What is magic ineffective against or vulnerable to?

## Notes
<!-- section: magic-system.notes -->

#### Start with the Core Idea
<!-- path: magic-system.notes.start_with_the_core_idea | type: text -->

This initial spark will guide your development.

Questions:

- What's the fundamental concept behind your magic?
- Is it tied to nature, gods, emotions, technology?

#### Define the Source
<!-- path: magic-system.notes.define_the_source | type: text -->

The source dictates its availability and limitations.

Questions:

- Where does the magic come from?
- Is it innate, learned, channeled, or granted?

#### Establish Limitations and Costs
<!-- path: magic-system.notes.establish_limitations_and_costs | type: text -->

A magic system without clear limitations feels overpowered and less compelling. Costs (physical, mental, ethical, or resource-based) add depth and stakes.

Questions:

- What can magic not do?
- What are the consequences of using it?

#### Consider the Users
<!-- path: magic-system.notes.consider_the_users | type: text -->

This influences the social structure of the setting.

Questions:

- Who can use magic?
- Is it a select few, everyone, or a specific lineage?
- How do they learn or access it?

#### Determine its Impact
<!-- path: magic-system.notes.determine_its_impact | type: text -->

Questions:

- How does magic affect the setting's society, economy, history, and environment?
- Does it solve problems, create new ones, or both?

#### Mechanics are Key
<!-- path: magic-system.notes.mechanics_are_key | type: text -->

Consistent mechanics make the system feel believable.

Questions:

- How is magic activated?
- What are the types of spells or abilities?
- How fast, far, and long can it be used?

#### Visual and Sensory Effects
<!-- path: magic-system.notes.visual_and_sensory_effects | type: text -->

These details bring the system to life for your audience.

Questions:

- What does magic look, sound, smell, and feel like when it's being used?

#### Lore and History
<!-- path: magic-system.notes.lore_and_history | type: text -->

This adds richness and depth.

Questions:

- How did magic originate in the setting?
- Are there famous magic users, historical events, or ancient artifacts tied to it?

#### Strengths and Weaknesses
<!-- path: magic-system.notes.strengths_and_weaknesses | type: text -->

This creates opportunities for conflict and clever solutions.

Questions:

- What is your magic system exceptionally good at?
- What is it vulnerable to or ineffective against?

#### Avoid Deus Ex Machina
<!-- path: magic-system.notes.avoid_deus_ex_machina | type: text -->

Don't use magic as a convenient solution to plot holes. Its rules should be consistent and its limitations respected.

#### Iterate and Refine
<!-- path: magic-system.notes.iterate_and_refine | type: text -->

Magic system building is an iterative process. Don't be afraid to revise, add, or remove elements as the setting develops.

#### Test It Out
<!-- path: magic-system.notes.test_it_out | type: text -->

Put your magic system to the test. This helps identify inconsistencies.

Questions:

- How would characters use it in different scenarios?
- What challenges would they face?

# Magic Source
<!-- id: magic-source | category: Magic & Supernatural Systems | kind: template | sig: SRC | sig_status: catalog | origin: source | domains: fiction -->

*Display name: The Wellspring of Power: A Magic Source Template*

Describes one source of supernatural power: nature, access, how it is channeled, its costs and who controls it.

## Source Identification & Overview
<!-- section: magic-source.source_identification_overview -->

#### Name & Designations
<!-- path: magic-source.source_identification_overview.name_designations | type: text -->

Formal name, common names used by practitioners or laypeople, poetic titles, historical names.

Examples:

- A rare flowering event
- A central power core
- A network of mine tunnels
- A time-recording tapestry
- A sealed well

#### Type of Magic Source
<!-- path: magic-source.source_identification_overview.type_of_magic_source | type: text -->

Examples:

- Natural Ley Line Network
- Ancient Artifact
- Sentient Entity
- Planar Conjunction
- Environmental Anomaly
- Divine Blessing/Curse
- Technological Singularity
- Psychic Resonance
- Living Organism
- Abstract Concept

#### Location & Origin
<!-- path: magic-source.source_identification_overview.location_origin | type: link -->

(Link to relevant Place or Celestial POI entries). What is its ultimate origin?

Questions:

- Where does this source physically manifest (if applicable)?

Examples:

- Primordial creation
- Result of a cataclysm
- Gift from a deity
- Emergent property of the world
- Built by an ancient civilization

Links to: `celestial-poi`

#### Accessibility & Rarity
<!-- path: magic-source.source_identification_overview.accessibility_rarity | type: text -->

Questions:

- Is this source common, rare, unique, or actively hidden/guarded?
- Is access easy, difficult, or dangerous?

#### Dominant Impression/Immediate Atmosphere
<!-- path: magic-source.source_identification_overview.dominant_impression_immediate_atmosphere | type: text -->

Examples:

- Overwhelmingly potent and dangerous
- Serene and life-giving
- Subtly insidious
- Wildly unpredictable
- Ancient and decaying
- Vibrant and untamed

## Fundamental Nature & Mechanics
<!-- section: magic-source.fundamental_nature_mechanics -->

#### Core Properties & Characteristics
<!-- path: magic-source.fundamental_nature_mechanics.core_properties_characteristics | type: text -->

What is the raw "stuff" of this magic source? How does it function at its most basic level?

Examples:

- Mana
- Raw elemental energy
- Psychic resonance
- Soul-stuff
- Cosmic radiation
- Reality-warping particles
- Divine will
- Primordial chaos
- It radiates energy
- It channels external forces
- It consumes and transforms
- It is a sentient reservoir

#### How Magic is Drawn From/Manipulated
<!-- path: magic-source.fundamental_nature_mechanics.how_magic_is_drawn_from_manipulated | type: text -->

What methods are used to access or control its power?

Questions:

- Are there different schools or traditions of magic that tap into it in distinct ways?

Examples:

- Spells
- Rituals
- Psychic discipline
- Technological interfaces
- Prayer
- Blood sacrifice
- Emotional resonance
- Specific components
- Innate connection

#### Limitations & Drawbacks
<!-- path: magic-source.fundamental_nature_mechanics.limitations_drawbacks | type: text -->

What are the inherent limits of this source? What are the risks or negative consequences of using this magic?

Examples:

- Finite energy
- Requires specific rare components
- Causes corruption
- Demands a price
- Is geographically restricted
- Attracts unwanted attention
- Physical decay
- Madness
- Social ostracization
- Tearing the fabric of reality
- Attracting dangerous entities

#### Unique Phenomena & Anomalies
<!-- path: magic-source.fundamental_nature_mechanics.unique_phenomena_anomalies | type: text -->

Does the source create specific magical effects in its vicinity?

Examples:

- Wild magic zones
- Anti-magic fields
- Spontaneous mutations
- Temporal distortions
- Spectral apparitions
- Persistent illusions

## History, Lore & Evolution
<!-- section: magic-source.history_lore_evolution -->

#### Origin Story & Discovery
<!-- path: magic-source.history_lore_evolution.origin_story_discovery | type: text -->

(Link to relevant Myth and Legend entries).

Questions:

- How was this source discovered or first utilized?
- What myths or legends surround its genesis?

#### Key Historical Periods of Influence
<!-- path: magic-source.history_lore_evolution.key_historical_periods_of_influence | type: text -->

Has its nature or power changed over time?

Questions:

- When was this source most prominently used, exploited, or fought over?

Examples:

- Waxed and waned
- Became corrupted
- Was purified

#### Significant Figures, Groups, or Civilizations Associated
<!-- path: magic-source.history_lore_evolution.significant_figures_groups_or | type: link -->

(Link to relevant Civilization or Faction entries).

Questions:

- Who were its primary users, guardians, exploiters, or victims throughout history?

Links to: `faction`

#### Lingering Legacies, Curses, Blessings, or Unforeseen Consequences
<!-- path: magic-source.history_lore_evolution.lingering_legacies_curses_blessings_or | type: text -->

What lasting impact has this source had on the world, its people, or specific bloodlines/locations?

Examples:

- Created a magical race
- Caused an ancient curse
- Formed a powerful dynasty

## Societal & Cultural Impact
<!-- section: magic-source.societal_cultural_impact -->

#### Influence on Power Structures & Governance
<!-- path: magic-source.societal_cultural_impact.influence_on_power_structures_governance | type: text -->

Questions:

- How does access to or control over this magic source influence political power, social hierarchies, or conflicts between factions?
- Does it empower certain classes, races, or individuals, leading to oppression or tyranny?

#### Role in Religious Beliefs & Practices
<!-- path: magic-source.societal_cultural_impact.role_in_religious_beliefs_practices | type: link -->

(Link to relevant Religion entries).

Questions:

- Is the source revered, feared, or worshipped?
- Are there cults or religions that derive power or dogma from it?
- Are there rituals or ceremonies (potentially involving Mature themes like sacrifice, altered states, or eroticism) tied to its use or veneration?

Links to: `faith`

#### Economic & Resource Value
<!-- path: magic-source.societal_cultural_impact.economic_resource_value | type: text -->

What are the implications of its exploitation?

Questions:

- Is the source a valuable resource?

Examples:

- Drives a black market
- Leads to environmental devastation
- Creates dangerous labor conditions

#### Ethical & Moral Dilemmas
<!-- path: magic-source.societal_cultural_impact.ethical_moral_dilemmas | type: text -->

What moral compromises or forbidden acts are often associated with drawing power from this source?

Questions:

- Does its use lead to societal decay, addiction, or the erosion of traditional values?

Examples:

- Requires life force
- Demands suffering
- Tempts users with forbidden knowledge
- Blurs the lines of consent

#### Impact on Daily Life
<!-- path: magic-source.societal_cultural_impact.impact_on_daily_life | type: text -->

Questions:

- How does the presence of this magic source affect the everyday lives of ordinary people, even those who don't wield magic directly?

## Relationship to Other World Elements
<!-- section: magic-source.relationship_to_other_world_elements -->

#### Interaction with Other Magic Systems
<!-- path: magic-source.relationship_to_other_world_elements.interaction_with_other_magic_systems | type: text -->

Questions:

- Does this source coexist peacefully with, enhance, or conflict with other magic systems in the setting?

#### Influence on Ecosystems & Biology
<!-- path: magic-source.relationship_to_other_world_elements.influence_on_ecosystems_biology | type: text -->

Does the magic from this source affect flora, fauna, or sentient life forms?

Examples:

- Causes mutations
- Creates new species
- Provides nourishment
- Leads to blight

#### Impact on Technology & Science
<!-- path: magic-source.relationship_to_other_world_elements.impact_on_technology_science | type: text -->

Does this magic source interact with, enable, or hinder technological advancement?

Examples:

- Powers unique devices
- Creates anti-tech zones
- Allows for magitech synthesis

## Mysteries, Secrets & Narrative Potential
<!-- section: magic-source.mysteries_secrets_narrative_potential -->

#### What is Still Unknown, Deliberately Concealed, or Lost to Time about this Source?
<!-- path: magic-source.mysteries_secrets_narrative_potential.what_is_still_unknown_deliberately | type: text -->

Questions:

- What is Still Unknown, Deliberately Concealed, or Lost to Time about this Source?

#### Contradictory Accounts, Competing Theories, or Heretical Interpretations
<!-- path: magic-source.mysteries_secrets_narrative_potential.contradictory_accounts_competing | type: text -->

#### Potential for Discovery or Rediscovery & Its Likely Ramifications
<!-- path: magic-source.mysteries_secrets_narrative_potential.potential_for_discovery_or_rediscovery | type: text -->

Questions:

- What would happen if the full truth about this source were revealed or its lost elements found?

#### Narrative Hooks
<!-- path: magic-source.mysteries_secrets_narrative_potential.hooks_for_exploration_adventure_or | type: text -->

What quests, dangers, or moral dilemmas can be built around this magic source?

Examples:

- Seeking to control it
- Severing its influence
- Healing its corruption
- Protecting it from exploitation

# Spell / Ritual
<!-- id: spell | category: Magic & Supernatural Systems | kind: template | sig: SPL | sig_status: source | origin: source | domains: fiction, games -->

*Display name: The Archmage's Grimoire: A Spellcrafting Codex*

Describes a single spell, ritual or supernatural technique: effects, requirements, limits, history and use.

## Spell Identification & Overview
<!-- section: spell.spell_identification_overview -->

#### Core Effect & Purpose
<!-- path: spell.spell_identification_overview.core_effect_purpose | type: text -->

Questions:

- What is the primary, immediate effect of this spell?
- What is its intended purpose or application?

Examples:

- Damage
- Healing
- Protection
- Illusion
- Utility
- Communication
- Transformation

### Spell Name & Designations
<!-- subsection: spell.spell_identification_overview.spell_name_designations -->

#### Formal Name
<!-- path: spell.spell_identification_overview.spell_name_designations.formal_name | type: text -->

Examples:

- An eternal flame (Latin name)
- A creator-deity's voice
- Temporal Recursion Cascade

#### Common Names/Nicknames
<!-- path: spell.spell_identification_overview.spell_name_designations.common_names_nicknames | type: text -->

Examples:

- Fireball
- Time Loop
- The Soul-Drain

#### School/Discipline
<!-- path: spell.spell_identification_overview.spell_name_designations.school_discipline | type: text -->

Examples:

- Evocation
- Abjuration
- Necromancy
- Illusion
- Chronomancy
- Divination
- Psionics
- Elemental
- Divine
- Demonic

#### Rank/Power Level
<!-- path: spell.spell_identification_overview.spell_name_designations.rank_power_level | type: text -->

Examples:

- Cantrip
- Basic
- Intermediate
- Advanced
- Master
- Legendary
- Divine

#### Rarity & Accessibility
<!-- path: spell.spell_identification_overview.spell_name_designations.rarity_accessibility | type: text -->

Questions:

- Is this spell common knowledge, taught in academies, a guarded secret, a lost art, or forbidden knowledge?

#### Spell Type
<!-- path: spell.spell_identification_overview.spell_name_designations.spell_type | type: text -->

Examples:

- Offensive
- Defensive
- Utility
- Ritual
- Polymorph
- Summoning

## Mechanics & Casting
<!-- section: spell.mechanics_casting -->

#### Casting Time
<!-- path: spell.mechanics_casting.casting_time | type: text -->

How long does it take to cast this spell?

Examples:

- Instant
- 1 round
- 1 minute
- 1 hour
- A full day
- A ritual requiring weeks

#### Range & Area of Effect
<!-- path: spell.mechanics_casting.range_area_of_effect | type: text -->

How far can the spell reach? Does it affect a single target, an area, or multiple targets?

Examples:

- Touch
- 30 feet
- Sight
- Planetary
- Interdimensional
- Single creature
- 10-foot radius
- 60-foot cone
- Specific structure

#### Duration
<!-- path: spell.mechanics_casting.duration | type: text -->

How long does the spell's effect last?

Examples:

- Instantaneous
- 1 round
- 1 minute
- 1 hour
- Until dispelled
- Permanent

#### Resistances & Counterplay
<!-- path: spell.mechanics_casting.resistances_counterplay | type: text -->

How can the spell be resisted or negated?

Examples:

- Saving throws
- Magical resistance
- Specific wards
- Anti-magic fields
- Counter-spells
- Breaking concentration

### Components
<!-- subsection: spell.mechanics_casting.components -->

#### Verbal (Incantation)
<!-- path: spell.mechanics_casting.components.verbal_incantation | type: text -->

Questions:

- What words, phrases, or vocalizations are required?
- Is it a short command, a complex chant, or a whispered secret?

#### Somatic (Gestures)
<!-- path: spell.mechanics_casting.components.somatic_gestures | type: text -->

Questions:

- What hand movements, body postures, or dances are necessary?
- Are they subtle or grand?

#### Material
<!-- path: spell.mechanics_casting.components.material | type: text -->

What physical objects are consumed or required?

Questions:

- Are they mundane or rare?

Examples:

- Bat guano
- Rare gems
- Specific herbs
- A lock of hair
- A drop of blood
- A living creature's eye

#### Focus (Optional)
<!-- path: spell.mechanics_casting.components.focus_optional | type: text -->

What object, if any, is used as a conduit but not consumed?

Examples:

- A wizard's staff
- An arcane orb
- A holy symbol
- A specific weapon

## Effects & Ramifications
<!-- section: spell.effects_ramifications -->

#### Detailed Description of Effects
<!-- path: spell.effects_ramifications.detailed_description_of_effects | type: text -->

Describe exactly what happens when the spell is cast successfully. Be specific about visual, auditory, and other sensory phenomena. What are the quantitative effects?

Examples:

- Deals 6d6 fire damage
- Heals 50 hit points
- Creates an illusion 20ft x 20ft

#### Aesthetic & Sensory Manifestation
<!-- path: spell.effects_ramifications.aesthetic_sensory_manifestation | type: text -->

What does the spell look, sound, smell, feel like when cast?

Examples:

- A crackling bolt of lightning
- A shimmering veil of invisibility
- A chilling whisper that steals warmth
- A scent of ozone and burning hair

#### Side Effects & Unintended Consequences
<!-- path: spell.effects_ramifications.side_effects_unintended_consequences | type: text -->

Are there any inherent drawbacks or risks to casting this spell (for the caster, the target, or the environment)?

Examples:

- Exhaustion
- Temporary blindness
- Magical backlash
- Attracting unwanted attention
- Minor mutations
- Ethical dilemmas

#### Environmental Impact
<!-- path: spell.effects_ramifications.environmental_impact | type: text -->

Questions:

- Does the spell leave any lingering magical residue, scorch marks, altered landscapes, or other environmental changes?

## Lore & Cultural Significance
<!-- section: spell.lore_cultural_significance -->

#### Origin & History
<!-- path: spell.lore_cultural_significance.origin_history | type: text -->

Questions:

- Who created this spell?
- When and why?
- Was it discovered, invented, or bestowed?
- Has its use changed over time?
- Has it been lost and rediscovered?

#### Cultural Context & Perception
<!-- path: spell.lore_cultural_significance.cultural_context_perception | type: text -->

How is this spell viewed by different societies, magical traditions, or common folk?

Questions:

- Is its use common, rare, celebrated, or taboo?

Examples:

- A blessing
- A curse
- A necessary tool
- A dreaded weapon
- A sign of decadence
- A symbol of freedom

#### Ethical & Moral Implications
<!-- path: spell.lore_cultural_significance.ethical_moral_implications | type: text -->

Does this spell raise any ethical questions?

Examples:

- Is it always moral to heal? Is it ever justified to control another's mind? What are the implications of raising the dead or altering reality?

#### Associated Legends, Myths, or Historical Events
<!-- path: spell.lore_cultural_significance.associated_legends_myths_or_historical | type: text -->

Questions:

- Are there famous historical events, myths, or characters associated with the use (or misuse) of this spell?

## Mature Theme Integration & Narrative Hooks
<!-- section: spell.mature_theme_integration_narrative_hooks | flag: shadow -->

#### Potential for Exploitation or Abuse
<!-- path: spell.mature_theme_integration_narrative_hooks.potential_for_exploitation_or_abuse | type: text -->

How could this spell be used for nefarious or morally ambiguous purposes?

Examples:

- Enslavement
- Torture
- Blackmail
- Illicit pleasure
- Psychological torment
- Widespread manipulation
- Forced intimacy
- Violating autonomy
- Dark rituals

#### Connection to Sin, Vice, or Societal Decay
<!-- path: spell.mature_theme_integration_narrative_hooks.connection_to_sin_vice_or_societal_decay | type: text -->

Questions:

- Does this spell facilitate or embody any of the world's major vices ?
- Could its widespread use contribute to societal degradation, moral compromise, or the normalization of harmful practices?

Examples:

- Greed
- Lust
- Wrath
- Gluttony
- Sloth
- Pride
- Envy

#### The Price of Power & Moral Compromise
<!-- path: spell.mature_theme_integration_narrative_hooks.the_price_of_power_moral_compromise | type: text -->

What difficult choices might a character face when using this spell?

Examples:

- Sacrificing innocence for power
- Resorting to desperate measures
- Succumbing to a corrupting influence
- Bearing the weight of its consequences

#### Psychological & Physical Toll
<!-- path: spell.mature_theme_integration_narrative_hooks.psychological_physical_toll | type: text -->

Questions:

- Beyond simple exhaustion, does casting this spell have a psychological impact ?
- Does it have a lasting, potentially grotesque or horrifying physical toll on the caster or target ?

Examples:

- Inducing madness
- Trauma
- Obsession
- Detachment
- Degradation
- Mutation
- Permanent disfigurement
- Chronic pain
- Unnatural craving

#### Forbidden Knowledge & Taboos
<!-- path: spell.mature_theme_integration_narrative_hooks.forbidden_knowledge_taboos | type: text -->

Questions:

- Why is this spell considered forbidden, if it is?
- What societal or cosmic taboos does it violate?
- What are the consequences for those who delve into its secrets or wield its power?

#### Narrative Role
<!-- path: spell.mature_theme_integration_narrative_hooks.narrative_role | type: text -->

How can this spell drive plot, character arcs, or moral dilemmas?

Examples:

- A MacGuffin
- A source of conflict
- A character's defining ability
- A dark secret
- A tempting solution to an impossible problem
- The key to unlocking a hidden horror

## Related Entities & Concepts
<!-- section: spell.related_entities_concepts -->

#### Pre-Requisite Spells/Knowledge
<!-- path: spell.related_entities_concepts.pre_requisite_spells_knowledge | type: text -->

Questions:

- Are there other spells or specific knowledge required before this spell can be learned or cast?

#### Counter-Spells/Opposing Effects
<!-- path: spell.related_entities_concepts.counter_spells_opposing_effects | type: text -->

Questions:

- What spells or abilities are specifically designed to negate or oppose this spell?

#### Notable Casters
<!-- path: spell.related_entities_concepts.notable_casters | type: list -->

Questions:

- Are there any famous (or infamous) individuals known for their mastery of this spell?

#### Linked Lore/Entities
<!-- path: spell.related_entities_concepts.linked_lore_entities | type: text -->

Questions:

- Are there any specific pieces of lore, deities, magical items, or creatures strongly associated with this spell?

# Forbidden Practice
<!-- id: forbidden-magic | category: Magic & Supernatural Systems | kind: template | sig: FMG | sig_status: catalog | origin: source | domains: fiction -->

*Display name: The Shadowed Path: Forbidden Magic & Its Disciples*

Describes a forbidden or heretical practice, tradition or school: methods, costs, practitioners and persecution.

## Identification & Nature
<!-- section: forbidden-magic.identification_nature -->

#### Name of the Forbidden Art/School/Tradition
<!-- path: forbidden-magic.identification_nature.name_of_the_forbidden_art_school | type: text -->

Examples:

- Hemomancy (Blood Magic)
- Soul Weaving
- Forbidden Time Magic
- A madness-inducing path
- Flesh-shaping ascension
- Void Calling
- Infernal Pacts

#### Core Philosophy & Underlying Principles
<!-- path: forbidden-magic.identification_nature.core_philosophy_underlying_principles | type: text -->

Questions:

- What is its fundamental understanding of magic or reality that sets it apart and often makes it dangerous or taboo?
- Does it offer a seductive, alternative logic to mainstream arcane theory?

#### Primary Domains & Signature Manifestations
<!-- path: forbidden-magic.identification_nature.primary_domains_signature_manifestations | type: list -->

Questions:

- What can practitioners of this art typically achieve?
- What are its most recognizable and often feared effects ?

Examples:

- Control over lifeblood
- Manipulation of souls
- Twisting of flesh
- Communion with sanity-shattering entities
- Direct infliction of terror or despair

#### Source of Power (If Distinct or Heretical)
<!-- path: forbidden-magic.identification_nature.source_of_power_if_distinct_or_heretical | type: text -->

Questions:

- Does this art draw power from taboo sources, such as direct siphoning of life force, the pain or terror of sentient beings, sacrificial death, pacts with malevolent entities, the practitioner's own humanity or sanity, or corrupted natural energies?

## Reasons for Prohibition & Perceived Dangers
<!-- section: forbidden-magic.reasons_for_prohibition_perceived -->

#### Societal, Religious, or Magical Edicts Against It
<!-- path: forbidden-magic.reasons_for_prohibition_perceived.societal_religious_or_magical_edicts | type: text -->

Questions:

- Why is this art banned, reviled, or fiercely suppressed by mainstream powers (governments, dominant religions, established magical orders)?
- Does it violate core moral tenets, divine law, the "natural order," or threaten existing power structures?

#### Inherent Risks & Catastrophic Potential
<!-- path: forbidden-magic.reasons_for_prohibition_perceived.inherent_risks_catastrophic_potential | type: text -->

What are the intrinsic dangers of practicing or even studying this art?

Examples:

- High probability of uncontrolled side effects
- Permanent damage to the caster or the environment
- The summoning or creation of uncontrollable horrors
- The unraveling of reality
- Societal collapse if widespread

#### Moral & Ethical Violations Central to Its Practice
<!-- path: forbidden-magic.reasons_for_prohibition_perceived.moral_ethical_violations_central_to_its | type: text -->

What fundamental ethical lines does this art invariably cross?

Examples:

- Irrevocable violation of free will or bodily autonomy
- Infliction of extreme and unnecessary suffering
- The desecration or commodification of souls
- The perversion of life and natural cycles
- Non-consensual transformation

#### Historical Precedents for Its Prohibition
<!-- path: forbidden-magic.reasons_for_prohibition_perceived.historical_precedents_for_its | type: text -->

Questions:

- Are there recorded disasters, atrocities, or dark ages in the world's history directly attributed to the misuse or uncontrolled spread of this magic, leading to its current forbidden status?

## The Allure & The Terrible Price
<!-- section: forbidden-magic.the_allure_the_terrible_price -->

#### Unique Powers & Capabilities Granted
<!-- path: forbidden-magic.the_allure_the_terrible_price.unique_powers_capabilities_granted | type: text -->

What specific, potent, or otherwise unattainable abilities does this forbidden art offer that tempts individuals to walk this shadowed path?

Examples:

- Immortality (of a sort)
- Dominion over others' minds or bodies
- True necromantic mastery
- Power over life and death
- Forbidden knowledge
- Escape from mortal limitations

#### The Seductive Aspects & Dark Promises
<!-- path: forbidden-magic.the_allure_the_terrible_price.the_seductive_aspects_dark_promises | type: text -->

What draws practitioners in, despite the known risks and societal condemnation?

Examples:

- The promise of ultimate power
- Answers to forbidden questions
- Revenge
- Ecstatic experiences
- The desire to transcend conventional morality or limitations
- A belief that it is the true path to understanding or power

#### Nature of Addiction or Corrupting Dependency (If Applicable)
<!-- path: forbidden-magic.the_allure_the_terrible_price.nature_of_addiction_or_corrupting | type: text -->

Questions:

- Is the magic itself inherently addictive?
- Does its practice create a craving for greater power, specific dark sensations, or the energies it manipulates, leading to a downward spiral of transgression?

### The True Costs & Sacrifices
<!-- subsection: forbidden-magic.the_allure_the_terrible_price.the_true_costs_sacrifices_beyond -->

#### Physical Toll
<!-- path: forbidden-magic.the_allure_the_terrible_price.the_true_costs_sacrifices_beyond.physical_toll | type: text -->

Examples:

- Grotesque disfigurement
- Accelerated aging or unnatural youth
- Addiction to the energies involved
- Decay while living
- Mutations
- Transformation into something inhuman or monstrous

#### Mental & Emotional Toll
<!-- path: forbidden-magic.the_allure_the_terrible_price.the_true_costs_sacrifices_beyond.mental_emotional_toll | type: text -->

Examples:

- Inevitable madness
- Severe paranoia
- Loss of empathy or compassion
- Development of sadistic or sociopathic tendencies
- Obsession
- Tormenting visions
- Emotional numbness
- Personality disintegration

#### Spiritual Toll
<!-- path: forbidden-magic.the_allure_the_terrible_price.the_true_costs_sacrifices_beyond.spiritual_toll | type: text -->

Examples:

- Corruption or annihilation of the soul
- Eternal damnation
- Becoming a vessel for dark entities
- Severance from benevolent divine forces
- Becoming a source of blight or negative energy

#### Societal Toll
<!-- path: forbidden-magic.the_allure_the_terrible_price.the_true_costs_sacrifices_beyond.societal_toll | type: text -->

Examples:

- Becoming an outcast
- Being hunted by authorities or zealots
- Bringing ruin upon one's kin or community

## The Disciples of Shadow
<!-- section: forbidden-magic.the_disciples_of_shadow -->

#### Typical Profile of a Practitioner
<!-- path: forbidden-magic.the_disciples_of_shadow.typical_profile_of_a_practitioner | type: text -->

What kind of individuals are most commonly drawn to this forbidden art?

Examples:

- The desperately powerless
- The ruthlessly ambitious
- The vengeful
- The intellectually arrogant but morally unmoored
- Those seeking to overthrow an oppressive regime through any means
- Nihilists
- Individuals with specific psychological damage or dark desires

#### Motivations for Embracing the Forbidden
<!-- path: forbidden-magic.the_disciples_of_shadow.motivations_for_embracing_the_forbidden | type: text -->

Explore their specific reasons – a tragic past, a consuming obsession, a philosophical conviction, seduction by a master, or a perceived lack of other options.

#### Psychological & Moral Transformation
<!-- path: forbidden-magic.the_disciples_of_shadow.psychological_moral_transformation | type: text -->

Questions:

- How does the continued study and practice of this art typically change an individual?
- Do they retain any semblance of their former selves, or are they inevitably warped and consumed by it?

#### Societal Role (Often Hidden or Reviled)
<!-- path: forbidden-magic.the_disciples_of_shadow.societal_role_often_hidden_or_reviled | type: text -->

Examples:

- Feared outcasts
- Leaders of secret death cults
- Shadowy advisors to corrupt rulers
- Monstrous hermits dwelling in blighted lands
- Architects of magical atrocities
- Perhaps even tragic anti-heroes forced to use dark powers for a perceived greater good

#### Methods of Learning & Initiation
<!-- path: forbidden-magic.the_disciples_of_shadow.methods_of_learning_initiation | type: text -->

How is this forbidden knowledge passed on or acquired?

Examples:

- Through ancient
- Cursed tomes
- Pacts with demons
- Void entities
- Other dark beings
- Tutelage under a corrupted master
- Agonizing self-discovery through dangerous experimentation or revelation during moments of extreme trauma/despair

## Associated Entities, Factions & Artifacts
<!-- section: forbidden-magic.associated_entities_factions_artifacts -->

#### Patron Entities or Sources of Knowledge
<!-- path: forbidden-magic.associated_entities_factions_artifacts.patron_entities_or_sources_of_knowledge | type: text -->

Questions:

- Are there specific demons, dark gods, spirits of corruption, void dwellers, or ancient, amoral intelligences that are the source of, or patrons to, this school of magic?

#### Secret Societies, Cults, or Cabals Dedicated to This Art
<!-- path: forbidden-magic.associated_entities_factions_artifacts.secret_societies_cults_or_cabals | type: text -->

(Link to "a spy network" Faction templates if detailed there).

Questions:

- What are their overarching goals, rituals, and methods of operation?

#### Unique Artifacts, Grimoires, or Foci Associated with This Art
<!-- path: forbidden-magic.associated_entities_factions_artifacts.unique_artifacts_grimoires_or_foci | type: text -->

Examples:

- Sacrificial daggers that drink souls
- Grimoires bound in the skin of victims
- Altars consecrated with unspeakable acts
- Talismans that channel forbidden energies

## Narrative Hooks & Mature Theme Exploration
<!-- section: forbidden-magic.narrative_hooks_mature_theme_exploration | flag: shadow -->

#### How Can This Forbidden Art Drive Storylines?
<!-- path: forbidden-magic.narrative_hooks_mature_theme_exploration.how_can_this_forbidden_art_drive | type: text -->

Questions:

- How Can This Forbidden Art Drive Storylines?

Examples:

- A character is tempted by its power to save a loved one or achieve a desperate goal
- A villain masterfully wields its horrors
- Forcing heroes to confront its consequences
- A quest to find and destroy a source of its knowledge or stop its practitioners
- The accidental unleashing of its full
- Devastating potential
- The moral dilemma of using a "lesser evil" forbidden art to combat an even greater threat

#### Mature Themes Explored
<!-- path: forbidden-magic.narrative_hooks_mature_theme_exploration.mature_themes_explored | type: text | flag: shadow -->

Examples:

- The corrupting influence of absolute power
- The slippery slope of moral compromise for a desired end
- Addiction to power or sensation
- The loss of humanity
- Identity
- Sanity
- The consequences of seeking forbidden knowledge
- The nature of evil and temptation
- Existential horror
- Sexual elements tied to its rituals
- Power dynamics
- The violation of bodily autonomy

#### Potential for Character Arcs
<!-- path: forbidden-magic.narrative_hooks_mature_theme_exploration.potential_for_character_arcs | type: text -->

Examples:

- A character's descent into darkness through its study
- A desperate struggle to control its corrupting influence
- An attempt at redemption after being tainted by it
- Becoming a monster to fight monsters
- Wrestling with the addiction to its unique power

# Items Overview
<!-- id: items-overview | category: Items & Objects | kind: template | sig: ITO | sig_status: proposed | origin: source | domains: fiction, real-world -->

*Display name: Items Overview Template*

Summarizes the mundane items, magic items and artifacts of a setting, linking to detailed entries.

## Mundane Items Overview
<!-- section: items-overview.mundane_items_overview -->

This section offers a summary of common, non-magical objects found in the setting.

### Basic Information
<!-- subsection: items-overview.mundane_items_overview.basic_information -->

#### Item Name
<!-- path: items-overview.mundane_items_overview.basic_information.item_name | type: text -->

Examples:

- Iron Pot
- Leather Pouch
- A merchant's scale

#### Category
<!-- path: items-overview.mundane_items_overview.basic_information.category | type: text -->

Examples:

- Tool
- Container
- Clothing
- Consumable
- Crafting Material

#### Common Use
<!-- path: items-overview.mundane_items_overview.basic_information.common_use | type: text -->

Questions:

- What is its primary function in daily life?

#### Prevalence
<!-- path: items-overview.mundane_items_overview.basic_information.prevalence | type: text -->

Examples:

- Common
- Scarce
- Regional Specialty

#### Overall Impression
<!-- path: items-overview.mundane_items_overview.basic_information.overall_impression | type: text -->

Examples:

- Utilitarian
- Rustic
- Mass-produced

### Key Characteristics
<!-- subsection: items-overview.mundane_items_overview.key_characteristics -->

#### Material(s)
<!-- path: items-overview.mundane_items_overview.key_characteristics.materials | type: text -->

Questions:

- What is it made of?

#### Durability
<!-- path: items-overview.mundane_items_overview.key_characteristics.durability | type: text -->

Questions:

- How resilient is it to wear and tear?

#### Economic Value
<!-- path: items-overview.mundane_items_overview.key_characteristics.economic_value | type: text -->

For more detailed information, refer to the Mundane Items template.

Questions:

- How much does it typically cost or fetch?

## Magic Items Overview
<!-- section: items-overview.magic_items_overview -->

This section summarizes objects imbued with magical properties.

### Basic Information
<!-- subsection: items-overview.magic_items_overview.basic_information -->

#### Item Name
<!-- path: items-overview.magic_items_overview.basic_information.item_name_2 | type: text -->

Examples:

- A lantern that never goes out
- Potion of Healing
- A wind-walking cloak

#### Magic Type
<!-- path: items-overview.magic_items_overview.basic_information.magic_type | type: text -->

Examples:

- Enchanted
- Alchemical
- Divine
- Innate
- Cursed

#### Primary Effect
<!-- path: items-overview.magic_items_overview.basic_information.primary_effect | type: text -->

Questions:

- What magical ability does it grant or perform?

#### Rarity
<!-- path: items-overview.magic_items_overview.basic_information.rarity | type: text -->

Examples:

- Common
- Uncommon
- Rare
- Very Rare
- Legendary

#### Overall Impression
<!-- path: items-overview.magic_items_overview.basic_information.overall_impression_2 | type: text -->

Examples:

- Useful
- Dangerous
- Mysterious
- Beautiful

### Key Characteristics
<!-- subsection: items-overview.magic_items_overview.key_characteristics -->

#### Activation
<!-- path: items-overview.magic_items_overview.key_characteristics.activation | type: text -->

Questions:

- How is its magic used ?

Examples:

- Command word
- Attunement
- Sacrifice

#### Limitations/Drawbacks
<!-- path: items-overview.magic_items_overview.key_characteristics.limitations_drawbacks | type: text -->

Questions:

- Are there any restrictions on its use or negative side effects?

#### Source of Magic
<!-- path: items-overview.magic_items_overview.key_characteristics.source_of_magic | type: text -->

For more detailed information, refer to the Magic Items template.

Questions:

- Where did its enchantment come from ?

Examples:

- Spellcaster
- Natural phenomenon
- Ancient ritual

## Artifacts & Relics Overview
<!-- section: items-overview.artifacts_relics_overview -->

This section focuses on unique, powerful, and often ancient items with profound historical and magical significance.

### Basic Information
<!-- subsection: items-overview.artifacts_relics_overview.basic_information -->

#### Item Name
<!-- path: items-overview.artifacts_relics_overview.basic_information.item_name_3 | type: text -->

Examples:

- A royal scepter named after its first owner
- A fragment of a creation artifact
- A mourning veil

#### Type of Item
<!-- path: items-overview.artifacts_relics_overview.basic_information.type_of_item | type: text -->

Examples:

- Weapon
- Armor
- Jewel
- Tome
- Idol
- Fragment of a greater whole

#### Known Origin/Creator
<!-- path: items-overview.artifacts_relics_overview.basic_information.known_origin_creator | type: text -->

Questions:

- Who made it, or how did it come into existence?

#### Era of Origin
<!-- path: items-overview.artifacts_relics_overview.basic_information.era_of_origin | type: text -->

Questions:

- When was it created or discovered?

#### Current Status
<!-- path: items-overview.artifacts_relics_overview.basic_information.current_status | type: text -->

Examples:

- Lost
- Disputed
- Guarded
- Active

#### Overall Impression
<!-- path: items-overview.artifacts_relics_overview.basic_information.overall_impression_3 | type: text -->

Examples:

- World-changing
- Terrifying
- Divine
- Forbidden
- Existential Threat

### Key Characteristics
<!-- subsection: items-overview.artifacts_relics_overview.key_characteristics -->

#### Primary Powers
<!-- path: items-overview.artifacts_relics_overview.key_characteristics.primary_powers | type: list -->

Questions:

- What are its most significant magical or supernatural abilities?

#### Known History/Lore
<!-- path: items-overview.artifacts_relics_overview.key_characteristics.known_history_lore | type: text -->

Questions:

- What major events is it tied to?

#### Sentience/Influence
<!-- path: items-overview.artifacts_relics_overview.key_characteristics.sentience_influence | type: text -->

Questions:

- Does it possess a will, consciousness, or exert influence over its wielder?

#### Mature Theme Link
<!-- path: items-overview.artifacts_relics_overview.key_characteristics.mature_theme_link | type: text | flag: shadow -->

Questions:

- How does this item connect to themes of power, corruption, sacrifice, obsession, or the darker aspects of history?

#### True Purpose/Secret
<!-- path: items-overview.artifacts_relics_overview.key_characteristics.true_purpose_secret | type: text -->

For more detailed information, refer to the Artifacts and Relics template.

Questions:

- Is there a hidden function or a truth about its nature that is not commonly known?

## Interconnections & Narrative Hooks
<!-- section: items-overview.interconnections_narrative_hooks -->

This section highlights the relationships between different item types and their potential for narrative development.

#### The Mundane to the Magical
<!-- path: items-overview.interconnections_narrative_hooks.the_mundane_to_the_magical | type: text -->

Questions:

- How can mundane items be transformed into magic items or even artifacts?
- What mundane items might be crucial components for creating or destroying powerful magical objects?

#### The Echoes of Power
<!-- path: items-overview.interconnections_narrative_hooks.the_echoes_of_power | type: text -->

Questions:

- How do artifacts and relics influence the creation or properties of lesser magic items?
- Can a powerful artifact leave a lingering magical residue that affects surrounding mundane or magical items?

#### Scarcity & Desire
<!-- path: items-overview.interconnections_narrative_hooks.scarcity_desire | type: text -->

Questions:

- What are the economic and societal impacts of the prevalence or scarcity of each item type?
- How does the desire for powerful items (magic or artifact) drive conflict, exploration, or moral compromise in the setting?

#### Story Potential
<!-- path: items-overview.interconnections_narrative_hooks.adventure_story_potential | type: text -->

Questions:

- What kinds of narratives can be explored by seeking, using, or protecting different item types?
- How can the unique characteristics of an item inform character motivations, plot twists, or world-shaking revelations?

## Additional Notes
<!-- section: items-overview.additional_notes -->

#### Additional Notes
<!-- path: items-overview.additional_notes.additional_notes | type: text -->

Questions:

- This template is designed to be a starting point. Feel free to add or remove sections as needed for your specific world-building project.
- Remember to use the dedicated templates for deeper dives into each category.

# Mundane Item
<!-- id: mundane-item | category: Items & Objects | kind: template | sig: ITM | sig_status: source | origin: source | domains: fiction, real-world -->

*Display name: The Artisan's Ledger: A Mundane Item Codex*

Describes an ordinary, non-magical object: function, materials, manufacture, cost and cultural meaning.

## Item Identification & Overview
<!-- section: mundane-item.item_identification_overview -->

#### Item Name & Designations
<!-- path: mundane-item.item_identification_overview.item_name_designations | type: text -->

Formal name, common name, nicknames, or any specific branding.

Examples:

- The Grandfather's Pocket Watch
- A craftsperson's belt pouch
- Standard Iron Skillet
- A guild-issued quill

#### Type of Item
<!-- path: mundane-item.item_identification_overview.type_of_item | type: text -->

Examples:

- Tool
- Utensil
- Clothing/Accessory
- Container
- Writing Implement
- Furniture
- Weapon (if mundane)
- Food/Drink
- Consumable
- Decorative Object
- Personal Memento

#### Quantity/Uniqueness
<!-- path: mundane-item.item_identification_overview.quantity_uniqueness | type: text -->

Questions:

- Is this a singular, unique item, or a common, mass-produced object?
- If common, does this specific instance have unique qualities?

Examples:

- A specific family heirloom

#### Originating Culture/Era & Place of Manufacture
<!-- path: mundane-item.item_identification_overview.originating_culture_era_place_of | type: text -->

Questions:

- Which civilization or period is most associated with its creation or common use?
- Where was it likely made?

#### Dominant Impression/Immediate Atmosphere
<!-- path: mundane-item.item_identification_overview.dominant_impression_immediate_atmosphere | type: text -->

What is the first impression it gives?

Examples:

- Well-worn and comforting
- Sturdy and reliable
- Cheap and flimsy
- Elegant and refined
- Strangely unsettling

## Physical Description & Composition
<!-- section: mundane-item.physical_description_composition -->

#### Visual Appearance & Key Features
<!-- path: mundane-item.physical_description_composition.visual_appearance_key_features | type: text -->

Detail its form, primary materials, approximate size, weight, specific distinguishing marks, wear and tear, inscriptions, or unique aesthetic details.

Questions:

- What makes it visually unique or noteworthy?

#### Materials & Construction
<!-- path: mundane-item.physical_description_composition.materials_construction | type: text -->

What is it made of? How was it constructed?

Examples:

- Wood
- Metal
- Leather
- Cloth
- Ceramic
- Stone
- Glass
- Bone
- Hand-forged
- Mass-produced
- Finely carved
- Crudely assembled
- Magically assisted but still mundane

#### Condition & Age
<!-- path: mundane-item.physical_description_composition.condition_age | type: text -->

Questions:

- Approximately how old is it?

Examples:

- Brand new
- Well-maintained
- Well-worn
- Damaged
- Broken
- Antique
- Recently crafted

### Sensory Details
<!-- subsection: mundane-item.physical_description_composition.sensory_details_specific_to_this_item -->

#### Sounds
<!-- path: mundane-item.physical_description_composition.sensory_details_specific_to_this_item.sounds | type: text -->

Examples:

- Does it creak
- Clink
- Rustle
- Hum faintly when used or moved?

#### Smells
<!-- path: mundane-item.physical_description_composition.sensory_details_specific_to_this_item.smells | type: text -->

Examples:

- Does it carry a faint scent of old leather
- Woodsmoke
- Dust
- A particular spice
- Something more unique?

#### Tactile Sensations
<!-- path: mundane-item.physical_description_composition.sensory_details_specific_to_this_item.tactile_sensations | type: text -->

Examples:

- Smooth
- Rough
- Cold to the touch
- Warm
- Strangely textured
- Surprisingly heavy/light

## Purpose, Function & Usage
<!-- section: mundane-item.purpose_function_usage -->

#### Intended Purpose(s) & Function
<!-- path: mundane-item.purpose_function_usage.intended_purposes_function | type: text -->

Questions:

- What was this item originally designed for?
- What practical function does it serve?

#### Common & Uncommon Uses
<!-- path: mundane-item.purpose_function_usage.common_uncommon_uses | type: text -->

Questions:

- How is it typically used in daily life?
- Are there any less obvious, perhaps improvised or unusual, ways it might be used?

#### Operation/Handling
<!-- path: mundane-item.purpose_function_usage.operation_handling | type: text -->

Questions:

- How is it operated or handled?
- Is it simple, intuitive, or does it require skill or specific knowledge?

#### Maintenance & Durability
<!-- path: mundane-item.purpose_function_usage.maintenance_durability | type: text -->

Questions:

- How much maintenance does it require?
- How durable is it under normal or extreme conditions?

## History, Ownership & Lore
<!-- section: mundane-item.history_ownership_lore -->

#### Known History/Provenance
<!-- path: mundane-item.history_ownership_lore.known_history_provenance | type: text -->

(Calendar event).

Questions:

- If it's a unique item, what is its known history?
- Who owned it previously?
- What significant events has it been a part of?

#### Associated Figures or Groups
<!-- path: mundane-item.history_ownership_lore.associated_figures_or_groups | type: text -->

(Person).

Questions:

- Is it tied to a specific person, family, guild, or organization?

#### Local Legends, Anecdotes, or Rumors
<!-- path: mundane-item.history_ownership_lore.local_legends_anecdotes_or_rumors | type: text -->

Questions:

- Are there any stories, even small ones, whispered about this specific item or items of its kind?

#### Sentimental or Symbolic Value
<!-- path: mundane-item.history_ownership_lore.sentimental_or_symbolic_value | type: text -->

Questions:

- Does it hold emotional value ?
- Does it symbolize anything within its culture ?

Examples:

- A gift
- An heirloom
- Status
- A profession
- A tragic event

#### Secrets or Hidden Aspects
<!-- path: mundane-item.history_ownership_lore.secrets_or_hidden_aspects | type: text -->

Examples:

- A hidden compartment
- A subtle inscription
- A false bottom
- A secret history known only to a few
- A mundane item that was once magical and lost its power

## Economic & Social Significance
<!-- section: mundane-item.economic_social_significance -->

#### Value & Cost
<!-- path: mundane-item.economic_social_significance.value_cost | type: text -->

Questions:

- What is its approximate monetary value (new and used)?
- Is it expensive, cheap, or priceless?

#### Accessibility & Availability
<!-- path: mundane-item.economic_social_significance.accessibility_availability | type: text -->

Questions:

- Is it readily available, or rare?
- Is it difficult to acquire due to cost, legality, or scarcity?

#### Social Status or Class Association
<!-- path: mundane-item.economic_social_significance.social_status_or_class_association | type: text -->

Is this item associated with a particular social class, profession, or group?

Examples:

- Only the wealthy own such finely crafted Calendar event
- A common tool for laborers

## Narrative Hooks & Potential
<!-- section: mundane-item.narrative_hooks_potential -->

#### Primary Narrative Function
<!-- path: mundane-item.narrative_hooks_potential.primary_narrative_function | type: text -->

How can this mundane item serve the story?

Examples:

- A clue
- A key
- A hidden message
- A beloved keepsake
- A tool for survival
- A symbol of a character's past or future

#### How can this item reveal character?
<!-- path: mundane-item.narrative_hooks_potential.how_can_this_item_reveal_character | type: text -->

Questions:

- How can this item reveal character?

Examples:

- A character's meticulous care for a mundane item
- Their reckless disregard
- Reveals their personality
- A treasured item points to their past

#### How can this item facilitate plot?
<!-- path: mundane-item.narrative_hooks_potential.how_can_this_item_facilitate_plot | type: text -->

Questions:

- How can this item facilitate plot?

Examples:

- It's the object of a fetch quest
- It needs to be repaired
- It's stolen
- It's used to solve a puzzle
- It breaks at a crucial moment

#### Thematic Resonance
<!-- path: mundane-item.narrative_hooks_potential.thematic_resonance | type: text -->

What broader themes can this mundane item subtly touch upon?

Examples:

- Resilience
- Forgotten history
- The value of the ordinary
- The impact of time
- The beauty of craftsmanship
- The hidden stories in everyday objects

## Supporting Details & Visuals
<!-- section: mundane-item.supporting_details_visuals -->

#### Related Codex Entries
<!-- path: mundane-item.supporting_details_visuals.related_codex_entries | type: text -->

Link to relevant Character, Civilization, Faction, or Location entries if this item is closely tied to them.

#### Visual Aids
<!-- path: mundane-item.supporting_details_visuals.visual_aids | type: text -->

# Magic Item
<!-- id: magic-item | category: Items & Objects | kind: template | sig: IMA | sig_status: source | origin: source | domains: fiction, real-world -->

*Display name: The Artificer's Vault: A Magical Item Codex*

Describes an item with supernatural properties: powers, creation, limitations, history and narrative use.

## Item Identification & Core Nature
<!-- section: magic-item.item_identification_core_nature -->

### Item Name & Designations
<!-- subsection: magic-item.item_identification_core_nature.item_name_designations -->

#### Formal Name
<!-- path: magic-item.item_identification_core_nature.item_name_designations.formal_name | type: text -->

Examples:

- An amulet for speaking with the dead
- A soul-consuming greatsword
- A scrying orb

#### Common Name(s) / Nickname(s)
<!-- path: magic-item.item_identification_core_nature.item_name_designations.common_names_nicknames | type: text -->

Examples:

- A message-carrying necklace
- The Soul-Eater
- The Eye

#### Item Type
<!-- path: magic-item.item_identification_core_nature.item_name_designations.item_type | type: text -->

Examples:

- Weapon
- Armor
- Wondrous Item
- Consumable
- Relic
- Talisman
- Construct
- Accessory
- Vehicle Component

#### Rarity & Classification
<!-- path: magic-item.item_identification_core_nature.item_name_designations.rarity_classification | type: text -->

Examples:

- Common
- Uncommon
- Rare
- Very Rare
- Legendary
- Artifact
- Sentient

### Basic Description & Appearance
<!-- subsection: magic-item.item_identification_core_nature.basic_description_appearance -->

#### Visual Description
<!-- path: magic-item.item_identification_core_nature.basic_description_appearance.visual_description | type: text -->

Questions:

- What does it look like?

Examples:

- A tarnished silver locket with intricate, coiling vine patterns
- A two-handed greatsword forged from dark, impossibly smooth metal, constantly shimmering with faint violet light
- A small, unassuming wooden box, plain on the outside, but resonating with a faint warmth

#### Materials
<!-- path: magic-item.item_identification_core_nature.basic_description_appearance.materials | type: text -->

Questions:

- What is it made of?

Examples:

- Adamantine
- Ethereal silk
- Petrified dragon scales
- Crystal
- Mundane wood
- Sentient bone

#### Size & Weight
<!-- path: magic-item.item_identification_core_nature.basic_description_appearance.size_weight | type: text -->

Examples:

- Fits in the palm of a hand, weighs negligible
- Requires two hands, weighs 15 lbs

#### Known Markings/Inscriptions
<!-- path: magic-item.item_identification_core_nature.basic_description_appearance.known_markings_inscriptions | type: text -->

Questions:

- Any runes, glyphs, symbols, or text visible on the item?

### Sentience / Alignment
<!-- subsection: magic-item.item_identification_core_nature.sentience_alignment_if_applicable -->

Yes/No. If yes, proceed with the following.

Questions:

- Is the item sentient?

#### Personality/Disposition
<!-- path: magic-item.item_identification_core_nature.sentience_alignment_if_applicable.personality_disposition | type: text -->

Examples:

- Benevolent
- Malicious
- Whimsical
- Neutral
- Obsessive
- Cryptic

#### Goals/Desires
<!-- path: magic-item.item_identification_core_nature.sentience_alignment_if_applicable.goals_desires | type: text -->

Questions:

- What does the item want?

#### Alignment
<!-- path: magic-item.item_identification_core_nature.sentience_alignment_if_applicable.alignment | type: text -->

Examples:

- Lawful Good
- Chaotic Evil
- Neutral

#### Means of Communication
<!-- path: magic-item.item_identification_core_nature.sentience_alignment_if_applicable.means_of_communication | type: text -->

Examples:

- Telepathy
- Whispers
- Physical manifestation
- Emotional resonance

## Magical Properties & Effects
<!-- section: magic-item.magical_properties_effects -->

#### Primary Attuned Property / Purpose
<!-- path: magic-item.magical_properties_effects.primary_attuned_property_purpose | type: text -->

Questions:

- What is the main magical effect or purpose of this item?

Examples:

- Allows the wielder to become invisible once per day
- Grants prophetic visions upon prolonged meditation
- Increases the wielder's strength dramatically

#### Secondary Properties / Minor Effects
<!-- path: magic-item.magical_properties_effects.secondary_properties_minor_effects | type: text -->

Questions:

- Are there any additional, less prominent magical effects?

Examples:

- Glows faintly in the presence of undead
- Makes the wielder feel a persistent chill
- Can clean itself instantly

#### Activation Method
<!-- path: magic-item.magical_properties_effects.activation_method | type: text -->

Questions:

- How is the magic activated?

Examples:

- Command word
- Thought
- Touch
- Specific action
- Ritual
- Attunement
- Environmental trigger

#### Limitations / Costs / Drawbacks
<!-- path: magic-item.magical_properties_effects.limitations_costs_drawbacks | type: text -->

Questions:

- Are there any restrictions on its use?

Examples:

- Charges per day
- Specific conditions
- Requires a sacrifice
- Drains the user's life force
- Curses the user
- Attracts unwanted attention
- Only works for specific alignments/races

#### Interacting with Other Magic / Anti-Magic
<!-- path: magic-item.magical_properties_effects.interacting_with_other_magic_anti_magic | type: text -->

Questions:

- How does it react to other magical items, anti-magic fields, or wild magic zones?

## History, Lore & Discovery
<!-- section: magic-item.history_lore_discovery -->

#### Creator / Origin
<!-- path: magic-item.history_lore_discovery.creator_origin | type: text -->

Who made it, when, and why? Link to relevant entries.

Questions:

- Was its creation intentional or accidental?

Examples:

- A powerful archmage
- A forgotten deity
- An ancient civilization
- A cursed artisan

#### Known History & Owners
<!-- path: magic-item.history_lore_discovery.known_history_owners | type: text -->

Questions:

- What is its journey through time?
- Who has wielded it, and what significant events were they involved in?
- What legends or myths are associated with it?

Examples:

- Used by King in the Battle of
- Lost for centuries in the Sunken City of
- Its last known wielder was the infamous assassin

#### Current Location & Discovery
<!-- path: magic-item.history_lore_discovery.current_location_discovery | type: text -->

Questions:

- Where is it now?
- How might it be discovered?

Examples:

- Hidden deep within the Tomb of
- Currently held by a criminal syndicate
- Recently unearthed by archaeologists near

## Narrative & Thematic Significance
<!-- section: magic-item.narrative_thematic_significance -->

#### Core Themes Explored (Including Mature Themes)
<!-- path: magic-item.narrative_thematic_significance.core_themes_explored_including_mature | type: text | flag: shadow -->

How does this item connect to deeper themes in the setting?

Examples:

- The corrupting influence of power
- The price of immortality
- The allure of forbidden knowledge
- The true nature of sacrifice
- Obsession
- Addiction to power/sensation
- Inherited trauma
- The dark side of desire
- Moral compromise for survival

#### Narrative Role / Potential
<!-- path: magic-item.narrative_thematic_significance.narrative_role_potential | type: text -->

How can this item drive the plot?

Questions:

- What kinds of stories can be told around it?

Examples:

- A quest MacGuffin
- A source of conflict
- A powerful tool for protagonist/antagonist
- A key to unlocking a hidden truth
- A temptation

#### Moral & Ethical Dilemmas
<!-- path: magic-item.narrative_thematic_significance.moral_ethical_dilemmas | type: text -->

Questions:

- Does using or possessing this item force difficult moral choices?

Examples:

- Does its power require sacrifice
- Manipulation
- Suffering? Does it tempt its wielder towards evil for good intentions?

#### Narrative Hooks
<!-- path: magic-item.narrative_thematic_significance.narrative_hooks | type: text -->

Questions:

- What makes this item desirable or dangerous for characters to seek out or encounter?

## Specific Examples
<!-- section: magic-item.specific_examples -->

## Visual Aids & References
<!-- section: magic-item.visual_aids_references -->

#### Related Texts/Documents
<!-- path: magic-item.visual_aids_references.related_texts_documents | type: text -->

## Additional Notes
<!-- section: magic-item.additional_notes -->

#### Additional Notes
<!-- path: magic-item.additional_notes.additional_notes | type: text -->

Questions:

- How does it try to influence its wielder?
- Think about the item's "echoes" – does it leave a lingering magical or emotional residue wherever it has been used?
- How does the item fit into the setting's magic system as a whole?
- Is it a common manifestation, a rare anomaly, or a forbidden exception?

## Table: Item Name, Type, Key Effect, Current Location (Specific Examples)
<!-- block: table -->

| Item Name | Type | Key Effect | Current Location |
|---|---|---|---|
| A scrying orb | Wondrous Item | Grants visions of distant places/times. | Hidden in the Royal Archives |
| A soul-consuming greatsword | Weapon (Greatsword) | Consumes the souls of defeated foes to empower wielder. | Wielded by the warlord. |
| An amulet for speaking with the dead | Accessory | Allows communication with the deceased. | Rumored to be buried with. |

## Media
<!-- block: media -->

- Illustrations/Sketches

# Artifact / Relic
<!-- id: artifact | category: Items & Objects | kind: template | sig: ARF | sig_status: source | origin: source | domains: fiction, real-world -->

*Display name: Echoes of Power: An Artifact & Relic Codex*

Describes a unique artifact or relic of great power or significance: origin, abilities, history, current location and risks.

## Artifact/Relic Identification & Overview
<!-- section: artifact.artifact_relic_identification_overview -->

#### Name & Designations
<!-- path: artifact.artifact_relic_identification_overview.name_designations | type: text -->

Formal name, common names, ominous epithets, scholarly classifications.

Examples:

- A sentient blade
- A cursed amulet
- Unit {serial}-{designation}

#### Type & Classification
<!-- path: artifact.artifact_relic_identification_overview.type_classification | type: text -->

Questions:

- Is it magical, technological, divine, biological, or a combination?

Examples:

- Weapon
- Armor
- Tool
- Jewelry
- Book/Scroll
- Device
- Vessel
- Natural Formation
- Precursor Fragment
- Sentient Construct

#### Approximate Age & Origin Era
<!-- path: artifact.artifact_relic_identification_overview.approximate_age_origin_era | type: text -->

When was it created or when did it first appear?

Examples:

- Pre-collapse
- Early Imperial
- Age of Discovery

#### Current Status & Location
<!-- path: artifact.artifact_relic_identification_overview.current_status_location | type: text -->

(Link to relevant Place).

Questions:

- Where is it currently believed to be?

Examples:

- Actively wielded
- Lost to time
- Sealed away
- On display
- In a hidden vault
- Inert
- Sentient and active

#### Dominant Impression/Immediate Atmosphere
<!-- path: artifact.artifact_relic_identification_overview.dominant_impression_immediate_atmosphere | type: text -->

Examples:

- Ominous and foreboding
- Radiating power
- Beautiful but deadly
- Subtly unsettling
- Ancient and wise
- Cold and sterile

## Physical Description & Composition
<!-- section: artifact.physical_description_composition -->

#### Visual Appearance
<!-- path: artifact.physical_description_composition.visual_appearance | type: text -->

Detail its form, size, materials, specific distinguishing marks, inscriptions, carvings, current state of repair or decay.

Questions:

- What makes it visually unique or noteworthy?

#### Materials & Construction
<!-- path: artifact.physical_description_composition.materials_construction | type: text -->

What is it made of? How was it constructed?

Examples:

- Mundane metals
- Exotic alloys
- Bone
- Crystal
- Obsidian
- Unknown substances
- Magically imbued wood
- Living tissue
- Forged
- Grown
- Conjured
- Assembled
- Divinely created

#### Condition & Durability
<!-- path: artifact.physical_description_composition.condition_durability | type: text -->

Examples:

- Pristine
- Battle-scarred
- Actively decaying
- Perpetually shimmering
- Indestructible
- Fragile

### Sensory Details
<!-- subsection: artifact.physical_description_composition.sensory_details -->

#### Sights
<!-- path: artifact.physical_description_composition.sensory_details.sights | type: text -->

Unusual light/shadow, shifting patterns, glowing runes, persistent ethereal effects.

#### Sounds
<!-- path: artifact.physical_description_composition.sensory_details.sounds | type: text -->

Faint whispers, a low hum, a resonant chime, an unsettling silence, an internal mechanism operating.

#### Smells
<!-- path: artifact.physical_description_composition.sensory_details.smells | type: text -->

Ozone, burnt metal, ancient dust, fresh blood, sweet decay, unidentifiable alien scent.

#### Tactile Sensations
<!-- path: artifact.physical_description_composition.sensory_details.tactile_sensations | type: text -->

Unnatural warmth/cold, unsettling vibrations, smooth but disturbing texture, resistant to touch.

## Powers, Abilities & Function
<!-- section: artifact.powers_abilities_function -->

#### Primary Abilities & Effects
<!-- path: artifact.powers_abilities_function.primary_abilities_effects | type: list -->

What does the artifact do? Be specific about its capabilities and limitations.

Examples:

- Grants enhanced strength
- Manipulates elements
- Allows teleportation
- Enables mind control
- Generates energy
- Opens portals
- Reveals hidden truths
- Bestows immortality

#### How it is Activated or Wielded
<!-- path: artifact.powers_abilities_function.how_it_is_activated_or_wielded | type: text -->

Examples:

- Requires a command word
- A specific ritual
- A blood sacrifice
- A certain mental state
- Attunement to a specific individual/bloodline
- A power source
- A magical alignment

#### Sentience / Artificial Intelligence (If Applicable)
<!-- path: artifact.powers_abilities_function.sentience_artificial_intelligence_if | type: text -->

Questions:

- Is it conscious?
- Does it have a will, personality, or an agenda?
- Can it communicate?
- Is it benevolent, malicious, indifferent, or insane?

#### Side Effects, Drawbacks or Costs of Use
<!-- path: artifact.powers_abilities_function.side_effects_drawbacks_or_costs_of_use | type: text -->

What are the negative consequences for the wielder or the environment?

Examples:

- Drains life force
- Causes madness
- Attracts unwanted attention
- Curses the user's lineage
- Requires heinous acts
- Inflicts physical deformities
- Slowly corrupts the soul

#### Potential for Misuse or Unintended Consequences
<!-- path: artifact.powers_abilities_function.potential_for_misuse_or_unintended | type: text -->

Questions:

- How could its powers be twisted or lead to disaster if used improperly or by the wrong hands?

## History, Lore & Narrative Significance
<!-- section: artifact.history_lore_narrative_significance -->

#### Genesis & Creation Story
<!-- path: artifact.history_lore_narrative_significance.genesis_creation_story | type: text -->

Link to relevant Person, Calendar event.

Questions:

- Who created it and why?
- What were the circumstances of its birth?
- Was its creation deliberate, accidental, or a result of a cosmic event?

#### Key Historical Events & game masters
<!-- path: artifact.history_lore_narrative_significance.key_historical_events_wielders | type: list -->

Questions:

- What major historical events has it influenced or been involved in?
- Who were its most famous (or infamous) wielders/owners throughout history?
- What did they achieve (or suffer) with it?

#### Associated Myths, Legends & Prophecies
<!-- path: artifact.history_lore_narrative_significance.associated_myths_legends_prophecies | type: text -->

Questions:

- What tales or rumors surround this artifact?
- Are there prophecies tied to its discovery or use?

#### Secrets & Hidden Aspects
<!-- path: artifact.history_lore_narrative_significance.secrets_hidden_aspects | type: text -->

Questions:

- What is still unknown or deliberately concealed about the artifact?
- Does it have hidden abilities, a true purpose, or a secret origin?

#### Impact on World History & Current Events
<!-- path: artifact.history_lore_narrative_significance.impact_on_world_history_current_events | type: text -->

Questions:

- How has this artifact profoundly shaped the world, its civilizations, or the balance of power?
- Does its influence still resonate today?

## Mature Theme Integration & Exploration
<!-- section: artifact.mature_theme_integration_exploration | flag: shadow -->

#### Connection to Power, Corruption & Control
<!-- path: artifact.mature_theme_integration_exploration.connection_to_power_corruption_control | type: text -->

Questions:

- Does the artifact symbolize or actively induce the corrupting nature of power?
- Does it tempt wielders into immoral acts for gain or survival?
- Does it represent oppressive control or the means to achieve it?

#### Themes of Desire, Addiction & Obsession
<!-- path: artifact.mature_theme_integration_exploration.themes_of_desire_addiction_obsession | type: text -->

Questions:

- Is the artifact alluring in a way that drives users to obsession or addiction?
- Does it grant forbidden pleasures or fulfill dark desires at a terrible cost?

#### Link to Violence, Trauma & Sacrifice
<!-- path: artifact.mature_theme_integration_exploration.link_to_violence_trauma_sacrifice | type: text -->

Questions:

- Has the artifact been the focal point of horrific violence, massacres, or personal tragedies?
- Does its use demand sacrifice (of self, others, or principles)?
- Does it perpetuate cycles of trauma?

#### Exploration of Morality & Choice
<!-- path: artifact.mature_theme_integration_exploration.exploration_of_morality_choice | type: text -->

Questions:

- Does the artifact force wielders to make impossible moral choices?
- Does it blur the lines between good and evil, offering temptations that challenge the user's core values?

#### Connection to Forbidden Knowledge or Transgressive Acts
<!-- path: artifact.mature_theme_integration_exploration.connection_to_forbidden_knowledge_or | type: text -->

Questions:

- Does the artifact unlock taboo knowledge, reveal uncomfortable truths, or necessitate acts that violate societal or spiritual norms?

## Acquisition & Accessibility
<!-- section: artifact.acquisition_accessibility -->

#### Known Owners / Guardians (Past & Present)
<!-- path: artifact.acquisition_accessibility.known_owners_guardians_past_present | type: text -->

Questions:

- Who currently possesses it, or who is tasked with protecting/hiding it?

#### Means of Acquisition
<!-- path: artifact.acquisition_accessibility.means_of_acquisition | type: text -->

Questions:

- How difficult is it to obtain?
- Is it guarded by powerful entities, hidden by complex traps, locked behind ancient puzzles, or simply lost in an inaccessible location?

#### Measures to Control or Destroy It
<!-- path: artifact.acquisition_accessibility.measures_to_control_or_destroy_it | type: text -->

Questions:

- Are there known methods or weaknesses that could be used to control its power or destroy it?
- Are these methods dangerous or ethically challenging?

## Narrative Hooks & Potential
<!-- section: artifact.narrative_hooks_potential -->

#### Primary Inherent Conflicts or Mysteries
<!-- path: artifact.narrative_hooks_potential.primary_inherent_conflicts_or_mysteries | type: list -->

Questions:

- What central tensions, unanswered questions, or slumbering threats define this artifact?

#### Narrative Hooks
<!-- path: artifact.narrative_hooks_potential.hooks_for_exploration_adventure_or | type: text -->

Questions:

- What kinds of quests or mysteries might revolve around its discovery, recovery, use, or destruction?

#### How Can the Artifact's Unique Characteristics Fuel Stories Involving Mature Themes?
<!-- path: artifact.narrative_hooks_potential.how_can_the_artifacts_unique | type: text | flag: shadow -->

Questions:

- How Can the Artifact's Unique Characteristics Fuel Stories Involving Mature Themes?

Examples:

- A quest for the artifact forces characters to confront their own moral failings
- Its powers reveal a society's hidden depravities
- It grants the means for revenge that spirals into deeper tragedy
- Its history exposes generational trauma or systemic injustices

## Supporting Details & Visual Aids
<!-- section: artifact.supporting_details_visual_aids -->

#### Related Codex Entries
<!-- path: artifact.supporting_details_visual_aids.related_codex_entries | type: text -->

Link to relevant entries to show interconnectedness.

# Character Profile
<!-- id: character-profile | category: Characters & People | kind: template | sig: CHA | sig_status: source | origin: source | domains: fiction, memoir -->

*Display name: Character Profile Template*

A comprehensive profile for a character: basic facts, appearance, personality, history, abilities and relationships.

## Basic Information
<!-- section: character-profile.basic_information -->

#### Name
<!-- path: character-profile.basic_information.name | type: text -->

#### Alias/Nickname(s)
<!-- path: character-profile.basic_information.alias_nicknames | type: text -->

#### Race/Species
<!-- path: character-profile.basic_information.race_species | type: text -->

#### Age
<!-- path: character-profile.basic_information.age | type: number -->

#### Gender
<!-- path: character-profile.basic_information.gender | type: text -->

#### Occupation
<!-- path: character-profile.basic_information.occupation | type: text -->

#### Place of Birth
<!-- path: character-profile.basic_information.place_of_birth | type: text -->

#### Current Residence
<!-- path: character-profile.basic_information.current_residence | type: text -->

#### Family
<!-- path: character-profile.basic_information.family | type: text -->

#### Affiliations/Loyalties
<!-- path: character-profile.basic_information.affiliations_loyalties | type: text -->

## Physical Appearance
<!-- section: character-profile.physical_appearance -->

#### Height
<!-- path: character-profile.physical_appearance.height | type: number -->

#### Weight
<!-- path: character-profile.physical_appearance.weight | type: number -->

#### Build
<!-- path: character-profile.physical_appearance.build | type: text -->

Examples:

- Athletic
- Slender
- Stocky

#### Hair
<!-- path: character-profile.physical_appearance.hair | type: text -->

Color, style, length.

#### Eyes
<!-- path: character-profile.physical_appearance.eyes | type: text -->

Color, shape.

#### Skin
<!-- path: character-profile.physical_appearance.skin | type: text -->

Complexion, markings, scars.

#### Distinguishing Features
<!-- path: character-profile.physical_appearance.distinguishing_features | type: text -->

Tattoos, piercings, unique traits.

#### Clothing Style
<!-- path: character-profile.physical_appearance.clothing_style | type: text -->

#### Posture
<!-- path: character-profile.physical_appearance.posture | type: text -->

#### Gait
<!-- path: character-profile.physical_appearance.gait | type: text -->

#### Overall Impression
<!-- path: character-profile.physical_appearance.overall_impression | type: text -->

## Personality
<!-- section: character-profile.personality -->

#### Traits
<!-- path: character-profile.personality.traits | type: text -->

Positive and negative.

#### Temperament
<!-- path: character-profile.personality.temperament | type: text -->

#### Motivations
<!-- path: character-profile.personality.motivations | type: text -->

#### Goals
<!-- path: character-profile.personality.goals | type: text -->

#### Fears
<!-- path: character-profile.personality.fears | type: text -->

#### Values
<!-- path: character-profile.personality.values | type: text -->

#### Beliefs
<!-- path: character-profile.personality.beliefs | type: text -->

#### Hobbies/Interests
<!-- path: character-profile.personality.hobbies_interests | type: text -->

#### Social Skills
<!-- path: character-profile.personality.social_skills | type: text -->

#### Speech Patterns
<!-- path: character-profile.personality.speech_patterns | type: text -->

#### Quirks/Habits
<!-- path: character-profile.personality.quirks_habits | type: text -->

## Background/History
<!-- section: character-profile.background_history -->

#### Childhood
<!-- path: character-profile.background_history.childhood | type: text -->

#### Education
<!-- path: character-profile.background_history.education | type: text -->

#### Significant Life Events
<!-- path: character-profile.background_history.significant_life_events | type: text -->

#### Relationships
<!-- path: character-profile.background_history.relationships | type: text -->

#### Past Trauma/Experiences
<!-- path: character-profile.background_history.past_trauma_experiences | type: text -->

#### Major Decisions
<!-- path: character-profile.background_history.major_decisions | type: list -->

#### Turning Points
<!-- path: character-profile.background_history.turning_points | type: text -->

#### Regrets
<!-- path: character-profile.background_history.regrets | type: text -->

#### Secrets
<!-- path: character-profile.background_history.secrets | type: text -->

## Skills and Abilities
<!-- section: character-profile.skills_and_abilities -->

#### Talents
<!-- path: character-profile.skills_and_abilities.talents | type: text -->

#### Combat Skills
<!-- path: character-profile.skills_and_abilities.combat_skills | type: text -->

#### Supernatural Skills
<!-- path: character-profile.skills_and_abilities.magic_skills | type: text -->

If applicable.

#### Technical Skills
<!-- path: character-profile.skills_and_abilities.technical_skills | type: text -->

#### Knowledge
<!-- path: character-profile.skills_and_abilities.knowledge | type: text -->

#### Languages
<!-- path: character-profile.skills_and_abilities.languages | type: text -->

#### Strengths
<!-- path: character-profile.skills_and_abilities.strengths | type: text -->

#### Weaknesses
<!-- path: character-profile.skills_and_abilities.weaknesses | type: text -->

## Relationships with Others
<!-- section: character-profile.relationships_with_others -->

#### Friends
<!-- path: character-profile.relationships_with_others.friends | type: text -->

#### Enemies
<!-- path: character-profile.relationships_with_others.enemies | type: text -->

#### Allies
<!-- path: character-profile.relationships_with_others.allies | type: text -->

#### Mentors
<!-- path: character-profile.relationships_with_others.mentors | type: text -->

#### Rivals
<!-- path: character-profile.relationships_with_others.rivals | type: text -->

#### Love Interests
<!-- path: character-profile.relationships_with_others.love_interests | type: text -->

#### Relationships with Others
<!-- path: character-profile.relationships_with_others.relationships_with_others | type: text -->

Questions:

- How They Treat Others
- How Others Perceive Them

## Additional Notes
<!-- section: character-profile.additional_notes -->

#### Additional Notes
<!-- path: character-profile.additional_notes.additional_notes | type: text -->

Questions:

- Any other relevant information about the character.

# Physiological Profile
<!-- id: physiological-profile | category: Characters & People | kind: component | component_of: character-profile | sig_status: component | origin: source | domains: fiction, memoir -->

*Display name: The Mortal Shell: An Anatomical & Esoteric Blueprint*

Describes a character's or species' body in detail: build, features, senses, health and distinctive biology.

## General Form & Impression
<!-- section: physiological-profile.general_form_impression -->

#### Species & Lineage Notes
<!-- path: physiological-profile.general_form_impression.species_lineage_notes | type: text -->

Questions:

- What are the key physiological markers of their species, race, or specific bloodline?
- Are there any hybrid traits or atavistic throwbacks?

#### Overall Physique & Build
<!-- path: physiological-profile.general_form_impression.overall_physique_build | type: text -->

Describe their general structure.

Questions:

- How does their build reflect their lifestyle, profession, past hardships, or magical influences?

Examples:

- Slender
- Robust
- Emaciated
- Sculpted
- Towering
- Diminutive

#### Size & Stature
<!-- path: physiological-profile.general_form_impression.size_stature | type: text -->

Specify height, weight, and any unusual proportions.

Examples:

- Elongated limbs
- Massive torso

#### Symmetry & Presentation
<!-- path: physiological-profile.general_form_impression.symmetry_presentation | type: text -->

Questions:

- Is their form naturally symmetrical, or marked by distinct asymmetry (natural or acquired)?
- How do they carry themselves?
- What is the immediate impression their physical presence makes ?

Examples:

- Imposing
- Graceful
- Unsettling
- Alluring

### Dominant Textures & Coverings
<!-- subsection: physiological-profile.general_form_impression.dominant_textures_coverings -->

#### Describe the primary surface of their body
<!-- path: physiological-profile.general_form_impression.dominant_textures_coverings.describe_the_primary_surface_of_their | type: text -->

skin (color, smoothness, blemishes), scales (size, pattern, iridescence), fur (texture, density, markings), chitin, bark-like hide, etc.

Questions:

- What is the tactile sensation of their covering?
- Does it invite or repel touch?

## Features of Identity & Expression
<!-- section: physiological-profile.features_of_identity_expression -->

#### Cranial Structure & Features
<!-- path: physiological-profile.features_of_identity_expression.cranial_structure_features | type: text -->

Note the shape of the head, brow, cheekbones, and jawline.

#### Eyes
<!-- path: physiological-profile.features_of_identity_expression.eyes | type: text -->

Detail color(s) (consider heterochromia), pupil shape (slitted, round, compound, starburst), luminosity (glowing, dull, reflective).

Questions:

- What does their gaze convey ?

Examples:

- Intensity
- Weariness
- Madness
- Wisdom
- Predatory focus

#### Oral Cavity & Dentition
<!-- path: physiological-profile.features_of_identity_expression.oral_cavity_dentition | type: text -->

Describe lips, tongue (forked, prehensile, barbed?), and teeth.

Questions:

- What is their primary function: speech, sustenance, combat, or ritual?

Examples:

- Human-like
- Fangs
- Tusks
- Serrated
- Mandibles
- Retractable

#### Olfactory & Auditory Appendages
<!-- path: physiological-profile.features_of_identity_expression.olfactory_auditory_appendages | type: text -->

Detail the nose (or equivalent sensory organs), ears (shape, size, pointed, lobeless, finned), antennae, or frills. Note any piercings, adornments, or ritual mutilations.

#### Cephalic Adornments (Hair, Plumage, Crests, Horns, etc.)
<!-- path: physiological-profile.features_of_identity_expression.cephalic_adornments_hair_plumage_crests | type: text -->

Describe texture, color, style, and length.

Questions:

- Do these serve as natural weaponry, display features, indicators of rank/age, or have cultural/ritual significance?

#### Facial Markings (Natural & Acquired)
<!-- path: physiological-profile.features_of_identity_expression.facial_markings_natural_acquired | type: text -->

Detail birthmarks, freckles, scars (note their origin if known – battle, accident, self-inflicted, ritual ), tattoos (symbols, tribal markings, brands of ownership/shame/honor), cosmetic alterations, or patterns in scales/fur.

Questions:

- What stories do these marks tell?
- How do they impact social interaction or self-perception, especially in Mature contexts ?

Examples:

- A brand signifying a past of sexual slavery
- Ritual scars indicating a painful spiritual awakening

## Core of Vitality & Vulnerability
<!-- section: physiological-profile.core_of_vitality_vulnerability -->

#### Chest, Shoulders & Back
<!-- path: physiological-profile.core_of_vitality_vulnerability.chest_shoulders_back | type: text -->

Detail musculature, definition, breadth of shoulders. Note the presence of natural armor (plates, thickened hide), ridges, spines, or visible attachment points for wings or other appendages.

#### Abdomen
<!-- path: physiological-profile.core_of_vitality_vulnerability.abdomen | type: text -->

Describe its form.

Questions:

- Are there ritual markings, brands, or surgical scars present?

Examples:

- Taut
- Soft
- Scarred
- Distended

#### Markings of Significance (Across Torso)
<!-- path: physiological-profile.core_of_vitality_vulnerability.markings_of_significance_across_torso | type: text -->

Detail large tattoos depicting allegiances or beliefs, magical glyphs seared or carved into the flesh, brands signifying servitude or a condemned past, extensive scarring from battles, torture, or transformative rituals.

#### Navel, Waist & Hips
<!-- path: physiological-profile.core_of_vitality_vulnerability.navel_waist_hips | type: text -->

Note any unique features, adornments, or proportions that are significant.

### Sexual Characteristics
<!-- subsection: physiological-profile.core_of_vitality_vulnerability.sexual_characteristics_primary_secondary -->

#### Breasts/Chest (Female/Feminine characters, or as applicable)
<!-- path: physiological-profile.core_of_vitality_vulnerability.sexual_characteristics_primary_secondary.breasts_chest_female_feminine | type: text -->

Note development, shape, firmness, size. Describe nipples (areolae color/size, protuberance, sensitivity, piercings, scarring, number, location if non-standard).

#### Genitalia (All Genders/As Applicable)
<!-- path: physiological-profile.core_of_vitality_vulnerability.sexual_characteristics_primary_secondary.genitalia_all_genders_as_applicable | type: text -->

Describe form. Note appearance, size, unique physiological features. Detail any piercings, ritual modifications, or brands.

Questions:

- How does this anatomy relate to species-specific reproduction, pleasure, gender identity, or magical practices?

Examples:

- Human-analogous penis/vulva
- Hermaphroditic
- Alien structures
- Retractable
- Cloaca
- Ovipositor
- Bioluminescent
- Barbs
- Spurs
- Multiple orifices
- Specialized glands

#### Pubic Region
<!-- path: physiological-profile.core_of_vitality_vulnerability.sexual_characteristics_primary_secondary.pubic_region | type: text -->

Describe covering (hair, scales, smooth), markings (mole, birthmarks, tattoos, piercings), or ritual shaving/adornment. Consider how these characteristics are perceived within their culture, and how they affect the character's sexual experiences, power dynamics, or vulnerabilities.

## Instruments of Action & Interaction
<!-- section: physiological-profile.instruments_of_action_interaction -->

#### Mobility & Dexterity Notes
<!-- path: physiological-profile.instruments_of_action_interaction.mobility_dexterity_notes | type: text -->

Questions:

- How does their limb structure affect their movement (speed, agility, climbing), combat style, or ability to perform delicate tasks?

### Arms & Hands
<!-- subsection: physiological-profile.instruments_of_action_interaction.arms_hands -->

Describe proportions, musculature, number of joints, or any extra limbs.

#### Hands
<!-- path: physiological-profile.instruments_of_action_interaction.arms_hands.hands | type: text -->

Detail size, shape, number of digits, presence of claws/talons, webbing, suckers, opposable thumbs, etc. Note calluses, scars, tattoos, or missing digits that speak of their profession, past, or allegiances.

### Legs & Feet
<!-- subsection: physiological-profile.instruments_of_action_interaction.legs_feet -->

Describe proportions, musculature, stance (digitigrade, plantigrade).

#### Feet
<!-- path: physiological-profile.instruments_of_action_interaction.legs_feet.feet | type: text -->

Detail size, shape, number of digits, presence of hooves, claws/talons, webbing, prehensile capabilities. Note scars, brands, or adaptations related to their environment or lifestyle.

Examples:

- Bound feet
- Calluses from rough terrain

## Wings, Tails, & The Unconventional
<!-- section: physiological-profile.wings_tails_the_unconventional -->

#### Extra Limbs or Other Unique Appendages
<!-- path: physiological-profile.wings_tails_the_unconventional.extra_limbs_or_other_unique_appendages | type: text -->

Describe tentacles, secondary arms, sensory stalks, ovipositors, or any other non-standard anatomical features. Detail their form, function, texture, and how they integrate with the main body.

### Wings
<!-- subsection: physiological-profile.wings_tails_the_unconventional.wings_if_present -->

#### Type & Structure
<!-- path: physiological-profile.wings_tails_the_unconventional.wings_if_present.type_structure | type: text -->

Describe bone structure, musculature, and articulation.

Examples:

- Feathered (avian)
- Leathery (bat-like)
- Insectoid (membranous)
- Energetic
- Vestigial

#### Span, Color, Markings
<!-- path: physiological-profile.wings_tails_the_unconventional.wings_if_present.span_color_markings | type: text -->

Questions:

- Are there patterns symbolic of rank, magic, or lineage?
- Signs of age, battle damage, or molting?

#### Functionality
<!-- path: physiological-profile.wings_tails_the_unconventional.wings_if_present.functionality | type: text -->

Examples:

- True flight
- Gliding
- Intimidation display
- Courtship ritual
- Defensive shield
- Generating currents

### Tail
<!-- subsection: physiological-profile.wings_tails_the_unconventional.tail_if_present -->

#### Type & Structure
<!-- path: physiological-profile.wings_tails_the_unconventional.tail_if_present.type_structure_2 | type: text -->

Questions:

- Is it scaled, furred, armored?

Examples:

- Prehensile
- Whip-like
- Clubbed
- Spade-tipped
- Finned
- Skeletal
- Segmented

#### Length, Articulation, Markings
<!-- path: physiological-profile.wings_tails_the_unconventional.tail_if_present.length_articulation_markings | type: text -->

Questions:

- Can it bear weight, express emotion, or be used as a weapon (barbs, stinger, constricting)?

## Internal & Esoteric Modifications/Conditions
<!-- section: physiological-profile.internal_esoteric_modifications -->

#### Scars of the Soul (Physically Manifested)
<!-- path: physiological-profile.internal_esoteric_modifications.scars_of_the_soul_physically_manifested | type: text -->

Does profound psychological trauma, deep moral corruption, or potent magical curses leave visible or tangible marks beyond conventional scarring?

Examples:

- Patches of perpetually cold skin
- A limb that never quite healed right after a betrayal
- Eyes that reflect past horrors
- A subtle withering

#### Energetic Signature & Aura (If Perceptible)
<!-- path: physiological-profile.internal_esoteric_modifications.energetic_signature_aura_if_perceptible | type: text -->

Questions:

- Describe its color, intensity, texture, or "flavor." Does it shift with mood, power usage, or proximity to certain stimuli?

### Cybernetic or Technological Augmentations
<!-- subsection: physiological-profile.internal_esoteric_modifications.cybernetic_or_technological -->

#### Location & Appearance
<!-- path: physiological-profile.internal_esoteric_modifications.cybernetic_or_technological.location_appearance | type: text -->

Questions:

- Are they seamless or crude?

Examples:

- Visible data ports
- Subdermal plating
- Glowing conduits
- Prosthetic limbs/organs
- Neural interfaces

#### Function & Impact
<!-- path: physiological-profile.internal_esoteric_modifications.cybernetic_or_technological.function_impact | type: text -->

Questions:

- What abilities do they grant?
- What are the dependencies, power requirements, or vulnerabilities?
- How do they affect the character's psyche or sense of self?

### Magical Infusions, Blessings, or Curses
<!-- subsection: physiological-profile.internal_esoteric_modifications.magical_infusions_blessings_or_curses -->

#### Nature of the Supernatural
<!-- path: physiological-profile.internal_esoteric_modifications.magical_infusions_blessings_or_curses.nature_of_the_magic | type: text -->

Examples:

- Elemental power thrumming beneath the skin
- Divine light causing a subtle glow
- Necrotic energy causing cold spots or withered flesh
- Demonic influence manifesting as subtle mutations

#### Visible/Tangible Signs
<!-- path: physiological-profile.internal_esoteric_modifications.magical_infusions_blessings_or_curses.visible_tangible_signs | type: text -->

Examples:

- Runes that appear on the skin during spellcasting
- Eyes that change color with emotional state
- Flesh that is unnaturally resilient or fragile
- Constant aura
- An unnatural scent

## Adornments & Presentation
<!-- section: physiological-profile.adornments_presentation -->

#### Typical Attire & Armor
<!-- path: physiological-profile.adornments_presentation.typical_attire_armor | type: text -->

Questions:

- How does clothing interact with their physical form?
- Does it conceal or accentuate certain features?
- Is it chosen for practicality, status, seduction, intimidation, or ritual purpose?

#### Jewelry, Piercings, & Ritual Adornments
<!-- path: physiological-profile.adornments_presentation.jewelry_piercings_ritual_adornments | type: text -->

What significance do these have?

Questions:

- Where are they worn?

Examples:

- Wards
- Symbols of rank/faith
- Trophies
- Items binding a spirit or magical contract
- Tools for pleasure/pain

#### Tools, Weapons, & Prosthetics Carried/Integrated
<!-- path: physiological-profile.adornments_presentation.tools_weapons_prosthetics_carried | type: text -->

Questions:

- How are these items carried or integrated with their body?
- Do they complement or compensate for physical traits?

## Sensory Landscape & Perceptible Presence
<!-- section: physiological-profile.sensory_landscape_perceptible_presence -->

#### Dominant Scent Profile
<!-- path: physiological-profile.sensory_landscape_perceptible_presence.dominant_scent_profile | type: text -->

Questions:

- What is their natural body odor (if any)?
- Do they use perfumes, ritual incenses, or emit pheromones (natural or artificial)?
- Does their magic, cybernetics, or species give them a unique scent ?

Examples:

- Ozone
- Sulfur
- Oil
- Decay
- Unnatural sweetness

#### Auditory Presence
<!-- path: physiological-profile.sensory_landscape_perceptible_presence.auditory_presence | type: text -->

Beyond their voice, what sounds does their body make?

Examples:

- The rustle of scales
- The hum of implants
- The click of claws
- The whisper of wings
- A tell-tale limp

#### Tactile Impression
<!-- path: physiological-profile.sensory_landscape_perceptible_presence.tactile_impression | type: text -->

Questions:

- What is the general tactile experience of their skin/covering ?

Examples:

- Warm
- Cold
- Rough
- Smooth
- Yielding
- Unyielding
- Vibrating

## Notes on Physical Vulnerabilities & Strengths
<!-- section: physiological-profile.notes_on_physical_vulnerabilities -->

#### Specific Physical Weak Points or Sensitivities
<!-- path: physiological-profile.notes_on_physical_vulnerabilities.specific_physical_weak_points_or | type: text -->

Questions:

- Are there areas unusually vulnerable to attack, pain, or specific substances/energies?

#### Areas of Exceptional Physical Resilience or Power Concentration
<!-- path: physiological-profile.notes_on_physical_vulnerabilities.areas_of_exceptional_physical | type: text -->

Psychological Profile.

Questions:

- Are certain body parts naturally armored, incredibly strong, or focal points for their innate abilities?

# Psychological Profile
<!-- id: psychological-profile | category: Characters & People | kind: component | component_of: character-profile | sig_status: component | origin: source | domains: fiction, memoir, any -->

Describes a character's inner life: personality traits, motivations, fears, beliefs, coping patterns and relationships.

## Basic Character Information
<!-- section: psychological-profile.basic_character_information -->

#### Name
<!-- path: psychological-profile.basic_character_information.name | type: text -->

#### Species/Race
<!-- path: psychological-profile.basic_character_information.species_race | type: text -->

#### Age
<!-- path: psychological-profile.basic_character_information.age | type: number -->

#### Occupation/Role
<!-- path: psychological-profile.basic_character_information.occupation_role | type: text -->

#### Place of Origin
<!-- path: psychological-profile.basic_character_information.place_of_origin | type: text -->

## Core Personality Traits
<!-- section: psychological-profile.core_personality_traits -->

#### Dominant Traits
<!-- path: psychological-profile.core_personality_traits.dominant_traits | type: list -->

List 3-5 key personality adjectives.

Examples:

- Courageous
- Cynical
- Compassionate

#### Temperament
<!-- path: psychological-profile.core_personality_traits.temperament | type: text -->

Examples:

- Sanguine
- Melancholic
- Choleric
- Phlegmatic
- A unique fantasy/sci-fi equivalent

#### Introversion/Extroversion
<!-- path: psychological-profile.core_personality_traits.introversion_extroversion | type: text -->

Scale from highly introverted to highly extroverted.

#### Optimism/Pessimism
<!-- path: psychological-profile.core_personality_traits.optimism_pessimism | type: text -->

Scale from highly optimistic to highly pessimistic.

#### Stability/Volatility
<!-- path: psychological-profile.core_personality_traits.stability_volatility | type: text -->

Scale from emotionally stable to emotionally volatile.

## Motivations and Goals
<!-- section: psychological-profile.motivations_and_goals -->

#### Primary Motivation
<!-- path: psychological-profile.motivations_and_goals.primary_motivation | type: text -->

Questions:

- What is the character's driving force?

#### Short-Term Goals
<!-- path: psychological-profile.motivations_and_goals.short_term_goals | type: text -->

Questions:

- What does the character want to achieve immediately?

#### Long-Term Goals
<!-- path: psychological-profile.motivations_and_goals.long_term_goals | type: text -->

Questions:

- What does the character aspire to in the distant future?

#### Hidden Motivations
<!-- path: psychological-profile.motivations_and_goals.hidden_motivations | type: text -->

Questions:

- Are there motivations the character keeps secret?

#### Core Desires
<!-- path: psychological-profile.motivations_and_goals.core_desires | type: text -->

Questions:

- What does the character fundamentally yearn for?

## Fears and Weaknesses
<!-- section: psychological-profile.fears_and_weaknesses -->

#### Greatest Fear
<!-- path: psychological-profile.fears_and_weaknesses.greatest_fear | type: text -->

Questions:

- What is the character's deepest fear?

#### Other Significant Fears
<!-- path: psychological-profile.fears_and_weaknesses.other_significant_fears | type: list -->

List other fears that influence the character's actions.

#### Vulnerabilities
<!-- path: psychological-profile.fears_and_weaknesses.vulnerabilities | type: text -->

Questions:

- What are the character's emotional, physical, or mental weaknesses?

#### Triggers
<!-- path: psychological-profile.fears_and_weaknesses.triggers | type: text -->

Questions:

- What can cause the character to react strongly or negatively?

#### Limitations
<!-- path: psychological-profile.fears_and_weaknesses.limitations | type: text -->

Questions:

- What are the character's inherent limitations or flaws?

## Beliefs and Values
<!-- section: psychological-profile.beliefs_and_values -->

#### Core Beliefs
<!-- path: psychological-profile.beliefs_and_values.core_beliefs | type: text -->

Questions:

- What does the character believe to be fundamentally true about the world?

#### Moral Compass
<!-- path: psychological-profile.beliefs_and_values.moral_compass | type: text -->

Questions:

- What guides the character's sense of right and wrong?

#### Religious/Spiritual Beliefs
<!-- path: psychological-profile.beliefs_and_values.religious_spiritual_beliefs | type: text -->

Questions:

- Does the character adhere to any religion or spiritual philosophy?

#### Ideological Stance
<!-- path: psychological-profile.beliefs_and_values.ideological_stance | type: text -->

Questions:

- What are the character's political or societal beliefs?

#### Prejudices/Biases
<!-- path: psychological-profile.beliefs_and_values.prejudices_biases | type: text -->

Questions:

- Does the character hold any prejudices or biases?

## Relationships
<!-- section: psychological-profile.relationships -->

#### Family History
<!-- path: psychological-profile.relationships.family_history | type: text -->

Questions:

- What is the character's relationship with their family?

#### Significant Relationships
<!-- path: psychological-profile.relationships.significant_relationships | type: list -->

List key relationships with other characters.

#### Friendships
<!-- path: psychological-profile.relationships.friendships | type: text -->

Questions:

- How does the character form and maintain friendships?

#### Romantic Interests
<!-- path: psychological-profile.relationships.romantic_interests | type: text -->

Questions:

- What are the character's views on love and romance?

#### Enemies/Rivals
<!-- path: psychological-profile.relationships.enemies_rivals | type: text -->

Questions:

- Who are the character's enemies or rivals, and why?

## Past Experiences
<!-- section: psychological-profile.past_experiences -->

#### Childhood Trauma
<!-- path: psychological-profile.past_experiences.childhood_trauma | type: text -->

Questions:

- Did the character experience any significant trauma in childhood?

#### Significant Events
<!-- path: psychological-profile.past_experiences.significant_events | type: list -->

List key events that shaped the character's personality.

#### Regrets
<!-- path: psychological-profile.past_experiences.regrets | type: text -->

Questions:

- What does the character regret from their past?

#### Accomplishments
<!-- path: psychological-profile.past_experiences.accomplishments | type: text -->

Questions:

- What are the character's proudest accomplishments?

#### Lessons Learned
<!-- path: psychological-profile.past_experiences.lessons_learned | type: text -->

Questions:

- What has the character learned from their experiences?

## Mental Health
<!-- section: psychological-profile.mental_health -->

#### Mental State
<!-- path: psychological-profile.mental_health.mental_state | type: text -->

Questions:

- Is the character mentally stable, or are there signs of mental illness?

#### Defense Mechanisms
<!-- path: psychological-profile.mental_health.defense_mechanisms | type: text -->

Questions:

- What defense mechanisms does the character employ?

#### Coping Mechanisms
<!-- path: psychological-profile.mental_health.coping_mechanisms | type: text -->

Questions:

- How does the character cope with stress or trauma?

#### Internal Conflicts
<!-- path: psychological-profile.mental_health.internal_conflicts | type: text -->

Questions:

- What internal conflicts does the character struggle with?

#### Self-Perception
<!-- path: psychological-profile.mental_health.self_perception | type: text -->

Questions:

- How does the character view themselves?

## Special Considerations
<!-- section: psychological-profile.special_considerations -->

#### Supernatural Abilities/Powers
<!-- path: psychological-profile.special_considerations.magical_abilities_powers | type: text -->

Questions:

- How do powers affect the character's psyche?

#### Technological Enhancements
<!-- path: psychological-profile.special_considerations.technological_enhancements | type: text -->

Questions:

- How do enhancements influence the character's thoughts and feelings?

#### Cultural Influences
<!-- path: psychological-profile.special_considerations.cultural_influences | type: text -->

Questions:

- How does the character's culture shape their psychology?

#### Alien/Otherworldly Factors
<!-- path: psychological-profile.special_considerations.alien_otherworldly_factors | type: text -->

Questions:

- Are there unique factors due to the character's species or origins?

#### Supernatural Experiences
<!-- path: psychological-profile.special_considerations.supernatural_experiences | type: text -->

Questions:

- Have any supernatural experiences impacted the character's mind?

## Notes and Observations
<!-- section: psychological-profile.notes_and_observations -->

#### Additional Details
<!-- path: psychological-profile.notes_and_observations.additional_details | type: text -->

Any other relevant psychological details not covered above.

#### Behavioral Patterns
<!-- path: psychological-profile.notes_and_observations.behavioral_patterns | type: text -->

Observe and note recurring behavior patterns.

#### Character Development Goals
<!-- path: psychological-profile.notes_and_observations.character_development_goals | type: text -->

Questions:

- How will the character evolve psychologically throughout the story?

# Sexuality & Intimacy Profile
<!-- id: sexuality-profile | category: Characters & People | kind: component | component_of: character-profile | sig_status: component | origin: source | domains: fiction, memoir | flag: shadow -->

*Display name: Sexual Profile*

Describes a character's gender identity, orientation, intimacy and relationship patterns for mature fiction.

## Core Sexual Identity & Orientation
<!-- section: sexuality-profile.core_sexual_identity_orientation -->

#### Pronouns
<!-- path: sexuality-profile.core_sexual_identity_orientation.pronouns | type: text -->

#### Gender Identity
<!-- path: sexuality-profile.core_sexual_identity_orientation.gender_identity | type: text -->

Examples:

- Cisgender
- Transgender
- Non-binary
- Agender
- Genderfluid
- Species-specific designation
- Unspecified

#### Sexual Orientation
<!-- path: sexuality-profile.core_sexual_identity_orientation.sexual_orientation | type: text -->

Examples:

- Heterosexual
- Homosexual
- Bisexual
- Pansexual
- Asexual
- Demisexual
- Greysexual
- Fluid
- Questioning
- Species-specific attraction markers

#### Romantic Orientation
<!-- path: sexuality-profile.core_sexual_identity_orientation.romantic_orientation | type: text -->

If different from sexual orientation.

Examples:

- Heteroromantic
- Homoromantic
- Biromantic
- Panromantic
- Aromantic

#### Relationship with Societal Norms (Regarding Gender/Sexuality)
<!-- path: sexuality-profile.core_sexual_identity_orientation.relationship_with_societal_norms | type: text -->

Examples:

- Conforming
- Rebelling
- Indifferent
- Unaware
- Impact of their culture's views

#### Self-Perception of Sexual Identity
<!-- path: sexuality-profile.core_sexual_identity_orientation.self_perception_of_sexual_identity | type: text -->

Questions:

- How do they view and feel about their own identity and orientations?

## Physicality & Embodiment of Sexuality
<!-- section: sexuality-profile.physicality_embodiment_of_sexuality -->

#### Relevant Anatomy (General Description)
<!-- path: sexuality-profile.physicality_embodiment_of_sexuality.relevant_anatomy_general_description | type: text -->

Describe primary and/or secondary sexual characteristics if pertinent. This can be human-analogous or entirely fantastical/alien. Consider unique species traits.

#### Personal Erogenous Zones (Customizable List)
<!-- path: sexuality-profile.physicality_embodiment_of_sexuality.personal_erogenous_zones_customizable | type: text -->

#### Primary Genital Zones & Sensitivities
<!-- path: sexuality-profile.physicality_embodiment_of_sexuality.primary_genital_zones_sensitivities | type: list -->

Specific areas and types of touch preferred or found intense.

#### Secondary/Extragenital Zones & Sensitivities
<!-- path: sexuality-profile.physicality_embodiment_of_sexuality.secondary_extragenital_zones | type: text -->

Examples:

- Neck
- Ears
- Inner thighs
- Breasts
- Lips
- Hands
- Feet
- Back
- Scalp
- Species-specific locations like membranes
- Antennae
- Scale patterns

#### Unique/Supernatural/Symbiote-Influenced Zones
<!-- path: sexuality-profile.physicality_embodiment_of_sexuality.unique_magical_symbiote_influenced_zones | type: text -->

Areas sensitive due to magical nature, symbiotic connection, or unique physiology.

#### Physical Manifestations of Arousal
<!-- path: sexuality-profile.physicality_embodiment_of_sexuality.physical_manifestations_of_arousal | type: text -->

Examples:

- Flushing
- Changes in breathing/heart rate
- Pupil dilation
- Glowing elements
- Scent release
- Magical aura shifts
- Symbiotic energy surges
- Specific physiological responses unique to the character/species

#### Relationship with Own Physical Form (in a Sexual Context)
<!-- path: sexuality-profile.physicality_embodiment_of_sexuality.relationship_with_own_physical_form_in | type: text -->

Examples:

- Comfort
- Pride
- Shame
- Dysmorphia
- Neutrality
- Fascination
- Weaponization

## Desire, Drive & Arousal Patterns
<!-- section: sexuality-profile.desire_drive_arousal_patterns -->

#### Libido/Sex Drive Level
<!-- path: sexuality-profile.desire_drive_arousal_patterns.libido_sex_drive_level | type: text -->

Examples:

- High
- Moderate
- Low
- Cyclical
- Situational
- Absent
- Factors that influence it

#### Primary Catalysts for Sexual Desire
<!-- path: sexuality-profile.desire_drive_arousal_patterns.primary_catalysts_for_sexual_desire | type: text -->

Questions:

- What sparks their interest?

Examples:

- Emotional connection
- Intellectual stimulation
- Physical appearance/attributes
- Scent
- Power dynamics
- Specific scenarios/archetypes
- Spiritual resonance
- Magical energies
- Primal instincts
- Species-specific pheromones/cycles

#### Key Triggers for Arousal (Physical, Mental, Emotional)
<!-- path: sexuality-profile.desire_drive_arousal_patterns.key_triggers_for_arousal_physical | type: text -->

Specific types of touch, visual/auditory stimuli, fantasies, memories, emotional states, environments, specific words/concepts, psychic impressions.

#### Expression of Desire & Arousal
<!-- path: sexuality-profile.desire_drive_arousal_patterns.expression_of_desire_arousal | type: text -->

Questions:

- How do they show they are interested or aroused?

Examples:

- Verbally (direct, suggestive, coded)
- Non-verbally (body language, eye contact)
- Energetically
- Behaviorally (seeking proximity, initiating touch)

#### Role & Nature of Sexual Fantasies/Imagination
<!-- path: sexuality-profile.desire_drive_arousal_patterns.role_nature_of_sexual_fantasies | type: text -->

Questions:

- Are they active fantasists?
- What themes dominate their fantasies?
- Do fantasies drive behavior or remain internal?

## Sexual Behaviors, Preferences & Boundaries
<!-- section: sexuality-profile.sexual_behaviors_preferences_boundaries -->

#### Preferred Context for Sexual Activity
<!-- path: sexuality-profile.sexual_behaviors_preferences_boundaries.preferred_context_for_sexual_activity | type: text -->

Examples:

- Solitary
- Partnered (one-on-one)
- Multiple partners
- Anonymous
- Within committed bonds
- Ritualistic
- Spontaneous

#### Preferred Types of Sexual Expression/Acts
<!-- path: sexuality-profile.sexual_behaviors_preferences_boundaries.preferred_types_of_sexual_expression | type: text -->

Examples:

- Sensual touch
- Kissing
- Penetrative (vaginal, anal, oral, other)
- Manual stimulation
- Non-penetrative (friction, frottage)
- Energetic exchange
- Psychic merging
- BDSM elements (specify roles/acts)
- Use of objects/tools
- Exhibitionism/voyeurism
- Species-specific acts

#### Approach to Foreplay & Aftercare
<!-- path: sexuality-profile.sexual_behaviors_preferences_boundaries.approach_to_foreplay_aftercare | type: text -->

Importance, preferences, duration.

#### Pace & Intensity Preferences
<!-- path: sexuality-profile.sexual_behaviors_preferences_boundaries.pace_intensity_preferences | type: text -->

Examples:

- Slow/sensual
- Fast/intense
- Varied
- Build-up

#### Attitude Towards Novelty & Experimentation
<!-- path: sexuality-profile.sexual_behaviors_preferences_boundaries.attitude_towards_novelty_experimentation | type: text -->

Examples:

- Eager
- Cautious
- Resistant
- Curious

#### Hard Limits (Non-Negotiable Boundaries)
<!-- path: sexuality-profile.sexual_behaviors_preferences_boundaries.hard_limits_non_negotiable_boundaries | type: text -->

Acts, scenarios, or dynamics they will unequivocally not engage in.

#### Soft Limits (Areas of Caution/Negotiation)
<!-- path: sexuality-profile.sexual_behaviors_preferences_boundaries.soft_limits_areas_of_caution_negotiation | type: text -->

Acts or scenarios requiring discussion, trust, or specific conditions.

#### Kinks, Fetishes, or Specific Paraphilias (If Applicable)
<!-- path: sexuality-profile.sexual_behaviors_preferences_boundaries.kinks_fetishes_or_specific_paraphilias | type: text -->

Detailed exploration if central to the character.

#### Consent Philosophy & Practice
<!-- path: sexuality-profile.sexual_behaviors_preferences_boundaries.consent_philosophy_practice | type: text -->

Questions:

- How do they understand, communicate, and respect consent?

## Orgasmic Experience & Climax
<!-- section: sexuality-profile.orgasmic_experience_climax -->

#### Nature of Orgasm/Climax
<!-- path: sexuality-profile.orgasmic_experience_climax.nature_of_orgasm_climax | type: text -->

Describe the typical experience.

Examples:

- Physical sensations (localized, full-body, energetic)
- Emotional release (joy, catharsis, vulnerability)
- Altered state of consciousness
- Intensity
- Duration. Are there different types of orgasms they experience?

#### Primary Triggers for Orgasm/Climax
<!-- path: sexuality-profile.orgasmic_experience_climax.primary_triggers_for_orgasm_climax | type: text -->

Specific stimulation, emotional state, build-up of energy, fantasy.

#### Expression of Orgasm/Climax
<!-- path: sexuality-profile.orgasmic_experience_climax.expression_of_orgasm_climax | type: text -->

Examples:

- Vocalizations
- Physical movements
- Energy discharge
- Tears
- Laughter
- Temporary loss of control

#### Capacity for Multiple Orgasms/Refractory Period
<!-- path: sexuality-profile.orgasmic_experience_climax.capacity_for_multiple_orgasms | type: text -->

If applicable to species/character.

#### Post-Orgasmic State & Sensations
<!-- path: sexuality-profile.orgasmic_experience_climax.post_orgasmic_state_sensations | type: text -->

Examples:

- Deep relaxation
- Contentment
- Heightened sensitivity
- Vulnerability
- Exhaustion
- Emotional clarity
- Spiritual connection

## Emotional & Psychological Landscape of Sexuality
<!-- section: sexuality-profile.emotional_psychological_landscape_of -->

#### Interplay of Sex & Emotion
<!-- path: sexuality-profile.emotional_psychological_landscape_of.interplay_of_sex_emotion | type: text -->

Questions:

- Is sex primarily a physical act, or intrinsically linked to emotional connection, love, power, vulnerability, spiritual union?
- How do different emotional states affect their sexuality?

#### Impact of Past Trauma on Current Sexuality
<!-- path: sexuality-profile.emotional_psychological_landscape_of.impact_of_past_trauma_on_current | type: text -->

Questions:

- How have significant negative experiences (physical, emotional, sexual abuse, loss, etc.) shaped their desires, fears, boundaries, ability to trust, perception of intimacy, or experience of pleasure?

Examples:

- Avoidance
- Hypersexuality
- Dissociation
- Specific triggers
- Numbness
- Pain instead of pleasure

#### Personal Philosophy of Sex & Intimacy
<!-- path: sexuality-profile.emotional_psychological_landscape_of.personal_philosophy_of_sex_intimacy | type: text -->

Questions:

- What are their beliefs about the purpose, meaning, and ethics of sexual expression and connection?

#### Capacity for Vulnerability & Trust in Sexual Contexts
<!-- path: sexuality-profile.emotional_psychological_landscape_of.capacity_for_vulnerability_trust_in | type: text -->

#### Presence of Guilt, Shame, or Anxiety Related to Sex
<!-- path: sexuality-profile.emotional_psychological_landscape_of.presence_of_guilt_shame_or_anxiety | type: text -->

Sources and manifestations.

#### Body Image & Self-Esteem (as it Relates to Sexuality)
<!-- path: sexuality-profile.emotional_psychological_landscape_of.body_image_self_esteem_as_it_relates_to | type: text -->

## Relational Dynamics & Intimacy
<!-- section: sexuality-profile.relational_dynamics_intimacy -->

#### Approach to Sexual Relationships
<!-- path: sexuality-profile.relational_dynamics_intimacy.approach_to_sexual_relationships | type: text -->

Examples:

- Seeking monogamy
- Polyamory
- Casual encounters
- Emotionally deep bonds
- Transactional arrangements
- Master/servant dynamics
- Species-specific pair-bonding

#### Communication Style Regarding Sex, Needs & Boundaries
<!-- path: sexuality-profile.relational_dynamics_intimacy.communication_style_regarding_sex_needs | type: text -->

Examples:

- Direct
- Indirect
- Avoidant
- Skilled
- Learning

#### Desired Level & Expression of Intimacy (Emotional, Physical, Spiritual)
<!-- path: sexuality-profile.relational_dynamics_intimacy.desired_level_expression_of_intimacy | type: text -->

#### Role & Perception of Power Dynamics in Sexual Relationships
<!-- path: sexuality-profile.relational_dynamics_intimacy.role_perception_of_power_dynamics_in | type: text -->

## Sexual Development & History
<!-- section: sexuality-profile.sexual_development_history -->

#### Early Experiences & Sexual Awakening
<!-- path: sexuality-profile.sexual_development_history.early_experiences_sexual_awakening | type: text -->

Age, context, formative impressions.

#### Significant Past Sexual or Romantic Encounters/Relationships
<!-- path: sexuality-profile.sexual_development_history.significant_past_sexual_or_romantic | type: text -->

Key positive, negative, or transformative experiences and their impact.

#### Learned Attitudes, Beliefs & Behaviors Regarding Sex
<!-- path: sexuality-profile.sexual_development_history.learned_attitudes_beliefs_behaviors | type: text -->

From upbringing, culture, peers, personal experiences, media, religious/philosophical teachings.

#### Evolution of Sexual Identity, Preferences & Expression Over Time
<!-- path: sexuality-profile.sexual_development_history.evolution_of_sexual_identity | type: text -->

## Unique Species / Magical / Symbiotic Influences
<!-- section: sexuality-profile.unique_species_magical_symbiotic -->

#### Species-Specific Biological Imperatives
<!-- path: sexuality-profile.unique_species_magical_symbiotic.species_specific_biological_imperatives | type: text -->

Examples:

- Reproductive cycles
- Mating seasons/rituals
- Pheromonal influences
- Unique anatomical features impacting sexuality according to race

#### Influence of Supernatural/Supernatural Abilities
<!-- path: sexuality-profile.unique_species_magical_symbiotic.influence_of_magic_supernatural | type: text -->

Can magic be used to enhance, suppress, or alter sexual experiences?

Questions:

- How do their powers affect their libido, sensations, attractions, or the nature of their sexual expression?

#### Impact of Symbiotic/Parasitic/Possessive Relationships
<!-- path: sexuality-profile.unique_species_magical_symbiotic.impact_of_symbiotic_parasitic | type: text -->

Shared sensations, conflicting desires, amplified urges, altered perceptions.

Questions:

- How does an external or internal entity influence or experience sexuality through the character?

#### Perception/Experience of Pleasure vs. Pain
<!-- path: sexuality-profile.unique_species_magical_symbiotic.perception_experience_of_pleasure_vs | type: text -->

Questions:

- Is this perception altered by their unique nature?
- Can pain be a component of pleasure, or vice-versa, in unusual ways?

## Narrative Exploration & Thematic Resonance
<!-- section: sexuality-profile.narrative_exploration_thematic_resonance -->

#### Key Themes Explored Through This Character's Sexuality
<!-- path: sexuality-profile.narrative_exploration_thematic_resonance.key_themes_explored_through_this | type: text -->

Examples:

- Trauma recovery
- Defining selfhood outside of symbiotic influence
- The nature of consent under duress/influence
- The meaning of pleasure in a life defined by death/decay
- The philosophy of desire when influenced by a primal force

#### Potential Character Arcs Related to Sexuality
<!-- path: sexuality-profile.narrative_exploration_thematic_resonance.potential_character_arcs_related_to | type: text -->

Examples:

- Journey towards healing
- Self-acceptance
- Understanding boundaries
- Integration of disparate parts of self
- Finding healthy connection

#### Core Conflicts (Internal/External) Stemming from Sexuality
<!-- path: sexuality-profile.narrative_exploration_thematic_resonance.core_conflicts_internal_external | type: text -->

#### Symbolism & Metaphors Associated with Their Sexuality
<!-- path: sexuality-profile.narrative_exploration_thematic_resonance.symbolism_metaphors_associated_with | type: text -->

## Media
<!-- block: media -->

- images, mood boards, or artistic representations that capture aspects of the character's sexuality, preferred aesthetics, or symbolic connections
- general Character page

# Behavioral Profile
<!-- id: behavioral-profile | category: Characters & People | kind: component | component_of: character-profile | sig_status: component | origin: source | domains: fiction, memoir, any -->

*Display name: The Social Contract: A Behavioral & Interaction Codex*

Describes how a character behaves and interacts socially: habits, communication style, reactions and social roles.

## Core Demeanor & Physical Presence
<!-- section: behavioral-profile.core_demeanor_physical_presence -->

#### Default Posture & Stance
<!-- path: behavioral-profile.core_demeanor_physical_presence.default_posture_stance | type: text -->

Examples:

- Rigid and formal
- Relaxed and open
- Coiled like a predator
- Slumped in weariness
- Defensively closed off

#### Gait & Movement
<!-- path: behavioral-profile.core_demeanor_physical_presence.gait_movement | type: text -->

Examples:

- Deliberate and heavy
- Swift and silent
- Graceful and fluid
- Hurried and anxious
- Clumsy

#### Resting Expression
<!-- path: behavioral-profile.core_demeanor_physical_presence.resting_expression | type: text -->

Examples:

- A neutral mask
- A faint
- Knowing smile
- A perpetual scowl
- Wide-eyed curiosity
- Weary sadness

#### Common Physical Tics & Habits
<!-- path: behavioral-profile.core_demeanor_physical_presence.common_physical_tics_habits | type: text -->

Examples:

- Tapping fingers
- Running a hand through hair
- Checking over their shoulder
- Cleaning a weapon
- Fidgeting with a piece of jewelry
- Clenching their jaw

#### General Aura/Vibe
<!-- path: behavioral-profile.core_demeanor_physical_presence.general_aura_vibe | type: text -->

The immediate, non-verbal impression they give off.

Examples:

- Intimidating
- Welcoming
- Mysterious
- Pathetic
- Calming
- Dangerous

## Communication Style
<!-- section: behavioral-profile.communication_style -->

### Verbal Expression
<!-- subsection: behavioral-profile.communication_style.verbal_expression -->

#### Voice & Tone
<!-- path: behavioral-profile.communication_style.verbal_expression.voice_tone | type: text -->

Examples:

- Loud
- Quiet
- Gravelly
- Smooth
- Monotone
- Highly expressive
- Breathy

#### Pacing & Cadence
<!-- path: behavioral-profile.communication_style.verbal_expression.pacing_cadence | type: text -->

Examples:

- Fast and clipped
- Slow and deliberate
- Rambling
- Hesitant

#### Vocabulary & Phrasing
<!-- path: behavioral-profile.communication_style.verbal_expression.vocabulary_phrasing | type: text -->

Examples:

- Formal and academic
- Laden with slang
- Crude and direct
- Poetic
- Archaic
- Filled with technical jargon

#### Use of Humor
<!-- path: behavioral-profile.communication_style.verbal_expression.use_of_humor | type: text -->

Examples:

- Witty and sharp
- Sarcastic
- Goofy
- Self-deprecating
- Dark
- None at all

### Non-Verbal Expression
<!-- subsection: behavioral-profile.communication_style.non_verbal_expression -->

#### Eye Contact
<!-- path: behavioral-profile.communication_style.non_verbal_expression.eye_contact | type: text -->

Examples:

- Direct and unflinching
- Shifty and avoidant
- Warm and engaging
- Analytical and scanning

#### Gestures
<!-- path: behavioral-profile.communication_style.non_verbal_expression.gestures | type: text -->

Examples:

- Expressive with hands
- Minimal and controlled
- Fidgety
- Uses gestures for emphasis

#### Personal Space
<!-- path: behavioral-profile.communication_style.non_verbal_expression.personal_space | type: text -->

Examples:

- Invades others' space
- Keeps a wide berth
- Comfortable with closeness from trusted individuals

#### Physical Contact
<!-- path: behavioral-profile.communication_style.non_verbal_expression.physical_contact | type: text -->

Examples:

- Casual and frequent toucher
- Formal (handshakes only)
- Avoids all physical contact
- Uses touch to dominate or intimidate

## Social Dynamics & Interaction Patterns
<!-- section: behavioral-profile.social_dynamics_interaction_patterns -->

#### In a Group/Crowd
<!-- path: behavioral-profile.social_dynamics_interaction_patterns.in_a_group_crowd | type: text -->

Examples:

- Becomes the center of attention
- Fades into the background
- Acts as a quiet observer
- Naturally assumes leadership
- Sticks close to allies

#### One-on-One
<!-- path: behavioral-profile.social_dynamics_interaction_patterns.one_on_one | type: text -->

Examples:

- Intense and focused
- Casual and disarming
- Awkward and shy
- Manipulative and probing

#### With Authority Figures
<!-- path: behavioral-profile.social_dynamics_interaction_patterns.with_authority_figures | type: text -->

Examples:

- Deferential
- Openly rebellious
- Subtly undermining
- Sycophantic
- Treats them as equals

#### With Subordinates/Inferiors
<!-- path: behavioral-profile.social_dynamics_interaction_patterns.with_subordinates_inferiors | type: text -->

Examples:

- Kind and mentoring
- Domineering and cruel
- Dismissive
- Paternalistic

#### Under Stress or Pressure
<!-- path: behavioral-profile.social_dynamics_interaction_patterns.under_stress_or_pressure | type: text -->

Examples:

- Becomes withdrawn and silent
- Lashes out verbally
- Becomes unnaturally calm and focused
- Lies pathologically
- Seeks comfort

#### When Comfortable/Relaxed: (What does their "true," unguarded self look like socially? e.g., Becomes more playful, speaks more freely, lets their posture relax).
<!-- path: behavioral-profile.social_dynamics_interaction_patterns.when_comfortable_relaxed_what_does | type: text -->

## Emotional Expression
<!-- section: behavioral-profile.emotional_expression -->

#### Joy/Happiness
<!-- path: behavioral-profile.emotional_expression.joy_happiness | type: text -->

Examples:

- A rare
- Small smile
- Loud
- Uninhibited laughter
- A quiet
- Contented sigh
- A manic energy

#### Anger/Frustration
<!-- path: behavioral-profile.emotional_expression.anger_frustration | type: text -->

Examples:

- Cold
- Dangerous silence
- Explosive rage
- Biting sarcasm
- Passive-aggression
- Physical violence

#### Sadness/Grief
<!-- path: behavioral-profile.emotional_expression.sadness_grief | type: text -->

Examples:

- Withdraws completely from others
- Quiet tears in private
- Becomes irritable and lashes out
- Seeks distraction

#### Fear/Anxiety
<!-- path: behavioral-profile.emotional_expression.fear_anxiety | type: text -->

Examples:

- Becomes hyper-vigilant
- Physical tics increase
- Voice becomes quiet or strained
- Bravado and overcompensation

#### Affection/Love
<!-- path: behavioral-profile.emotional_expression.affection_love | type: text -->

Examples:

- Acts of service
- Protective gestures
- Rare physical touch
- Verbal declarations
- Sharing secrets

#### Deception
<!-- path: behavioral-profile.emotional_expression.deception | type: text -->

Questions:

- What are their "tells" when lying?
- Or are they a perfect liar, becoming even calmer and more convincing?

## Mature Expression
<!-- section: behavioral-profile.mature_expression | flag: shadow -->

#### Behavior in Intimate/Sexual Contexts
<!-- path: behavioral-profile.mature_expression.behavior_in_intimate_sexual_contexts | type: text -->

Questions:

- How do their verbal and non-verbal styles change in these situations?

Examples:

- Tender and attentive
- Dominant and controlling
- Awkward and hesitant
- Clinical and detached
- Passionate and uninhibited
- Predatory

#### Behavior During/After Acts of Violence
<!-- path: behavioral-profile.mature_expression.behavior_during_after_acts_of_violence | type: text -->

Examples:

- Coldly efficient and professional
- Frenzied and brutal
- Regretful and shaken
- Exhilarated or aroused
- Dissociative and numb

#### Interaction with Power Dynamics
<!-- path: behavioral-profile.mature_expression.interaction_with_power_dynamics | type: text -->

Questions:

- How do they behave when wielding power over others vs. when being subjected to it?

Examples:

- Coercive
- Seductive
- Intimidating
- Defiant
- Submissive
- Manipulative

#### Expression of Vice or Addiction
<!-- path: behavioral-profile.mature_expression.expression_of_vice_or_addiction | type: text -->

Examples:

- Secretive and shameful
- Openly decadent
- Reckless and self-destructive
- Functional and controlled

# Character Page (Quick Reference)
<!-- id: character-page | category: Characters & People | kind: template | sig: CHA | sig_status: source | origin: source | domains: fiction, memoir -->

*Display name: Character Profile: [Name]*

A quick-reference page for a single character, summarizing key facts and linking to detailed profiles.

## Basic Information
<!-- section: character-page.basic_information -->

#### Full Name
<!-- path: character-page.basic_information.full_name | type: text -->

Person.

#### Aliases/Nicknames
<!-- path: character-page.basic_information.aliases_nicknames | type: text -->

#### Age
<!-- path: character-page.basic_information.age | type: number -->

#### Gender
<!-- path: character-page.basic_information.gender | type: text -->

#### Race/Species
<!-- path: character-page.basic_information.race_species | type: text -->

See: People / Sentient Species template.

Links to: `race`

#### Affiliations
<!-- path: character-page.basic_information.affiliations | type: link -->

See: Faction / Group template.

Links to: `faction`

#### Occupation/Role
<!-- path: character-page.basic_information.occupation_role | type: text -->

#### Birthplace
<!-- path: character-page.basic_information.birthplace | type: text -->

See: Settlement template.

Links to: `settlement`

#### Current Residence
<!-- path: character-page.basic_information.current_residence | type: text -->

See: Settlement template.

Links to: `settlement`

## Physical Description
<!-- section: character-page.physical_description -->

#### Height
<!-- path: character-page.physical_description.height | type: number -->

#### Weight/Build
<!-- path: character-page.physical_description.weight_build | type: text -->

#### Hair Color/Style
<!-- path: character-page.physical_description.hair_color_style | type: text -->

#### Eye Color/Shape
<!-- path: character-page.physical_description.eye_color_shape | type: text -->

#### Distinguishing Features
<!-- path: character-page.physical_description.distinguishing_features | type: text -->

Examples:

- Scars
- Tattoos
- Unique markings
- Cybernetic implants
- Magical auras

#### Common Attire/Style
<!-- path: character-page.physical_description.common_attire_style | type: text -->

## Personality & Psychology
<!-- section: character-page.personality_psychology -->

#### Core Personality Traits
<!-- path: character-page.personality_psychology.core_personality_traits | type: text -->

#### Strengths
<!-- path: character-page.personality_psychology.strengths | type: text -->

#### Weaknesses/Flaws
<!-- path: character-page.personality_psychology.weaknesses_flaws | type: text -->

#### Motivations/Goals
<!-- path: character-page.personality_psychology.motivations_goals | type: text -->

#### Fears/Phobias
<!-- path: character-page.personality_psychology.fears_phobias | type: text -->

#### Values/Beliefs
<!-- path: character-page.personality_psychology.values_beliefs | type: text -->

#### Quirks/Mannerisms
<!-- path: character-page.personality_psychology.quirks_mannerisms | type: text -->

#### Overall Disposition
<!-- path: character-page.personality_psychology.overall_disposition | type: text -->

Examples:

- Optimistic
- Cynical
- Calm
- Erratic

## History & Background
<!-- section: character-page.history_background -->

#### Early Life/Childhood
<!-- path: character-page.history_background.early_life_childhood | type: text -->

See: Event template.

Links to: `event`

#### Significant Life Events
<!-- path: character-page.history_background.significant_life_events | type: text -->

See: Event template.

Links to: `event`

#### Education/Training
<!-- path: character-page.history_background.education_training | type: text -->

#### Key Relationships (Family, Friends, Rivals)
<!-- path: character-page.history_background.key_relationships_family_friends_rivals | type: text -->

Person, Person, Person.

#### Major Conflicts/Challenges Faced
<!-- path: character-page.history_background.major_conflicts_challenges_faced | type: text -->

#### Turning Points
<!-- path: character-page.history_background.turning_points | type: text -->

## Abilities & Skills
<!-- section: character-page.abilities_skills -->

#### Combat Prowess
<!-- path: character-page.abilities_skills.combat_prowess | type: text -->

Examples:

- Weapon proficiency
- Fighting style

#### Supernatural Abilities
<!-- path: character-page.abilities_skills.magical_abilities | type: text -->

See: Magic System template.

Links to: `magic-system`

#### Technological Expertise
<!-- path: character-page.abilities_skills.technological_expertise | type: text -->

See: Technology Overview template.

Links to: `technology-overview`

#### Other Skills
<!-- path: character-page.abilities_skills.other_skills | type: text -->

Examples:

- Diplomacy
- Stealth
- Craftsmanship
- Knowledge
- Survival

#### Unique Talents/Powers
<!-- path: character-page.abilities_skills.unique_talents_powers | type: text -->

## Equipment & Possessions
<!-- section: character-page.equipment_possessions -->

#### Primary Weapons
<!-- path: character-page.equipment_possessions.primary_weapons | type: list -->

#### Armor/Protective Gear
<!-- path: character-page.equipment_possessions.armor_protective_gear | type: text -->

#### Key Items/Artifacts
<!-- path: character-page.equipment_possessions.key_items_artifacts | type: list -->

See: Mundane Item template.

Links to: `mundane-item`

#### Valuables/Assets
<!-- path: character-page.equipment_possessions.valuables_assets | type: text -->

## Relationships
<!-- section: character-page.relationships -->

#### Family
<!-- path: character-page.relationships.family | type: text -->

Describe relationships with parents, siblings, children, etc.

#### Friends/Allies
<!-- path: character-page.relationships.friends_allies | type: text -->

Detail key friendships and alliances.

#### Rivals/Enemies
<!-- path: character-page.relationships.rivals_enemies | type: text -->

Outline significant rivalries and enmities.

#### Romantic Interests
<!-- path: character-page.relationships.romantic_interests | type: text -->

Any past or present romantic entanglements.

## Narrative Role & Themes
<!-- section: character-page.narrative_role_themes -->

#### Primary Role in the Story
<!-- path: character-page.narrative_role_themes.primary_role_in_the_story | type: text -->

Examples:

- Protagonist
- Antagonist
- Mentor
- Comic relief

#### Key Themes Represented
<!-- path: character-page.narrative_role_themes.key_themes_represented | type: text -->

Examples:

- Redemption
- Revenge
- Corruption
- Innocence
- Freedom

#### Potential for Development
<!-- path: character-page.narrative_role_themes.potential_for_development | type: text -->

Questions:

- How might this character evolve throughout the narrative?

## Deeper Connections & Lore
<!-- section: character-page.deeper_connections_lore -->

#### Connections to Specific Lore/Myths
<!-- path: character-page.deeper_connections_lore.connections_to_specific_lore_myths | type: text -->

See: Lore Module template, Myth & Legend Entry template.

Links to: `lore-module`, `myth-legend-entry`

#### Influence of Specific Events
<!-- path: character-page.deeper_connections_lore.influence_of_specific_events | type: text -->

See: Event template.

Links to: `event`

#### Ties to Specific Locations
<!-- path: character-page.deeper_connections_lore.ties_to_specific_locations | type: link -->

See: Settlement template.

Links to: `settlement`

#### Associated Religions/Beliefs
<!-- path: character-page.deeper_connections_lore.associated_religions_beliefs | type: text -->

See: Faith / Belief System template.

Links to: `faith`

# Connection Dossier
<!-- id: connection-dossier | category: Characters & People | kind: template | sig: LNK | sig_status: source | origin: source | domains: any -->

*Display name: Connections*

Records one relationship between two entries: its type, status, foundations, visible signs and points of friction.

## Entry
<!-- section: connection-dossier.entry -->

#### Primary Entry
<!-- path: connection-dossier.entry.primary_entry | type: link -->

Link to the Character Profile template.

Links to: `character-profile`

#### Overview
<!-- path: connection-dossier.entry.overview | type: text -->

A one-sentence summary of this entry's role in the world and its primary conflicts/relationships.

## Connection
<!-- section: connection-dossier.name_of_connected_entry -->

#### Thematic Core
<!-- path: connection-dossier.name_of_connected_entry.thematic_core | type: text -->

What truth about the world or the characters does it reveal? ].

Questions:

- [What is the core narrative or thematic purpose of this relationship?

Examples:

- This bond explores the theme of co-dependency born from shared trauma

### Connection Type & Status
<!-- subsection: connection-dossier.name_of_connected_entry.connection_type_status -->

#### Type
<!-- path: connection-dossier.name_of_connected_entry.connection_type_status.type | type: text -->

Examples:

- Alliance
- Rivalry
- Symbiosis
- Parasitism
- Familial Bond
- Romantic Entanglement
- Co-dependency
- Patronage
- Vendetta

#### Sub-type
<!-- path: connection-dossier.name_of_connected_entry.connection_type_status.sub_type | type: text -->

Examples:

- (Alliance ->) Military
- Political
- Marriage
- (Rivalry ->) Commercial
- Ideological

#### Status
<!-- path: connection-dossier.name_of_connected_entry.connection_type_status.status | type: text -->

Examples:

- Active
- Dormant
- Developing
- Fraying
- Broken
- Secret
- Public

### Pillars of Connection
<!-- subsection: connection-dossier.name_of_connected_entry.pillars_of_connection_the_why -->

#### Societal/Political Pillar
<!-- path: connection-dossier.name_of_connected_entry.pillars_of_connection_the_why.societal_political_pillar | type: text -->

What political structures, laws, or cultural norms define it? ].

Questions:

- [How does society view this bond?

Examples:

- A formal trade agreement between two major factions
- A clandestine affair that violates core cultural tenets

#### Psychological/Emotional Pillar
<!-- path: connection-dossier.name_of_connected_entry.pillars_of_connection_the_why.psychological_emotional_pillar | type: text -->

Link to relevant Psychological/Sexual Profiles. ].

Questions:

- [What is the internal landscape of this bond?

Examples:

- Character A's connection to Character B is defined by a deep-seated trauma bond, while Character B's is rooted in possessiveness

#### Resource/Power Dynamic Pillar
<!-- path: connection-dossier.name_of_connected_entry.pillars_of_connection_the_why.resource_power_dynamic_pillar | type: text -->

Is it balanced? ].

Questions:

- [Who holds the power and what is the basis of that power?

Examples:

- Faction A is dependent on Faction B for a critical resource, giving Faction B significant leverage
- Character A holds emotional power over Character B

#### Temporal/Historical Pillar
<!-- path: connection-dossier.name_of_connected_entry.pillars_of_connection_the_why.temporal_historical_pillar | type: text -->

Describe the origin point and major turning points. ].

Questions:

- [What key events from the Event Chronicle forged and later shaped this bond?

Examples:

- Forged during the 'Great War,' and later strained by the 'Throne Betrayal' incident

### Manifestations & Telltales
<!-- subsection: connection-dossier.name_of_connected_entry.manifestations_telltales_the_how -->

#### Behavioral
<!-- path: connection-dossier.name_of_connected_entry.manifestations_telltales_the_how.behavioral | type: text -->

[How does this connection visibly manifest in their behavior? ].

Examples:

- Character A unconsciously adopts Character B's mannerisms when stressed
- They avoid eye contact in public but share knowing glances

#### Dialogue
<!-- path: connection-dossier.name_of_connected_entry.manifestations_telltales_the_how.dialogue | type: text -->

[Are there specific verbal tics, inside jokes, loaded phrases, or topics they always avoid? ].

Examples:

- They never speak of the betrayal, and any mention of the character's family results in clipped, defensive responses

#### Symbolic
<!-- path: connection-dossier.name_of_connected_entry.manifestations_telltales_the_how.symbolic | type: text -->

[Are there shared symbols, objects, scars, or locations that represent this bond? ].

Examples:

- The matching ritual scars on their palms
- The ruined temple where they first met

### Points of Friction & Potential for Change
<!-- subsection: connection-dossier.name_of_connected_entry.points_of_friction_potential_for_change -->

#### Strengthening Catalyst
<!-- path: connection-dossier.name_of_connected_entry.points_of_friction_potential_for_change.strengthening_catalyst | type: text -->

Questions:

- What event or revelation could deepen this bond?

Examples:

- Facing a common enemy of superior power

#### Breaking Point
<!-- path: connection-dossier.name_of_connected_entry.points_of_friction_potential_for_change.breaking_point | type: text -->

What is the one line that cannot be crossed? ].

Questions:

- [What is the most likely thing to shatter this relationship?

Examples:

- A revelation that one was complicit in the other's past trauma
- A betrayal of their shared core principle

#### Narrative Hooks
<!-- path: connection-dossier.name_of_connected_entry.points_of_friction_potential_for_change.narrative_hooks | type: list -->

List 2-3 potential plot hooks or future scenes that could test or explore this connection. To add another connection, copy the "Connection Dossier" section from the line above and paste it here.

# TTRPG System
<!-- id: ttrpg-system | category: Game Design (TTRPG) | kind: template | sig: RPG | sig_status: source | origin: source | domains: games -->

*Display name: Homebrew TTRPG System Template*

Outlines a tabletop role-playing game system: core mechanics, character creation, progression, combat and playtesting.

## Game Overview
<!-- section: ttrpg-system.game_overview -->

#### Game Title
<!-- path: ttrpg-system.game_overview.game_title | type: text -->

#### Genre(s)
<!-- path: ttrpg-system.game_overview.genres | type: text -->

Examples:

- Fantasy
- Sci-Fi
- Horror
- Modern
- Post-Apocalyptic
- Steampunk

#### Overall Tone
<!-- path: ttrpg-system.game_overview.overall_tone | type: text -->

Examples:

- Gritty
- Epic
- Light-hearted
- Serious
- Dark
- Humorous

#### Key Themes
<!-- path: ttrpg-system.game_overview.key_themes | type: list -->

Examples:

- Exploration
- Survival
- Political Intrigue
- Moral Choices
- Heroism
- Despair

#### Target Audience
<!-- path: ttrpg-system.game_overview.target_audience | type: text -->

Examples:

- Experienced RPG players
- Newcomers
- Story-focused groups
- Combat-focused groups

#### Core Philosophy/Unique Selling Proposition (USP)
<!-- path: ttrpg-system.game_overview.core_philosophy_unique_selling | type: text -->

Questions:

- What makes your game unique or different?

## Setting & Lore
<!-- section: ttrpg-system.setting_lore -->

#### World/Setting Name
<!-- path: ttrpg-system.setting_lore.world_setting_name | type: text -->

#### Brief Setting Overview
<!-- path: ttrpg-system.setting_lore.brief_setting_overview | type: text -->

A concise summary of the setting.

#### Major Eras/Historical Events
<!-- path: ttrpg-system.setting_lore.major_eras_historical_events | type: list -->

#### Key Locations
<!-- path: ttrpg-system.setting_lore.key_locations | type: list -->

Continents, major cities, significant landmarks.

#### Dominant Cultures/Factions
<!-- path: ttrpg-system.setting_lore.dominant_cultures_factions | type: text -->

#### Cosmology/Supernatural Elements
<!-- path: ttrpg-system.setting_lore.cosmology_supernatural_elements | type: text -->

Questions:

- How does magic/supernatural phenomena work in the setting?
- Are there deities or other powerful entities?

#### Technological Level
<!-- path: ttrpg-system.setting_lore.technological_level | type: text -->

## Core Mechanics
<!-- section: ttrpg-system.core_mechanics -->

### Character Creation
<!-- subsection: ttrpg-system.core_mechanics.character_creation -->

#### Attributes/Stats
<!-- path: ttrpg-system.core_mechanics.character_creation.attributes_stats | type: text -->

Examples:

- Strength
- Dexterity
- Intelligence
- Wisdom
- Charisma
- Constitution – or your custom stats

#### Skills
<!-- path: ttrpg-system.core_mechanics.character_creation.skills | type: text -->

Questions:

- How do characters interact with the world and overcome challenges?

#### Classes/Archetypes
<!-- path: ttrpg-system.core_mechanics.character_creation.classes_archetypes | type: text -->

If applicable, define the roles and specializations characters can choose.

#### Races/Species
<!-- path: ttrpg-system.core_mechanics.character_creation.races_species | type: text -->

If applicable, define the available sentient species and their traits.

#### Character Progression/Advancement
<!-- path: ttrpg-system.core_mechanics.character_creation.character_progression_advancement | type: text -->

Questions:

- How do characters gain experience and improve?

#### Equipment & Wealth
<!-- path: ttrpg-system.core_mechanics.character_creation.equipment_wealth | type: text -->

Basic starting gear, currency system.

### Resolution System
<!-- subsection: ttrpg-system.core_mechanics.resolution_system -->

#### Dice Mechanic
<!-- path: ttrpg-system.core_mechanics.resolution_system.dice_mechanic | type: text -->

Examples:

- D20
- D6 pool
- D100
- Specific dice combinations

#### Core Resolution Process
<!-- path: ttrpg-system.core_mechanics.resolution_system.core_resolution_process | type: text -->

Questions:

- How are actions resolved?

Examples:

- Roll stat + skill vs. Difficulty Class

#### Success/Failure Outcomes
<!-- path: ttrpg-system.core_mechanics.resolution_system.success_failure_outcomes | type: text -->

Degrees of success, critical hits/failures.

#### Advantage/Disadvantage System
<!-- path: ttrpg-system.core_mechanics.resolution_system.advantage_disadvantage_system | type: text -->

Questions:

- If any, how do modifiers work?

### Combat
<!-- subsection: ttrpg-system.core_mechanics.combat -->

#### Initiative System
<!-- path: ttrpg-system.core_mechanics.combat.initiative_system | type: text -->

Questions:

- How is turn order determined?

#### Action Economy
<!-- path: ttrpg-system.core_mechanics.combat.action_economy | type: text -->

Questions:

- What can characters do on their turn?

#### Health/Damage System
<!-- path: ttrpg-system.core_mechanics.combat.health_damage_system | type: text -->

Questions:

- How is damage tracked?
- What happens when characters take damage?

#### Conditions/Statuses
<!-- path: ttrpg-system.core_mechanics.combat.conditions_statuses | type: text -->

Examples:

- Poisoned
- Stunned
- Bleeding
- Fatigued

#### Movement & Positioning
<!-- path: ttrpg-system.core_mechanics.combat.movement_positioning | type: text -->

Questions:

- How important is spatial awareness?

#### Cover/Obstruction Rules
<!-- path: ttrpg-system.core_mechanics.combat.cover_obstruction_rules | type: text -->

### Social Interaction
<!-- subsection: ttrpg-system.core_mechanics.social_interaction -->

#### Social Attributes/Skills
<!-- path: ttrpg-system.core_mechanics.social_interaction.social_attributes_skills | type: text -->

Questions:

- How are social encounters resolved?

#### Influence/Persuasion Mechanics
<!-- path: ttrpg-system.core_mechanics.social_interaction.influence_persuasion_mechanics | type: text -->

#### Intimidation/Deception Mechanics
<!-- path: ttrpg-system.core_mechanics.social_interaction.intimidation_deception_mechanics | type: text -->

#### NPC Reaction System
<!-- path: ttrpg-system.core_mechanics.social_interaction.npc_reaction_system | type: text -->

Questions:

- How do NPCs respond to player actions?

### Exploration & Downtime
<!-- subsection: ttrpg-system.core_mechanics.exploration_downtime -->

#### Travel & Navigation
<!-- path: ttrpg-system.core_mechanics.exploration_downtime.travel_navigation | type: text -->

Questions:

- How are journeys handled?

#### Resource Management
<!-- path: ttrpg-system.core_mechanics.exploration_downtime.resource_management | type: text -->

Food, water, supplies, ammunition.

#### Crafting/Repairing
<!-- path: ttrpg-system.core_mechanics.exploration_downtime.crafting_repairing | type: text -->

If applicable.

#### Research/Knowledge Gathering
<!-- path: ttrpg-system.core_mechanics.exploration_downtime.research_knowledge_gathering | type: text -->

#### Resting & Recovery
<!-- path: ttrpg-system.core_mechanics.exploration_downtime.resting_recovery | type: text -->

## Magic/Special Abilities System
<!-- section: ttrpg-system.magic_special_abilities_system -->

#### Source of Power
<!-- path: ttrpg-system.magic_special_abilities_system.source_of_power | type: text -->

Examples:

- Divine
- Arcane
- Psionic
- Innate
- Technological

#### Magic/Ability Rules
<!-- path: ttrpg-system.magic_special_abilities_system.magic_ability_rules | type: text -->

Examples:

- Spell slots
- Mana points
- Ritual casting
- Limited uses

#### Types/Schools of Magic/Abilities
<!-- path: ttrpg-system.magic_special_abilities_system.types_schools_of_magic_abilities | type: text -->

#### Casting/Activation Mechanic
<!-- path: ttrpg-system.magic_special_abilities_system.casting_activation_mechanic | type: text -->

#### Limitations/Costs/Consequences
<!-- path: ttrpg-system.magic_special_abilities_system.limitations_costs_consequences | type: text -->

Questions:

- What are the drawbacks or risks of using these powers?

#### Lore Integration
<!-- path: ttrpg-system.magic_special_abilities_system.lore_integration | type: text -->

Questions:

- How do these powers fit into the setting's lore?

## Game Master (GM) Tools & Guidance
<!-- section: ttrpg-system.game_master_gm_tools_guidance -->

#### Advice for Running the Game
<!-- path: ttrpg-system.game_master_gm_tools_guidance.advice_for_running_the_game | type: text -->

#### Session Preparation Checklist
<!-- path: ttrpg-system.game_master_gm_tools_guidance.session_preparation_checklist | type: text -->

#### Creating Encounters
<!-- path: ttrpg-system.game_master_gm_tools_guidance.creating_encounters | type: text -->

Guidance on balancing challenges.

#### Running Combat
<!-- path: ttrpg-system.game_master_gm_tools_guidance.running_combat | type: text -->

#### Handling Social Encounters
<!-- path: ttrpg-system.game_master_gm_tools_guidance.handling_social_encounters | type: text -->

#### Pacing & Narrative Flow
<!-- path: ttrpg-system.game_master_gm_tools_guidance.pacing_narrative_flow | type: text -->

#### Adjudicating Rules
<!-- path: ttrpg-system.game_master_gm_tools_guidance.adjudicating_rules | type: text -->

Tips for making rulings on the fly.

#### Rewarding Players
<!-- path: ttrpg-system.game_master_gm_tools_guidance.rewarding_players | type: text -->

XP, loot, narrative rewards.

#### Dealing with Player Agency
<!-- path: ttrpg-system.game_master_gm_tools_guidance.dealing_with_player_agency | type: text -->

#### Safety Tools
<!-- path: ttrpg-system.game_master_gm_tools_guidance.safety_tools | type: text -->

Suggestions for ensuring a comfortable and safe play environment.

## Best Practices & Design Principles
<!-- section: ttrpg-system.best_practices_design_principles -->

#### Design Goals
<!-- path: ttrpg-system.best_practices_design_principles.design_goals | type: text -->

Questions:

- What experience do you want to create for players?

#### Balancing Considerations
<!-- path: ttrpg-system.best_practices_design_principles.balancing_considerations | type: text -->

#### Player vs. GM Responsibilities
<!-- path: ttrpg-system.best_practices_design_principles.player_vs_gm_responsibilities | type: text -->

#### Narrative vs. Mechanical Priority
<!-- path: ttrpg-system.best_practices_design_principles.narrative_vs_mechanical_priority | type: text -->

#### Modularity & Customization
<!-- path: ttrpg-system.best_practices_design_principles.modularity_customization | type: text -->

Questions:

- How adaptable is your system?

#### Accessibility
<!-- path: ttrpg-system.best_practices_design_principles.accessibility | type: text -->

Ease of learning, clarity of rules.

## Resources
<!-- section: ttrpg-system.resources -->

#### Resources
<!-- path: ttrpg-system.resources.resources | type: text -->

Questions:

- Link Rulebook Draft.
- Link Character Sheet Template.
- Link GM Screen Reference/Table.
- Link Example Adventure/One-Shot.

## Playtesting Notes
<!-- section: ttrpg-system.playtesting_notes -->

#### Playtest Log
<!-- path: ttrpg-system.playtesting_notes.playtest_log | type: text -->

Date, Players, Feedback, Changes Made.

## Appendix
<!-- section: ttrpg-system.appendix -->

#### Glossary of Terms
<!-- path: ttrpg-system.appendix.glossary_of_terms | type: text -->

#### Index
<!-- path: ttrpg-system.appendix.index | type: text -->

#### Inspiration & Bibliography
<!-- path: ttrpg-system.appendix.inspiration_bibliography | type: text -->

Other games, books, media that inspired your design.

## Table: Date, Players, Key Feedback, Changes Implemented (Playtesting Notes)
<!-- block: table -->

| Date | Players | Key Feedback | Changes Implemented |
|---|---|---|---|

# Homebrew Rules
<!-- id: homebrew-rules | category: Game Design (TTRPG) | kind: template | sig: RUL | sig_status: catalog | origin: source | domains: games -->

*Display name: Homebrew Rules Template*

Organizes custom rules for an existing game system: rule text, rationale, balance and playtest notes.

## Basic Information
<!-- section: homebrew-rules.basic_information -->

#### Rule Name
<!-- path: homebrew-rules.basic_information.rule_name | type: text -->

#### Game System
<!-- path: homebrew-rules.basic_information.game_system | type: text -->

Examples:

- D&D 5e
- Pathfinder

#### Category
<!-- path: homebrew-rules.basic_information.category | type: text -->

Examples:

- Combat
- Magic
- Skills
- Items
- Character Creation

#### Creator
<!-- path: homebrew-rules.basic_information.creator | type: text -->

#### Date Created
<!-- path: homebrew-rules.basic_information.date_created | type: text -->

#### Version
<!-- path: homebrew-rules.basic_information.version | type: text -->

#### Status
<!-- path: homebrew-rules.basic_information.status | type: text -->

Playtest, Final, In Progress.

## Rule Description
<!-- section: homebrew-rules.rule_description -->

#### Summary
<!-- path: homebrew-rules.rule_description.summary | type: text -->

A brief overview of what the rule does.

#### Detailed Explanation
<!-- path: homebrew-rules.rule_description.detailed_explanation | type: text -->

A complete description of the rule, including how it works and any specific mechanics.

#### Purpose
<!-- path: homebrew-rules.rule_description.purpose | type: text -->

Questions:

- Why was this rule created?
- What problem does it solve or what new gameplay element does it add?

#### Inspiration
<!-- path: homebrew-rules.rule_description.inspiration | type: text -->

Questions:

- What inspired this rule?
- Are there any existing rules or concepts it builds upon or alters?

## Mechanics
<!-- section: homebrew-rules.mechanics -->

#### Dice Rolls
<!-- path: homebrew-rules.mechanics.dice_rolls | type: text -->

Any dice that are used, and how they are rolled.

#### Modifiers
<!-- path: homebrew-rules.mechanics.modifiers | type: text -->

Any modifiers to rolls or stats.

#### Conditions
<!-- path: homebrew-rules.mechanics.conditions | type: text -->

Any conditions that are applied or removed.

#### Actions
<!-- path: homebrew-rules.mechanics.actions | type: text -->

Any new actions that are introduced.

#### Resources
<!-- path: homebrew-rules.mechanics.resources | type: text -->

Any resources that are consumed or gained.

#### Saving Throws
<!-- path: homebrew-rules.mechanics.saving_throws | type: text -->

Any saving throws required or affected.

#### Difficulty Class (DC)
<!-- path: homebrew-rules.mechanics.difficulty_class_dc | type: text -->

Any DCs that are set.

#### Calculations
<!-- path: homebrew-rules.mechanics.calculations | type: text -->

Any formulas used to calculate results.

## Examples
<!-- section: homebrew-rules.examples -->

#### Example Scenario 1
<!-- path: homebrew-rules.examples.example_scenario_1 | type: text -->

A detailed example of the rule being used in a specific scenario.

#### Example Scenario 2
<!-- path: homebrew-rules.examples.example_scenario_2 | type: text -->

Another example to further clarify the rule's application.

#### Example Scenario 3
<!-- path: homebrew-rules.examples.example_scenario_3 | type: text -->

(Optional) An example of a potential edge case or unusual application.

## Interactions with Existing Rules
<!-- section: homebrew-rules.interactions_with_existing_rules -->

#### Conflicts
<!-- path: homebrew-rules.interactions_with_existing_rules.conflicts | type: text -->

Questions:

- How does this rule interact with existing rules that might conflict with it?

#### Synergies
<!-- path: homebrew-rules.interactions_with_existing_rules.synergies | type: text -->

Questions:

- How does this rule interact with existing rules in a positive way?

#### Changes to Existing Rules
<!-- path: homebrew-rules.interactions_with_existing_rules.changes_to_existing_rules | type: text -->

Questions:

- Does this rule require any changes to existing rules?

#### Clarifications
<!-- path: homebrew-rules.interactions_with_existing_rules.clarifications | type: text -->

Questions:

- Does this rule clarify any ambiguous existing rules?

## Playtesting Notes
<!-- section: homebrew-rules.playtesting_notes -->

#### Feedback from Playtesters
<!-- path: homebrew-rules.playtesting_notes.feedback_from_playtesters | type: text -->

Any feedback received from players during playtesting.

#### Adjustments Made
<!-- path: homebrew-rules.playtesting_notes.adjustments_made | type: text -->

Any adjustments made to the rule based on playtesting feedback.

#### Balance Considerations
<!-- path: homebrew-rules.playtesting_notes.balance_considerations | type: text -->

Questions:

- How does this rule affect game balance?

#### Potential Exploits
<!-- path: homebrew-rules.playtesting_notes.potential_exploits | type: text -->

Questions:

- Are there any potential exploits or ways to abuse this rule?

## Optional Rules/Variants
<!-- section: homebrew-rules.optional_rules_variants -->

#### Variant 1
<!-- path: homebrew-rules.optional_rules_variants.variant_1 | type: text -->

An alternative way to use the rule.

#### Variant 2
<!-- path: homebrew-rules.optional_rules_variants.variant_2 | type: text -->

Another alternative version of the rule.

#### Optional Modules
<!-- path: homebrew-rules.optional_rules_variants.optional_modules | type: text -->

How this rule could fit into a larger optional module of rules.

## Notes and Considerations
<!-- section: homebrew-rules.notes_and_considerations -->

#### DM Guidance
<!-- path: homebrew-rules.notes_and_considerations.dm_guidance | type: text -->

Any specific guidance for the Dungeon Master (DM) regarding this rule.

#### Player Guidance
<!-- path: homebrew-rules.notes_and_considerations.player_guidance | type: text -->

Any specific guidance for players regarding this rule.

#### Roleplaying Considerations
<!-- path: homebrew-rules.notes_and_considerations.roleplaying_considerations | type: text -->

How this rule might affect roleplaying.

#### Flavor/Setting
<!-- path: homebrew-rules.notes_and_considerations.flavor_setting | type: text -->

How this rule fits into the game's flavor or setting.

## Additional Notes
<!-- section: homebrew-rules.additional_notes -->

#### Additional Notes
<!-- path: homebrew-rules.additional_notes.additional_notes | type: text -->

Questions:

- Any other relevant information about the rule.

## Media
<!-- block: media -->

- a table or diagram illustrating the rule

# Custom Class
<!-- id: custom-class | category: Game Design (TTRPG) | kind: template | sig: CLS | sig_status: source | origin: source | domains: games -->

*Display name: TTRPG Custom Class Builder Template*

Builds a custom character class for a tabletop game: concept, core mechanics, level features, subclasses and balance.

## Basic Information
<!-- section: custom-class.basic_information -->

#### Class Name
<!-- path: custom-class.basic_information.class_name | type: text -->

#### Archetype/Role
<!-- path: custom-class.basic_information.archetype_role | type: text -->

Examples:

- Melee DPS
- Support Caster
- Stealth Striker
- Tank

#### Core Concept/Fantasy
<!-- path: custom-class.basic_information.core_concept_fantasy | type: text -->

Questions:

- What is the central idea or feeling of this class?

#### Key Themes
<!-- path: custom-class.basic_information.key_themes | type: list -->

Questions:

- What are the overarching ideas explored by this class?

Examples:

- Redemption
- Sacrifice
- Innovation
- Adaptation
- Corruption

#### Inspiration/Influences
<!-- path: custom-class.basic_information.inspiration_influences | type: text -->

Other classes, characters, stories, or real-world concepts that inspired this class.

## Core Mechanics
<!-- section: custom-class.core_mechanics -->

### Primary Ability Scores
<!-- subsection: custom-class.core_mechanics.primary_ability_scores -->

#### Primary Stat
<!-- path: custom-class.core_mechanics.primary_ability_scores.primary_stat | type: text -->

Examples:

- Strength
- Dexterity
- Constitution
- Intelligence
- Wisdom
- Charisma

#### Secondary Stat(s)
<!-- path: custom-class.core_mechanics.primary_ability_scores.secondary_stats | type: text -->

#### Tertiary Stat(s)
<!-- path: custom-class.core_mechanics.primary_ability_scores.tertiary_stats | type: text -->

### Hit Dice & Health
<!-- subsection: custom-class.core_mechanics.hit_dice_health -->

#### Hit Die
<!-- path: custom-class.core_mechanics.hit_dice_health.hit_die | type: text -->

Examples:

- 1d6
- 1d8
- 1d10
- 1d12

#### Starting HP (Level 1)
<!-- path: custom-class.core_mechanics.hit_dice_health.starting_hp_level_1 | type: text -->

#### HP Gained Per Level
<!-- path: custom-class.core_mechanics.hit_dice_health.hp_gained_per_level | type: text -->

After Level 1.

### Proficiencies
<!-- subsection: custom-class.core_mechanics.proficiencies -->

#### Armor
<!-- path: custom-class.core_mechanics.proficiencies.armor | type: text -->

Examples:

- Light
- Medium
- Heavy
- Shields

#### Weapons
<!-- path: custom-class.core_mechanics.proficiencies.weapons | type: text -->

Examples:

- Simple
- Martial
- Specific weapon types

#### Tools
<!-- path: custom-class.core_mechanics.proficiencies.tools | type: text -->

#### Saving Throws
<!-- path: custom-class.core_mechanics.proficiencies.saving_throws | type: text -->

#### Skills
<!-- path: custom-class.core_mechanics.proficiencies.skills | type: list -->

Number of skills, and list of available skills to choose from.

## Class Features by Level
<!-- section: custom-class.class_features_by_level -->

Create a table outlining the features gained at each level.

## Detailed Class Features
<!-- section: custom-class.detailed_class_features -->

For each unique feature listed in the table above, provide a detailed description.

### Feature Name 1
<!-- subsection: custom-class.detailed_class_features.feature_name_1 -->

#### Level Gained
<!-- path: custom-class.detailed_class_features.feature_name_1.level_gained | type: text -->

#### Description
<!-- path: custom-class.detailed_class_features.feature_name_1.description | type: text -->

#### Mechanics
<!-- path: custom-class.detailed_class_features.feature_name_1.mechanics | type: text -->

Questions:

- How does it work?
- Any dice rolls, resources, or limitations?

#### Flavor/Lore
<!-- path: custom-class.detailed_class_features.feature_name_1.flavor_lore | type: text -->

Questions:

- How does it connect to the class's concept?

### Feature Name 2
<!-- subsection: custom-class.detailed_class_features.feature_name_2 -->

#### Level Gained
<!-- path: custom-class.detailed_class_features.feature_name_2.level_gained_2 | type: text -->

#### Description
<!-- path: custom-class.detailed_class_features.feature_name_2.description_2 | type: text -->

#### Mechanics
<!-- path: custom-class.detailed_class_features.feature_name_2.mechanics_2 | type: text -->

#### Flavor/Lore
<!-- path: custom-class.detailed_class_features.feature_name_2.flavor_lore_2 | type: text -->

### Feature Name X
<!-- subsection: custom-class.detailed_class_features.feature_name_x -->

#### Level Gained
<!-- path: custom-class.detailed_class_features.feature_name_x.level_gained_3 | type: text -->

#### Description
<!-- path: custom-class.detailed_class_features.feature_name_x.description_3 | type: text -->

#### Mechanics
<!-- path: custom-class.detailed_class_features.feature_name_x.mechanics_3 | type: text -->

#### Flavor/Lore
<!-- path: custom-class.detailed_class_features.feature_name_x.flavor_lore_3 | type: text -->

## Subclasses/Archetypes
<!-- section: custom-class.subclasses_archetypes -->

If your class has different specializations, detail each subclass here.

### Subclass Name 1
<!-- subsection: custom-class.subclasses_archetypes.subclass_name_1 -->

#### Core Concept
<!-- path: custom-class.subclasses_archetypes.subclass_name_1.core_concept | type: text -->

#### Level Gained
<!-- path: custom-class.subclasses_archetypes.subclass_name_1.level_gained_4 | type: text -->

Questions:

- When does a player choose this subclass, and when do they gain features?

#### Subclass Features
<!-- path: custom-class.subclasses_archetypes.subclass_name_1.subclass_features | type: list -->

List and describe specific features unique to this subclass, ideally by level as well.

### Subclass Name 2
<!-- subsection: custom-class.subclasses_archetypes.subclass_name_2 -->

#### Core Concept
<!-- path: custom-class.subclasses_archetypes.subclass_name_2.core_concept_2 | type: text -->

#### Level Gained
<!-- path: custom-class.subclasses_archetypes.subclass_name_2.level_gained_5 | type: text -->

#### Subclass Features
<!-- path: custom-class.subclasses_archetypes.subclass_name_2.subclass_features_2 | type: text -->

## Class Resources/Mechanics
<!-- section: custom-class.class_resources_mechanics -->

Describe any unique resources  or mechanics  that this class uses.

#### Resource Name
<!-- path: custom-class.class_resources_mechanics.resource_name | type: text -->

#### Class Resources/Mechanics
<!-- path: custom-class.class_resources_mechanics.class_resources_mechanics | type: text -->

Questions:

- How it's Gained/Recovered
- How it's Spent

#### Impact on Gameplay
<!-- path: custom-class.class_resources_mechanics.impact_on_gameplay | type: text -->

## Roleplaying & Flavor
<!-- section: custom-class.roleplaying_flavor -->

### Creating a Character
<!-- subsection: custom-class.roleplaying_flavor.creating_a_character -->

#### Personality Traits
<!-- path: custom-class.roleplaying_flavor.creating_a_character.personality_traits | type: text -->

Common traits for this class.

#### Ideals
<!-- path: custom-class.roleplaying_flavor.creating_a_character.ideals | type: text -->

Questions:

- What values might a character of this class uphold?

#### Bonds
<!-- path: custom-class.roleplaying_flavor.creating_a_character.bonds | type: text -->

Questions:

- What connections might they form?

#### Flaws
<!-- path: custom-class.roleplaying_flavor.creating_a_character.flaws | type: text -->

Common weaknesses or struggles.

### Backgrounds
<!-- subsection: custom-class.roleplaying_flavor.backgrounds -->

#### Recommended Backgrounds
<!-- path: custom-class.roleplaying_flavor.backgrounds.recommended_backgrounds | type: text -->

Questions:

- Which existing backgrounds fit well with this class?

#### Unique Background Considerations
<!-- path: custom-class.roleplaying_flavor.backgrounds.unique_background_considerations | type: text -->

Questions:

- Are there any specific story hooks or minor adjustments for backgrounds when playing this class?

### Equipment
<!-- subsection: custom-class.roleplaying_flavor.equipment -->

#### Starting Equipment
<!-- path: custom-class.roleplaying_flavor.equipment.starting_equipment | type: list -->

List typical starting gear.

#### Thematic Equipment
<!-- path: custom-class.roleplaying_flavor.equipment.thematic_equipment | type: text -->

Questions:

- Any specific items or tools that fit the class fantasy?

## Strengths & Weaknesses
<!-- section: custom-class.strengths_weaknesses -->

### Strengths
<!-- subsection: custom-class.strengths_weaknesses.strengths -->

#### Combat Strengths
<!-- path: custom-class.strengths_weaknesses.strengths.combat_strengths | type: text -->

#### Exploration Strengths
<!-- path: custom-class.strengths_weaknesses.strengths.exploration_strengths | type: text -->

#### Social Strengths
<!-- path: custom-class.strengths_weaknesses.strengths.social_strengths | type: text -->

#### Unique Utility
<!-- path: custom-class.strengths_weaknesses.strengths.unique_utility | type: text -->

### Weaknesses
<!-- subsection: custom-class.strengths_weaknesses.weaknesses -->

#### Combat Weaknesses
<!-- path: custom-class.strengths_weaknesses.weaknesses.combat_weaknesses | type: text -->

#### Exploration Weaknesses
<!-- path: custom-class.strengths_weaknesses.weaknesses.exploration_weaknesses | type: text -->

#### Social Weaknesses
<!-- path: custom-class.strengths_weaknesses.weaknesses.social_weaknesses | type: text -->

#### Vulnerabilities
<!-- path: custom-class.strengths_weaknesses.weaknesses.vulnerabilities | type: text -->

## Balance Considerations & Playtesting Notes
<!-- section: custom-class.balance_considerations_playtesting_notes -->

#### Potential Balance Issues
<!-- path: custom-class.balance_considerations_playtesting_notes.potential_balance_issues | type: text -->

Areas that might be too strong or too weak.

#### Synergies
<!-- path: custom-class.balance_considerations_playtesting_notes.synergies | type: text -->

Questions:

- How does this class interact with other classes or game mechanics?

#### Counterplay
<!-- path: custom-class.balance_considerations_playtesting_notes.counterplay | type: text -->

Questions:

- How can adversaries challenge this class?

#### Design Goals
<!-- path: custom-class.balance_considerations_playtesting_notes.design_goals | type: text -->

Questions:

- What was the intention behind specific features or the class as a whole?

#### Playtest Feedback Notes
<!-- path: custom-class.balance_considerations_playtesting_notes.playtest_feedback_notes | type: text -->

Space to record observations during testing.

## Visual Aids / Lore Snippets
<!-- section: custom-class.visual_aids_lore_snippets -->

#### Short Lore Entry
<!-- path: custom-class.visual_aids_lore_snippets.short_lore_entry | type: text -->

A brief paragraph about the class's place in the setting, how it originated, or its societal perception.

#### Key Quote
<!-- path: custom-class.visual_aids_lore_snippets.key_quote | type: text -->

A memorable quote from a character of this class, or about the class.

## Table: Level, Proficiency Bonus, Features Gained (Class Features by Level)
<!-- block: table -->

| Level | Proficiency Bonus | Features Gained |
|---|---|---|
| 1 | +2 |  |
| 2 | +2 |  |
| 3 | +2 |  |
| 4 | +2 |  |
| 5 | +3 |  |
| 6 | +3 |  |
| 7 | +3 |  |
| 8 | +3 |  |
| 9 | +4 |  |
| 10 | +4 |  |
| 11 | +4 |  |
| 12 | +4 |  |
| 13 | +5 |  |
| 14 | +5 |  |
| 15 | +5 |  |
| 16 | +5 |  |
| 17 | +6 |  |
| 18 | +6 |  |
| 19 | +6 |  |
| 20 | +6 |  |

# Inventory System
<!-- id: inventory-system | category: Game Design (TTRPG) | kind: template | sig: INV | sig_status: catalog | origin: source | domains: games -->

*Display name: TTRPG Inventory Management System Template*

Defines how items are categorized, tracked, acquired and managed in a tabletop game.

## System Overview
<!-- section: inventory-system.system_overview -->

#### System Name
<!-- path: inventory-system.system_overview.system_name | type: text -->

#### Game System/Edition
<!-- path: inventory-system.system_overview.game_system_edition | type: text -->

#### Purpose
<!-- path: inventory-system.system_overview.purpose | type: text -->

Examples:

- Realism
- Resource scarcity
- Tactical depth
- Narrative focus

#### Complexity Level
<!-- path: inventory-system.system_overview.complexity_level | type: text -->

Examples:

- Simple (abstract tracking)
- Moderate (weight/encumbrance)
- Complex (individual item slots, durability)

#### Key Design Goals
<!-- path: inventory-system.system_overview.key_design_goals | type: list -->

## Item Categorization
<!-- section: inventory-system.item_categorization -->

This section details how items are categorized within the inventory system.

### Item Types
<!-- subsection: inventory-system.item_categorization.item_types -->

#### Weapons
<!-- path: inventory-system.item_categorization.item_types.weapons | type: text -->

Examples:

- Melee
- Ranged
- Firearms
- Magical

#### Armor
<!-- path: inventory-system.item_categorization.item_types.armor | type: text -->

Examples:

- Light
- Medium
- Heavy
- Shields

#### Consumables
<!-- path: inventory-system.item_categorization.item_types.consumables | type: text -->

Examples:

- Potions
- Food
- Ammo
- Spell Components

#### Tools/Equipment
<!-- path: inventory-system.item_categorization.item_types.tools_equipment | type: text -->

Examples:

- Lockpicks
- Climbing Gear
- Crafting Tools

#### Valuables
<!-- path: inventory-system.item_categorization.item_types.valuables | type: text -->

Examples:

- Coin
- Gems
- Art Objects

#### Quest Items
<!-- path: inventory-system.item_categorization.item_types.quest_items | type: text -->

Examples:

- MacGuffins
- Keys
- Documents

#### Miscellaneous
<!-- path: inventory-system.item_categorization.item_types.miscellaneous | type: text -->

Any other unique or plot-specific items.

### Material/Quality Tiers
<!-- subsection: inventory-system.item_categorization.material_quality_tiers -->

#### Common
<!-- path: inventory-system.item_categorization.material_quality_tiers.common | type: text -->

#### Uncommon
<!-- path: inventory-system.item_categorization.material_quality_tiers.uncommon | type: text -->

#### Rare
<!-- path: inventory-system.item_categorization.material_quality_tiers.rare | type: text -->

#### Epic
<!-- path: inventory-system.item_categorization.material_quality_tiers.epic | type: text -->

#### Legendary
<!-- path: inventory-system.item_categorization.material_quality_tiers.legendary | type: text -->

#### Unique/Artifact
<!-- path: inventory-system.item_categorization.material_quality_tiers.unique_artifact | type: text -->

## Inventory Tracking Mechanics
<!-- section: inventory-system.inventory_tracking_mechanics -->

This section outlines the rules and mechanics for tracking items.

### Encumbrance System
<!-- subsection: inventory-system.inventory_tracking_mechanics.encumbrance_system -->

#### Weight-Based
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.weight_based | type: text -->

#### Unit of Measurement
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.unit_of_measurement | type: text -->

Examples:

- Lbs
- Kg
- Arbitrary "slots

#### Character Strength/Size Modifier
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.character_strength_size_modifier | type: text -->

#### Encumbrance Tiers/Penalties
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.encumbrance_tiers_penalties | type: text -->

#### Light
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.light | type: text -->

Examples:

- No penalties

#### Medium
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.medium | type: text -->

Examples:

- -5ft movement
- Disadvantage on Dexterity checks

#### Heavy
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.heavy | type: text -->

Examples:

- Half movement
- Exhaustion
- Unable to cast spells

#### Slot-Based
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.slot_based | type: text -->

#### Total Slots per Character
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.total_slots_per_character | type: text -->

#### Item Slot Value
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.item_slot_value | type: text -->

Examples:

- Small items = 1 slot
- Large items = 2-3 slots

#### Container Slots
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.container_slots | type: text -->

Examples:

- Backpacks add X slots
- Pouches add Y slots

#### Abstract/Narrative
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.abstract_narrative | type: text -->

#### Description
<!-- path: inventory-system.inventory_tracking_mechanics.encumbrance_system.description | type: text -->

Examples:

- Characters can carry a reasonable amount of gear. GM will narrate when inventory becomes a burden

### Containers
<!-- subsection: inventory-system.inventory_tracking_mechanics.containers -->

#### Backpack
<!-- path: inventory-system.inventory_tracking_mechanics.containers.backpack | type: text -->

#### Capacity
<!-- path: inventory-system.inventory_tracking_mechanics.containers.capacity | type: text -->

#### Weight/Slots
<!-- path: inventory-system.inventory_tracking_mechanics.containers.weight_slots | type: text -->

#### Pouch/Belt Pouch
<!-- path: inventory-system.inventory_tracking_mechanics.containers.pouch_belt_pouch | type: text -->

#### Capacity
<!-- path: inventory-system.inventory_tracking_mechanics.containers.capacity_2 | type: text -->

#### Weight/Slots
<!-- path: inventory-system.inventory_tracking_mechanics.containers.weight_slots_2 | type: text -->

#### Quiver/Ammunition Case
<!-- path: inventory-system.inventory_tracking_mechanics.containers.quiver_ammunition_case | type: text -->

#### Capacity
<!-- path: inventory-system.inventory_tracking_mechanics.containers.capacity_3 | type: text -->

#### Weight/Slots
<!-- path: inventory-system.inventory_tracking_mechanics.containers.weight_slots_3 | type: text -->

#### Specialized Containers
<!-- path: inventory-system.inventory_tracking_mechanics.containers.specialized_containers | type: text -->

Examples:

- Scroll cases
- Potion bandoliers

#### Capacity
<!-- path: inventory-system.inventory_tracking_mechanics.containers.capacity_4 | type: text -->

#### Weight/Slots
<!-- path: inventory-system.inventory_tracking_mechanics.containers.weight_slots_4 | type: text -->

#### Vehicles/Mounts
<!-- path: inventory-system.inventory_tracking_mechanics.containers.vehicles_mounts | type: text -->

#### Capacity
<!-- path: inventory-system.inventory_tracking_mechanics.containers.capacity_5 | type: text -->

#### Limitations
<!-- path: inventory-system.inventory_tracking_mechanics.containers.limitations | type: text -->

### Item Condition & Durability
<!-- subsection: inventory-system.inventory_tracking_mechanics.item_condition_durability -->

#### Durability Points/Rating
<!-- path: inventory-system.inventory_tracking_mechanics.item_condition_durability.durability_points_rating | type: text -->

#### Degradation Triggers
<!-- path: inventory-system.inventory_tracking_mechanics.item_condition_durability.degradation_triggers | type: text -->

Examples:

- Critical failures
- Environmental hazards
- Specific attacks

#### Repair Mechanics
<!-- path: inventory-system.inventory_tracking_mechanics.item_condition_durability.repair_mechanics | type: text -->

#### Wear & Tear Effects
<!-- path: inventory-system.inventory_tracking_mechanics.item_condition_durability.wear_tear_effects | type: text -->

Examples:

- Reduced effectiveness
- Breakage

### Currency & Wealth
<!-- subsection: inventory-system.inventory_tracking_mechanics.currency_wealth -->

#### Primary Currency
<!-- path: inventory-system.inventory_tracking_mechanics.currency_wealth.primary_currency | type: text -->

#### Exchange Rates
<!-- path: inventory-system.inventory_tracking_mechanics.currency_wealth.exchange_rates | type: text -->

#### Gemstones/Valuables as Wealth
<!-- path: inventory-system.inventory_tracking_mechanics.currency_wealth.gemstones_valuables_as_wealth | type: text -->

#### Banking/Storage Systems
<!-- path: inventory-system.inventory_tracking_mechanics.currency_wealth.banking_storage_systems | type: text -->

## Item Acquisition & Disposal
<!-- section: inventory-system.item_acquisition_disposal -->

This section covers how items enter and leave the inventory.

### Acquisition Methods
<!-- subsection: inventory-system.item_acquisition_disposal.acquisition_methods -->

#### Looting/Scavenging
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.looting_scavenging | type: text -->

#### Random Roll Tables
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.random_roll_tables | type: text -->

#### Pre-determined Loot
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.pre_determined_loot | type: text -->

#### Purchasing
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.purchasing | type: text -->

#### Vendor Types
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.vendor_types | type: text -->

#### Market Availability
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.market_availability | type: text -->

#### Crafting/Creation
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.crafting_creation | type: text -->

#### Required Materials
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.required_materials | type: text -->

#### Skills/Tools
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.skills_tools | type: text -->

#### Quest Rewards
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.quest_rewards | type: text -->

#### Gift/Inheritance
<!-- path: inventory-system.item_acquisition_disposal.acquisition_methods.gift_inheritance | type: text -->

### Disposal Methods
<!-- subsection: inventory-system.item_acquisition_disposal.disposal_methods -->

#### Selling
<!-- path: inventory-system.item_acquisition_disposal.disposal_methods.selling | type: text -->

#### Buy/Sell Ratios
<!-- path: inventory-system.item_acquisition_disposal.disposal_methods.buy_sell_ratios | type: text -->

#### Fence/Black Market
<!-- path: inventory-system.item_acquisition_disposal.disposal_methods.fence_black_market | type: text -->

#### Discarding/Dropping
<!-- path: inventory-system.item_acquisition_disposal.disposal_methods.discarding_dropping | type: text -->

#### Consuming/Using Up
<!-- path: inventory-system.item_acquisition_disposal.disposal_methods.consuming_using_up | type: text -->

#### Donating/Giving Away
<!-- path: inventory-system.item_acquisition_disposal.disposal_methods.donating_giving_away | type: text -->

#### Breaking/Destroying
<!-- path: inventory-system.item_acquisition_disposal.disposal_methods.breaking_destroying | type: text -->

## Item Descriptions & Properties
<!-- section: inventory-system.item_descriptions_properties -->

This section outlines how individual items are detailed.

### Core Item Information
<!-- subsection: inventory-system.item_descriptions_properties.core_item_information -->

#### Item Name
<!-- path: inventory-system.item_descriptions_properties.core_item_information.item_name | type: text -->

#### Category
<!-- path: inventory-system.item_descriptions_properties.core_item_information.category | type: text -->

Link to Item Categorization.

#### Description
<!-- path: inventory-system.item_descriptions_properties.core_item_information.description_2 | type: text -->

#### Weight/Slot Value
<!-- path: inventory-system.item_descriptions_properties.core_item_information.weight_slot_value | type: text -->

#### Cost (Purchase/Sale)
<!-- path: inventory-system.item_descriptions_properties.core_item_information.cost_purchase_sale | type: text -->

### Functional Properties
<!-- subsection: inventory-system.item_descriptions_properties.functional_properties -->

#### Effect/Benefit
<!-- path: inventory-system.item_descriptions_properties.functional_properties.effect_benefit | type: text -->

Examples:

- +1 to attack rolls
- Heals 2d4 HP
- Provides light

#### Usage
<!-- path: inventory-system.item_descriptions_properties.functional_properties.usage | type: text -->

Examples:

- Action
- Bonus Action
- Reaction
- Continuous

#### Charges/Uses (if consumable)
<!-- path: inventory-system.item_descriptions_properties.functional_properties.charges_uses_if_consumable | type: text -->

#### Requirements
<!-- path: inventory-system.item_descriptions_properties.functional_properties.requirements | type: text -->

Examples:

- Attunement
- Specific Class
- Strength Score

#### Special Rules/Interactions
<!-- path: inventory-system.item_descriptions_properties.functional_properties.special_rules_interactions | type: text -->

### Narrative & Lore Properties
<!-- subsection: inventory-system.item_descriptions_properties.narrative_lore_properties -->

#### Lore/History
<!-- path: inventory-system.item_descriptions_properties.narrative_lore_properties.lore_history | type: text -->

#### Appearance
<!-- path: inventory-system.item_descriptions_properties.narrative_lore_properties.appearance | type: text -->

#### Sentient/Cursed/Blessed (if applicable)
<!-- path: inventory-system.item_descriptions_properties.narrative_lore_properties.sentient_cursed_blessed_if_applicable | type: text -->

#### Cultural Significance
<!-- path: inventory-system.item_descriptions_properties.narrative_lore_properties.cultural_significance | type: text -->

#### Known Origin/Creator
<!-- path: inventory-system.item_descriptions_properties.narrative_lore_properties.known_origin_creator | type: text -->

## Character Inventory Sheets
<!-- section: inventory-system.character_inventory_sheets -->

This section describes how character inventories are managed.

#### Digital Tools
<!-- path: inventory-system.character_inventory_sheets.digital_tools | type: text -->

Examples:

- Google Sheets
- Dedicated TTRPG Apps

### Physical Sheets
<!-- subsection: inventory-system.character_inventory_sheets.physical_sheets -->

#### Layout
<!-- path: inventory-system.character_inventory_sheets.physical_sheets.layout | type: text -->

Examples:

- Columns for item name
- Weight
- Quantity
- Notes

#### Space for Descriptions
<!-- path: inventory-system.character_inventory_sheets.physical_sheets.space_for_descriptions | type: text -->

## Integration with Game Mechanics
<!-- section: inventory-system.integration_with_game_mechanics -->

#### Combat
<!-- path: inventory-system.integration_with_game_mechanics.combat | type: text -->

Examples:

- Quick access to consumables
- Weapon switching rules

#### Exploration
<!-- path: inventory-system.integration_with_game_mechanics.exploration | type: text -->

Examples:

- Tracking rations
- Light sources
- Specialized gear

#### Social Interaction
<!-- path: inventory-system.integration_with_game_mechanics.social_interaction | type: text -->

Examples:

- Showing off valuables
- Bribing NPCs

#### Crafting/Enchanting
<!-- path: inventory-system.integration_with_game_mechanics.crafting_enchanting | type: text -->

Examples:

- Material lists
- Tool requirements

## Optional Rules/Advanced Features
<!-- section: inventory-system.optional_rules_advanced_features -->

#### Identification Mechanics
<!-- path: inventory-system.optional_rules_advanced_features.identification_mechanics | type: text -->

Examples:

- Requiring a skill check or specific spell to identify magic items

#### Storage & Banking Systems (In-Game)
<!-- path: inventory-system.optional_rules_advanced_features.storage_banking_systems_in_game | type: text -->

#### Item Scarcity & Availability
<!-- path: inventory-system.optional_rules_advanced_features.item_scarcity_availability | type: text -->

#### Random Item Generation Tables
<!-- path: inventory-system.optional_rules_advanced_features.random_item_generation_tables | type: text -->

## Example Item Entry
<!-- section: inventory-system.example_item_entry -->

## Additional Notes & Customization
<!-- section: inventory-system.additional_notes_customization -->

#### Additional Notes & Customization
<!-- path: inventory-system.additional_notes_customization.additional_notes_customization | type: text -->

Questions:

- Remember to tailor this template to your specific game system and the desired level of realism and complexity.
- Consider how inventory management can enhance your narrative and challenge players.
- Don't be afraid to add or remove sections as needed for your campaign.

## Table: Item Name, Category, Description, Weight/Slots, Cost (GP), Effect/Usage (Example Item Entry)
<!-- block: table -->

| Item Name | Category | Description | Weight/Slots | Cost (GP) | Effect/Usage |
|---|---|---|---|---|---|
| Special Properties | Potion of Healing | Consumable | A crimson liquid that glows faintly. Tastes vaguely of cherries. | 0.5 lbs / 0.5 slots | 50 |
| Heals 2d4+2 hit points. Consumed on use. | N/A | Goblin Shiv | Weapon (Melee) | A crudely made knife, likely fashioned from scavenged metal. | 1 lb / 1 slot |
| 5 | Deals 1d4 piercing damage. | Disadvantage on attack rolls if not proficient with light blades. | Adventurer's Pack | Container | A sturdy leather backpack with various pouches and straps. |
| 5 lbs / 1 slot (empty) | 25 | Adds 15 "slots" of carrying capacity. | Contains a bedroll, mess kit, tinderbox, 10 days of rations, and a waterskin. | A shard of a fallen star | Quest Item |
| A jagged, iridescent crystal that hums faintly with a strange energy. Cold to the touch. | 2 lbs / 1 slot | N/A | Emits dim light in a 5ft radius. Can be used to open a sealed gate. | Cannot be destroyed by mundane means. Attracts aberrations if held for too long. |  |

# Spell Description (Game Mechanics)
<!-- id: spell-description | category: Game Design (TTRPG) | kind: template | sig: SPD | sig_status: catalog | origin: source | domains: games -->

*Display name: Spell Description Template*

Describes a spell in game-mechanical terms: level, school, casting requirements, effects and scaling.

## Basic Information
<!-- section: spell-description.basic_information -->

#### Spell Name
<!-- path: spell-description.basic_information.spell_name | type: text -->

#### School of Magic
<!-- path: spell-description.basic_information.school_of_magic | type: text -->

Examples:

- Evocation
- Illusion
- Transmutation

#### Spell Level
<!-- path: spell-description.basic_information.spell_level | type: text -->

#### Casting Time
<!-- path: spell-description.basic_information.casting_time | type: text -->

#### Range
<!-- path: spell-description.basic_information.range | type: text -->

#### Components
<!-- path: spell-description.basic_information.components | type: text -->

Verbal, Somatic, Material.

#### Duration
<!-- path: spell-description.basic_information.duration | type: text -->

#### Saving Throw
<!-- path: spell-description.basic_information.saving_throw | type: text -->

If applicable.

#### Spell Resistance
<!-- path: spell-description.basic_information.spell_resistance | type: text -->

If applicable.

## Description and Effects
<!-- section: spell-description.description_and_effects -->

#### Detailed Description
<!-- path: spell-description.description_and_effects.detailed_description | type: text -->

Questions:

- What does the spell do?
- How does it look and feel?

#### Primary Effect
<!-- path: spell-description.description_and_effects.primary_effect | type: text -->

#### Secondary Effects
<!-- path: spell-description.description_and_effects.secondary_effects | type: text -->

#### Area of Effect
<!-- path: spell-description.description_and_effects.area_of_effect | type: text -->

Shape and size.

#### Damage Type
<!-- path: spell-description.description_and_effects.damage_type | type: text -->

If applicable.

#### Conditions Imposed
<!-- path: spell-description.description_and_effects.conditions_imposed | type: text -->

If applicable.

#### Special Properties
<!-- path: spell-description.description_and_effects.special_properties | type: text -->

Unique aspects of the spell.

## Mechanics and Casting
<!-- section: spell-description.mechanics_and_casting -->

#### Casting Method
<!-- path: spell-description.mechanics_and_casting.casting_method | type: text -->

Words, gestures, etc.

Questions:

- How is the spell cast?

#### Magical Energy Source
<!-- path: spell-description.mechanics_and_casting.magical_energy_source | type: text -->

Questions:

- What powers the spell?

#### Concentration Requirement
<!-- path: spell-description.mechanics_and_casting.concentration_requirement | type: text -->

If applicable.

#### Targeting Rules
<!-- path: spell-description.mechanics_and_casting.targeting_rules | type: text -->

Questions:

- How are targets selected?

#### Dispelling Methods
<!-- path: spell-description.mechanics_and_casting.dispelling_methods | type: text -->

Questions:

- How can the spell be countered?

#### Special Rules or Interactions
<!-- path: spell-description.mechanics_and_casting.special_rules_or_interactions | type: text -->

## Lore and History
<!-- section: spell-description.lore_and_history -->

#### Origin of the Spell
<!-- path: spell-description.lore_and_history.origin_of_the_spell | type: text -->

Questions:

- Who created it?
- How was it discovered?

#### Historical Uses
<!-- path: spell-description.lore_and_history.historical_uses | type: text -->

Significant instances where the spell was used.

#### Myths and Legends
<!-- path: spell-description.lore_and_history.myths_and_legends | type: text -->

Stories about the spell.

#### Variations of the Spell
<!-- path: spell-description.lore_and_history.variations_of_the_spell | type: text -->

Alternative versions or interpretations.

#### Famous Casters
<!-- path: spell-description.lore_and_history.famous_casters | type: text -->

Notable individuals known for using this spell.

## Visual and Sensory Effects
<!-- section: spell-description.visual_and_sensory_effects -->

#### Visual Appearance
<!-- path: spell-description.visual_and_sensory_effects.visual_appearance | type: text -->

Light, color, shapes, etc.

#### Sound Effects
<!-- path: spell-description.visual_and_sensory_effects.sound_effects | type: text -->

#### Smell/Aroma
<!-- path: spell-description.visual_and_sensory_effects.smell_aroma | type: text -->

If applicable.

#### Physical Sensations
<!-- path: spell-description.visual_and_sensory_effects.physical_sensations | type: text -->

Temperature changes, tingling, etc.

## Limitations and Drawbacks
<!-- section: spell-description.limitations_and_drawbacks -->

#### Potential Backlash
<!-- path: spell-description.limitations_and_drawbacks.potential_backlash | type: text -->

Negative consequences for the caster.

#### Weaknesses
<!-- path: spell-description.limitations_and_drawbacks.weaknesses | type: text -->

Questions:

- What is the spell ineffective against?

#### Conditions for Failure
<!-- path: spell-description.limitations_and_drawbacks.conditions_for_failure | type: text -->

Circumstances where the spell might not work.

#### Costs/Sacrifices
<!-- path: spell-description.limitations_and_drawbacks.costs_sacrifices | type: text -->

Questions:

- What must be given up to cast the spell?

## Social Impact
<!-- section: spell-description.social_impact -->

#### Public Perception
<!-- path: spell-description.social_impact.public_perception | type: text -->

Questions:

- How is the spell viewed by society?

#### Legality/Restrictions
<!-- path: spell-description.social_impact.legality_restrictions | type: text -->

Questions:

- Are there rules about using this spell?

#### Availability
<!-- path: spell-description.social_impact.availability | type: text -->

Questions:

- Who can learn or access the spell?

#### Ethical Considerations
<!-- path: spell-description.social_impact.ethical_considerations | type: text -->

Questions:

- Is the spell morally questionable?

## Additional Notes
<!-- section: spell-description.additional_notes -->

#### Additional Notes
<!-- path: spell-description.additional_notes.additional_notes | type: text -->

Questions:

- Any other relevant information about the spell.

## Media
<!-- block: media -->

- an image representing the spell's effect

# Quest
<!-- id: quest | category: Game Design (TTRPG) | kind: template | sig: QST | sig_status: source | origin: source | domains: games -->

*Display name: Paths of Peril: A Quest Design Ledger*

Designs a quest: premise, objectives, stakes, structure, key characters, rewards and moral complications.

## Basic Information
<!-- section: quest.basic_information -->

#### Quest Title
<!-- path: quest.basic_information.quest_title | type: text -->

#### Quest Giver
<!-- path: quest.basic_information.quest_giver | type: text -->

Name, description, location.

Questions:

- What are their overt and potentially hidden motivations?
- Are they trustworthy, desperate, manipulative, or themselves morally compromised?

#### Suggested Level/Difficulty
<!-- path: quest.basic_information.suggested_level_difficulty | type: text -->

#### Quest Location(s)
<!-- path: quest.basic_information.quest_locations | type: text -->

### Quest Type
<!-- subsection: quest.basic_information.quest_type -->

#### Consider types reflecting Mature themes
<!-- path: quest.basic_information.quest_type.consider_types_reflecting_mature_themes | type: text | flag: shadow -->

Moral Dilemma, Betrayal & Revenge, Rescue from Exploitation, Confronting Inner Demons/Corruption, Investigation of a Taboo, Desperate Survival, Heist of a Corrupting Artifact.

### Anticipated Rewards
<!-- subsection: quest.basic_information.anticipated_rewards_overt_covert -->

Gold, items, experience, reputation.

#### Consider less tangible rewards
<!-- path: quest.basic_information.anticipated_rewards_overt_covert.consider_less_tangible_rewards | type: text -->

a terrible secret learned, a dangerous alliance forged, a moral burden lifted or acquired, a scar upon the soul, a measure of clarity or despair.

## Quest Objective
<!-- section: quest.quest_objective -->

#### Main Goal(s)
<!-- path: quest.quest_objective.main_goals | type: text -->

Questions:

- What is the primary objective?
- Does the goal itself involve morally grey actions or touch upon Mature themes ?

Examples:

- Assassinate a corrupt official who also provides for the poor
- Retrieve a sacred text that contains dangerous, sanity-shattering truths
- Expose a dark practice that will destroy a community's fragile peace

#### Secondary Objectives (Optional)
<!-- path: quest.quest_objective.secondary_objectives_optional | type: text -->

#### Key Steps/Stages to Achieve Main Goal(s)
<!-- path: quest.quest_objective.key_steps_stages_to_achieve_main_goals | type: text -->

#### Completion Criteria
<!-- path: quest.quest_objective.completion_criteria | type: text -->

Questions:

- What defines success?
- Are there degrees of success, some of which might involve significant moral compromise or sacrifice?

## Quest Details
<!-- section: quest.quest_details -->

#### Background/Lore
<!-- path: quest.quest_details.background_lore | type: text -->

Questions:

- Why does this quest exist?
- What is the history or context that gives it weight?
- How does the backstory involve past traumas, societal injustices, forbidden desires, or acts of betrayal that set the stage for Mature themes?

#### Initial Situation
<!-- path: quest.quest_details.initial_situation | type: text -->

Questions:

- What is happening when the quest begins?

### Challenges/Obstacles
<!-- subsection: quest.quest_details.challenges_obstacles -->

#### Physical Threats
<!-- path: quest.quest_details.challenges_obstacles.physical_threats | type: text -->

Enemies, traps, environmental hazards.

#### Social/Political Obstacles
<!-- path: quest.quest_details.challenges_obstacles.social_political_obstacles | type: text -->

Examples:

- Oppressive laws
- Powerful factions blocking the way
- Deeply ingrained prejudices
- Societal taboos that must be navigated or broken

#### Moral/Ethical Dilemmas Encountered
<!-- path: quest.quest_details.challenges_obstacles.moral_ethical_dilemmas_encountered | type: text -->

Questions:

- What difficult choices will characters likely face during the quest, distinct from the overall objective?

#### Psychological Challenges
<!-- path: quest.quest_details.challenges_obstacles.psychological_challenges | type: text -->

Examples:

- Confronting fear
- Despair
- Temptation
- Tests of loyalty or sanity

### Key NPCs
<!-- subsection: quest.quest_details.key_npcs -->

#### Allies
<!-- path: quest.quest_details.key_npcs.allies | type: text -->

Questions:

- Who might help?
- What are their own stakes and potential hidden agendas?

#### Antagonists/Enemies
<!-- path: quest.quest_details.key_npcs.antagonists_enemies | type: text -->

Questions:

- Who stands in opposition?
- What are their motivations (are they purely evil, sympathetic, or victims of circumstance themselves)?

#### Neutral Parties/Information Brokers
<!-- path: quest.quest_details.key_npcs.neutral_parties_information_brokers | type: text -->

Questions:

- Who holds crucial information or resources?
- What price will they demand (information, a morally compromising favor, a future debt)?

## Quest Hook
<!-- section: quest.quest_hook -->

#### How is the Quest Offered/Discovered?
<!-- path: quest.quest_hook.how_is_the_quest_offered_discovered | type: text -->

Direct plea, rumor, desperate cry for help, cryptic message, accidental discovery.

Questions:

- How is the Quest Offered/Discovered?

#### Player Character Motivations
<!-- path: quest.quest_hook.player_character_motivations | type: text -->

(Standard rewards, a sense of justice, personal connection to the stakes).

Questions:

- What might draw characters into this quest?
- What Mature desires or fears might hook them: Revenge, desperate need for wealth/power, saving a loved one from a horrific fate, morbid curiosity about a dark secret, the allure of forbidden knowledge, being blackmailed or coerced?

#### Information Given at the Outset (And What is Concealed)
<!-- path: quest.quest_hook.information_given_at_the_outset_and | type: text -->

## Quest Progression & Player Agency
<!-- section: quest.quest_progression_player_agency -->

#### Key Events/Encounters
<!-- path: quest.quest_progression_player_agency.key_events_encounters | type: list -->

Specific planned events that advance the plot.

#### Potential Clues/Hints & Methods of Discovery
<!-- path: quest.quest_progression_player_agency.potential_clues_hints_methods_of | type: text -->

#### Critical Choices & Consequences (Mature Theme Focus)
<!-- path: quest.quest_progression_player_agency.critical_choices_consequences_mature | type: text | flag: shadow -->

Questions:

- What significant moral choices do characters face where the "right" path is unclear or non-existent?
- What are the immediate and long-term consequences (personal, social, psychological) of these choices?
- Do choices involve sacrificing innocents, betraying trusts, breaking deeply held vows, or embracing a lesser evil?
- Are there points of temptation, opportunities for corruption, or moments where characters might be coerced or seduced into morally questionable actions?

#### Potential Branching Paths or Alternate Solutions
<!-- path: quest.quest_progression_player_agency.potential_branching_paths_or_alternate | type: text -->

Questions:

- Are there multiple ways to approach objectives, some more ethically dubious than others?

## Quest Resolution
<!-- section: quest.quest_resolution -->

#### Success Conditions & Degrees of Success
<!-- path: quest.quest_resolution.success_conditions_degrees_of_success | type: text -->

#### Failure Conditions & Consequences of Failure
<!-- path: quest.quest_resolution.failure_conditions_consequences_of | type: text -->

Questions:

- Beyond simply not getting the reward, what are the grim outcomes of failure for the characters, the quest giver, or the wider world?

#### Outcome Variations
<!-- path: quest.quest_resolution.outcome_variations | type: text -->

Questions:

- Are there bittersweet victories, Pyrrhic victories, or outcomes where "success" leaves characters morally tainted or psychologically scarred?
- Can characters "fail" in a way that is narratively resonant but thematically dark?

#### Rewards Detailed (Beyond the Tangible)
<!-- path: quest.quest_resolution.rewards_detailed_beyond_the_tangible | type: text -->

Questions:

- What reputation shifts occur?
- What new enemies or uncomfortable allies are made?
- What psychological burdens or profound insights are gained?
- Does the quest grant access to forbidden knowledge, corrupting power, or a devastating truth?

## Additional Notes
<!-- section: quest.additional_notes -->

#### Specific Mature Themes Explored by this Quest
<!-- path: quest.additional_notes.specific_mature_themes_explored_by_this | type: text | flag: shadow -->

Examples:

- Betrayal
- Exploitation
- Addiction
- Moral relativism
- Trauma
- The nature of consent
- Sacrifice

#### Potential Triggers or Sensitive Content
<!-- path: quest.additional_notes.potential_triggers_or_sensitive_content | type: text -->

Notes for the game master/DM on handling potentially disturbing elements.

## Media
<!-- block: media -->

- A. [Placeholder for maps of key quest locations, if not detailed elsewhere.
- B. [Placeholder for an image of a key NPC, antagonist, or important item/clue.

# Skill
<!-- id: skill | category: Game Design (TTRPG) | kind: template | sig: SKL | sig_status: catalog | origin: source | domains: games -->

*Display name: Skill Creation Template*

Defines a new skill for a game system: governing attributes, uses, difficulty and progression.

## Basic Information
<!-- section: skill.basic_information -->

#### Skill Name
<!-- path: skill.basic_information.skill_name | type: text -->

#### Category
<!-- path: skill.basic_information.category | type: text -->

Examples:

- Combat
- Social
- Knowledge
- Exploration
- Magical
- Psionic
- Crafting

#### Prerequisites
<!-- path: skill.basic_information.prerequisites | type: text -->

Examples:

- Minimum stat
- Other skills
- Specific race/class
- Lore knowledge

#### Description (Brief)
<!-- path: skill.basic_information.description_brief | type: text -->

A concise summary of what the skill does.

## Detailed Description & Mechanics
<!-- section: skill.detailed_description_mechanics -->

#### Full Description
<!-- path: skill.detailed_description_mechanics.full_description | type: text -->

Explain in detail how the skill functions.

Questions:

- What actions does it allow?
- What effects does it have?

#### Core Mechanic
<!-- path: skill.detailed_description_mechanics.core_mechanic | type: text -->

Questions:

- How is the skill typically used?

Examples:

- Roll STAT + Skill Rank vs. DC
- Contested roll
- Automatic success in certain conditions

#### Scaling/Progression
<!-- path: skill.detailed_description_mechanics.scaling_progression | type: text -->

Questions:

- How does the skill improve over time or with investment?

Examples:

- Ranks
- Tiers
- Mastery levels
- Unlocking new abilities within the skill

#### Resource Cost
<!-- path: skill.detailed_description_mechanics.resource_cost | type: text -->

Questions:

- Does the skill consume any resources?

Examples:

- Stamina
- Mana
- Limited uses per day
- Specific components

#### Duration/Cooldown
<!-- path: skill.detailed_description_mechanics.duration_cooldown | type: text -->

Questions:

- If applicable, how long does the skill's effect last?
- Is there a cooldown period before it can be used again?

#### Range/Area of Effect
<!-- path: skill.detailed_description_mechanics.range_area_of_effect | type: text -->

Questions:

- If applicable, what is the skill's reach or the area it affects?

## Thematic & Lore Integration
<!-- section: skill.thematic_lore_integration -->

#### Lore Connection
<!-- path: skill.thematic_lore_integration.lore_connection | type: text -->

Questions:

- How does this skill fit into the world's lore?
- Is it ancient knowledge, a new innovation, a natural talent, a magical gift, or a forbidden technique?

#### Origin Story
<!-- path: skill.thematic_lore_integration.origin_story | type: text -->

Questions:

- Where did this skill come from?
- Who first developed or discovered it?

#### Cultural Significance
<!-- path: skill.thematic_lore_integration.cultural_significance | type: text -->

Questions:

- Is the skill common in certain cultures or factions?
- Is it revered, feared, or reviled?

#### Associated NPCs/Groups
<!-- path: skill.thematic_lore_integration.associated_npcs_groups | type: text -->

Questions:

- Are there specific individuals, organizations, or creatures known for possessing or teaching this skill?

## Balance Considerations
<!-- section: skill.balance_considerations -->

#### Potential Strengths
<!-- path: skill.balance_considerations.potential_strengths | type: text -->

Questions:

- What makes this skill powerful or desirable?

#### Potential Weaknesses/Limitations
<!-- path: skill.balance_considerations.potential_weaknesses_limitations | type: text -->

Questions:

- What are its drawbacks, counterplay options, or situations where it's ineffective?

#### Comparison to Existing Skills
<!-- path: skill.balance_considerations.comparison_to_existing_skills | type: text -->

Questions:

- How does this skill compare to similar abilities or mechanics already in the game?
- Does it overlap too much?

#### Abuse Potential
<!-- path: skill.balance_considerations.abuse_potential | type: text -->

Questions:

- Are there ways players could exploit this skill for unintended advantages?
- How can this be mitigated?

#### Impact on Game Flow
<!-- path: skill.balance_considerations.impact_on_game_flow | type: text -->

Questions:

- How will this skill affect combat, social encounters, exploration, or other aspects of gameplay?

## Examples & Edge Cases
<!-- section: skill.examples_edge_cases -->

#### Example Uses
<!-- path: skill.examples_edge_cases.example_uses | type: text -->

Provide 2-3 concrete examples of how a player might use this skill in play.

#### Success/Failure Examples
<!-- path: skill.examples_edge_cases.success_failure_examples | type: text -->

Describe what happens on a successful use versus a failed use of the skill.

#### Critical Success/Failure
<!-- path: skill.examples_edge_cases.critical_success_failure | type: text -->

Questions:

- Are there unique outcomes for exceptionally good or bad rolls?

#### Edge Cases/Rulings
<!-- path: skill.examples_edge_cases.edge_cases_rulings | type: text -->

Anticipate any unusual situations where the skill's application might be unclear and provide guidance.

## Visual & Flavor
<!-- section: skill.visual_flavor -->

#### Visual Description
<!-- path: skill.visual_flavor.visual_description | type: text -->

Questions:

- What does the skill look like when it's used?

Examples:

- A specific hand gesture
- A glowing aura
- A change in demeanor
- A unique sound

#### Associated Imagery
<!-- path: skill.visual_flavor.associated_imagery | type: text -->

Questions:

- What kind of mental image or aesthetic does this skill evoke?

#### Flavor Text/Quote
<!-- path: skill.visual_flavor.flavor_text_quote | type: text -->

A short piece of narrative text or a quote that captures the essence of the skill.

## Revisions & Playtesting Notes
<!-- section: skill.revisions_playtesting_notes -->

#### Version
<!-- path: skill.revisions_playtesting_notes.version | type: text -->

Date.

#### Revisions Made
<!-- path: skill.revisions_playtesting_notes.revisions_made | type: text -->

#### Playtest Observations
<!-- path: skill.revisions_playtesting_notes.playtest_observations | type: text -->

#### Future Adjustments
<!-- path: skill.revisions_playtesting_notes.future_adjustments | type: text -->

# Perk / Feat
<!-- id: perk-feat | category: Game Design (TTRPG) | kind: template | sig: FET | sig_status: catalog | origin: source | domains: games -->

*Display name: Perk/Feat Creation Template*

Defines a perk or feat: prerequisites, benefits, drawbacks and balance.

## Basic Information
<!-- section: perk-feat.basic_information -->

#### Perk/Feat Name
<!-- path: perk-feat.basic_information.perk_feat_name | type: text -->

#### Tier/Rarity
<!-- path: perk-feat.basic_information.tier_rarity | type: text -->

Examples:

- Minor
- Major
- Legendary
- Common
- Uncommon
- Rare

#### Prerequisites
<!-- path: perk-feat.basic_information.prerequisites | type: text -->

Examples:

- Minimum ability score
- Specific race
- Class level
- Other perks/feats
- Story events

#### Category
<!-- path: perk-feat.basic_information.category | type: text -->

Examples:

- Combat
- Social
- Exploration
- Magical
- Skill-based
- General

#### Source
<!-- path: perk-feat.basic_information.source | type: text -->

Examples:

- Character creation
- Specific training
- Divine blessing
- Ancient artifact
- Monster essence

## Description & Flavor Text
<!-- section: perk-feat.description_flavor_text -->

#### Short Description
<!-- path: perk-feat.description_flavor_text.short_description | type: text -->

A concise summary of what the perk/feat does.

#### Flavor Text/Lore
<!-- path: perk-feat.description_flavor_text.flavor_text_lore | type: text -->

A brief narrative or descriptive passage that explains the origin or nature of the perk/feat within the setting. This should enhance the thematic feel.

## Mechanical Effects
<!-- section: perk-feat.mechanical_effects -->

#### Core Benefit(s)
<!-- path: perk-feat.mechanical_effects.core_benefits | type: text -->

Describe the primary mechanical advantage(s) the perk/feat grants. Be specific with numbers, conditions, and targets.

#### Example
<!-- path: perk-feat.mechanical_effects.example | type: text -->

"Once per short rest, when you hit a creature with a weapon attack, you can choose to deal an additional 2d6 necrotic damage. This damage ignores resistance.".

#### Secondary Benefit(s) / Related Abilities
<!-- path: perk-feat.mechanical_effects.secondary_benefits_related_abilities | type: text -->

Questions:

- Are there any minor additional effects, interactions with existing abilities, or passive bonuses?

#### Example
<!-- path: perk-feat.mechanical_effects.example_2 | type: text -->

"You gain proficiency in the Intimidation skill. If you are already proficient, you add double your proficiency bonus to checks made with it.".

#### Limitations / Conditions
<!-- path: perk-feat.mechanical_effects.limitations_conditions | type: text -->

What restricts the use of this perk/feat?

Examples:

- Uses per day
- Specific types of actions
- Exhaustion
- Environmental factors
- Requires concentration

#### Example
<!-- path: perk-feat.mechanical_effects.example_3 | type: text -->

"This ability cannot be used if you are wearing heavy armor.".

#### Interactions
<!-- path: perk-feat.mechanical_effects.interactions | type: text -->

Note any synergistic or conflicting elements.

Questions:

- How does this perk/feat interact with other common game mechanics, skills, spells, or existing character abilities?

## Design & Balance Considerations
<!-- section: perk-feat.design_balance_considerations -->

#### Intended Power Level
<!-- path: perk-feat.design_balance_considerations.intended_power_level | type: text -->

What level of impact should this perk/feat have on a character's overall power?

Examples:

- Small
- Medium
- High

#### Impact on Game Flow
<!-- path: perk-feat.design_balance_considerations.impact_on_game_flow | type: text -->

Questions:

- How will this perk/feat affect combat pacing, social encounters, or exploration?
- Does it streamline or complicate things?

#### Player Choice
<!-- path: perk-feat.design_balance_considerations.player_choice | type: text -->

Questions:

- Why would a player choose this perk/feat over others?
- What niche does it fill?

#### Potential for Abuse / Unintended Consequences
<!-- path: perk-feat.design_balance_considerations.potential_for_abuse_unintended | type: text -->

Questions:

- Are there any combinations or interpretations that could break the game or lead to undesirable outcomes?
- How can these be mitigated?

#### Narrative Cost/Benefit
<!-- path: perk-feat.design_balance_considerations.narrative_cost_benefit | type: text -->

Does the perk/feat come with any narrative drawbacks or interesting story hooks?

Examples:

- A strange hunger
- A lingering curse
- A new rival

## Testing & Refinement
<!-- section: perk-feat.testing_refinement -->

#### Playtest Notes
<!-- path: perk-feat.testing_refinement.playtest_notes | type: text -->

#### Date
<!-- path: perk-feat.testing_refinement.date | type: text -->

Initial concept.

#### Date
<!-- path: perk-feat.testing_refinement.date_2 | type: text -->

First playtest with Person, noted X.

#### Date
<!-- path: perk-feat.testing_refinement.date_3 | type: text -->

Adjusted Y based on feedback.

#### Suggested Adjustments
<!-- path: perk-feat.testing_refinement.suggested_adjustments | type: text -->

#### Final Balance Assessment
<!-- path: perk-feat.testing_refinement.final_balance_assessment | type: text -->

## Visual & Thematic Aids
<!-- section: perk-feat.visual_thematic_aids -->

#### Visual & Thematic Aids
<!-- path: perk-feat.visual_thematic_aids.visual_thematic_aids | type: text -->

Questions:

- * VII. Additional Notes.
- File (Link to a detailed design document or related lore entry).
- Calendar event (Link to a playtesting session event).
- Place (Specific location in the world where this perk/feat might be learned or discovered).

# Homebrew Mechanic
<!-- id: homebrew-mechanic | category: Game Design (TTRPG) | kind: template | sig: MEC | sig_status: catalog | origin: source | domains: games -->

*Display name: Homebrew Mechanics*

Designs a new game mechanic: purpose, rules, resolution, integration with other rules and testing.

## Mechanic Identification & Overview
<!-- section: homebrew-mechanic.mechanic_identification_overview -->

#### Mechanic Name & Designations
<!-- path: homebrew-mechanic.mechanic_identification_overview.mechanic_name_designations | type: text -->

Formal name, common names, or player-facing titles.

Examples:

- The Resolve System
- An energy overload
- The Bleeding Wound Tracker
- Narrative Momentum Dice

#### Type of Mechanic
<!-- path: homebrew-mechanic.mechanic_identification_overview.type_of_mechanic | type: text -->

Examples:

- Combat System
- Social Interaction System
- Magic System
- Resource Management
- Narrative Control
- Character Progression
- Environmental Hazard
- Sanity/Corruption System
- Crafting/Economy System
- Critical Success/Failure Tables

#### Game System/Context
<!-- path: homebrew-mechanic.mechanic_identification_overview.game_system_context | type: text -->

Questions:

- What specific TTRPG (or type of TTRPG) is this mechanic designed for?
- What existing rules does it interact with or replace?

#### Core Intent/Purpose
<!-- path: homebrew-mechanic.mechanic_identification_overview.core_intent_purpose | type: text -->

What specific problem does this mechanic solve, or what kind of gameplay experience is it trying to create or enhance?

Examples:

- To make social encounters more tactical
- To introduce a tangible cost to magic use
- To model the psychological toll of combat

#### Player-Facing Summary
<!-- path: homebrew-mechanic.mechanic_identification_overview.player_facing_summary | type: text -->

A brief, one-paragraph explanation of the mechanic for players, highlighting its core function and impact on their gameplay.

## Core Rules & Implementation
<!-- section: homebrew-mechanic.core_rules_implementation -->

#### Trigger/Activation
<!-- path: homebrew-mechanic.core_rules_implementation.trigger_activation | type: text -->

What conditions must be met?

Questions:

- When does this mechanic come into play?

Examples:

- When a character drops to 0 HP
- At the start of a social encounter
- When casting a spell of 5th level or higher
- After completing a major quest arc

#### Step-by-Step Procedure
<!-- path: homebrew-mechanic.core_rules_implementation.step_by_step_procedure | type: text -->

Outline the exact steps for using this mechanic. Be clear, concise, and use bullet points or numbered lists.

Examples:

- 1. Roll 1d6. 2. Consult the 'Bleeding Wound' table. 3. Apply the effect

#### Required Components
<!-- path: homebrew-mechanic.core_rules_implementation.required_components | type: text -->

What does the mechanic need to function?

Examples:

- Dice (specify type and quantity)
- Tokens
- Cards
- A specific sheet/tracker
- A unique table
- An existing character stat

#### Interplay with Existing Rules
<!-- path: homebrew-mechanic.core_rules_implementation.interplay_with_existing_rules | type: text -->

Questions:

- How does this mechanic interact with or modify the game's core rules ?
- Does it override, supplement, or create exceptions?

Examples:

- Character abilities
- Combat rules
- Skill checks

#### Edge Cases & Clarifications
<!-- path: homebrew-mechanic.core_rules_implementation.edge_cases_clarifications | type: text -->

Address any foreseeable questions or ambiguities.

Questions:

- What happens in unusual circumstances?

## Balance & Impact
<!-- section: homebrew-mechanic.balance_impact -->

#### Resource Costs/Benefits
<!-- path: homebrew-mechanic.balance_impact.resource_costs_benefits | type: text -->

Questions:

- What does using this mechanic cost ?
- What does it grant ?

Examples:

- HP
- Mana
- Action economy
- Narrative control
- Risk of negative consequences
- Extra actions
- Unique abilities
- Narrative advantage
- Rewards

#### Frequency of Use/Trigger
<!-- path: homebrew-mechanic.balance_impact.frequency_of_use_trigger | type: text -->

How often is this mechanic expected to be used or triggered during typical gameplay?

Examples:

- Once per combat
- Multiple times per session
- Rarely, for critical moments

#### Impact on Player Agency
<!-- path: homebrew-mechanic.balance_impact.impact_on_player_agency | type: text -->

Questions:

- Does this mechanic empower players, restrict them, or present interesting choices?
- Does it feel fair?

#### Potential for Abuse/Exploitation
<!-- path: homebrew-mechanic.balance_impact.potential_for_abuse_exploitation | type: text -->

Questions:

- Are there ways players (or the GM) could use this mechanic in unintended ways that break the game's balance or fun?
- How can this be mitigated?

#### Desired Outcomes
<!-- path: homebrew-mechanic.balance_impact.desired_outcomes | type: text -->

What specific gameplay or narrative effects do you want to see when this mechanic is used?

Examples:

- Players feel true tension in social encounters
- Magic feels more dangerous and impactful
- Combat becomes a desperate struggle

#### Undesired Outcomes
<!-- path: homebrew-mechanic.balance_impact.undesired_outcomes | type: text -->

What negative effects do you want to avoid?

Examples:

- Players feeling constantly punished
- Combat dragging on too long
- The mechanic being ignored

## Thematic Integration & Narrative Hooks
<!-- section: homebrew-mechanic.thematic_integration_narrative_hooks -->

#### Connection to World Lore
<!-- path: homebrew-mechanic.thematic_integration_narrative_hooks.connection_to_world_lore | type: text -->

Questions:

- How does this mechanic tie into the setting's lore, history, or magic systems?
- Does it make narrative sense within your setting?

#### Evoked Atmosphere/Feeling
<!-- path: homebrew-mechanic.thematic_integration_narrative_hooks.evoked_atmosphere_feeling | type: text -->

What kind of mood or feeling does this mechanic aim to create at the table?

Examples:

- Desperation
- Heroism
- Cunning
- Despair
- Awe

#### Opportunities for Roleplaying
<!-- path: homebrew-mechanic.thematic_integration_narrative_hooks.opportunities_for_roleplaying | type: text -->

Questions:

- How does this mechanic encourage or enable players to engage in roleplaying?
- Does it create interesting character choices or dilemmas?

#### Mature Theme Integration & Exploration
<!-- path: homebrew-mechanic.thematic_integration_narrative_hooks.mature_theme_integration_exploration | type: text | flag: shadow -->

Questions:

- Does this mechanic interact with or enable the exploration of mature themes in your game?
- Does the mechanic allow for consequences of illicit actions or forbidden desires?

Examples:

- For a "Sanity Loss" mechanic: How does it reflect psychological trauma
- Moral degradation
- The descent into madness? For a "Sacrifice" mechanic: How does it explore the costs of power
- Self-mutilation
- The corruption of a character's soul? For a "Debt/Pact" mechanic: How does it model the loss of autonomy
- Forced servitude
- The inescapable consequences of choices made under duress?

#### Narrative Hooks & Story Potential
<!-- path: homebrew-mechanic.thematic_integration_narrative_hooks.narrative_hooks_story_potential | type: text -->

Questions:

- What kinds of stories or narrative arcs can this mechanic naturally generate?
- How can it create tension, reveal character, or drive plot?

## Iteration & Testing
<!-- section: homebrew-mechanic.iteration_testing -->

#### Playtest Notes
<!-- path: homebrew-mechanic.iteration_testing.playtest_notes | type: text -->

Record observations from playtesting.

Questions:

- What worked well?
- What didn't?
- What surprised you?

#### Player Feedback
<!-- path: homebrew-mechanic.iteration_testing.player_feedback | type: text -->

Summarize feedback from players.

Questions:

- What were their impressions?
- Did they understand it?
- Did they enjoy it?

#### Proposed Revisions
<!-- path: homebrew-mechanic.iteration_testing.proposed_revisions | type: text -->

Questions:

- Based on testing and feedback, what changes will you make to the mechanic?

#### Further Development Ideas
<!-- path: homebrew-mechanic.iteration_testing.further_development_ideas | type: text -->

Questions:

- Any ideas for expanding or modifying the mechanic in the future?

## Visual Aids & Examples
<!-- section: homebrew-mechanic.visual_aids_examples -->

#### Example of Play
<!-- path: homebrew-mechanic.visual_aids_examples.example_of_play | type: text -->

A brief, step-by-step example of the mechanic in action, with a short narrative description.

#### Tables or Charts
<!-- path: homebrew-mechanic.visual_aids_examples.tables_or_charts | type: text -->

Any custom tables, charts, or trackers used by the mechanic. This template should provide a robust framework for developing and refining your unique homebrew mechanics, ensuring they are well-thought-out, balanced, and ready to enhance your TTRPG sessions.

## Table: d6 Roll, Effect (Visual Aids & Examples)
<!-- block: table -->

| d6 Roll | Effect |
|---|---|
| 1-2 | Minor inconvenience. |
| 3-4 | Moderate challenge. |
| 5-6 | Significant obstacle. |

## Media
<!-- block: media -->

- Flowcharts or Diagrams [A flowchart demonstrating the steps of the mechanic, or a diagram illustrating its components.

# Combat Mechanics
<!-- id: combat-mechanics | category: Game Design (TTRPG) | kind: template | sig: CMB | sig_status: catalog | origin: source | domains: games -->

*Display name: Combat Mechanics Template*

Designs a combat system: turn order, actions, attacks, damage, defense, conditions and special rules.

## Core Combat Philosophy
<!-- section: combat-mechanics.core_combat_philosophy -->

#### Combat Pacing
<!-- path: combat-mechanics.core_combat_philosophy.combat_pacing | type: text -->

Examples:

- Fast and brutal
- Slow and tactical
- Cinematic and narrative-focused

#### Lethality
<!-- path: combat-mechanics.core_combat_philosophy.lethality | type: text -->

Examples:

- High (characters easily die)
- Moderate (injuries are common, death is a possibility)
- Low (characters are resilient, death is rare)

#### Complexity
<!-- path: combat-mechanics.core_combat_philosophy.complexity | type: text -->

Examples:

- Simple (few rules, easy to learn)
- Moderate (some depth, manageable ruleset)
- Complex (many rules, deep tactical options)

#### Player Agency vs. GM Control
<!-- path: combat-mechanics.core_combat_philosophy.player_agency_vs_gm_control | type: text -->

Questions:

- How much control do players have over their actions and outcomes versus the GM's narrative authority?

#### Integration with Non-Combat Mechanics
<!-- path: combat-mechanics.core_combat_philosophy.integration_with_non_combat_mechanics | type: text -->

Questions:

- How do skills, social interactions, or exploration elements influence or bypass combat?

#### Key Themes Expressed in Combat
<!-- path: combat-mechanics.core_combat_philosophy.key_themes_expressed_in_combat | type: text -->

Examples:

- Desperation
- Heroism
- Teamwork
- Moral ambiguity
- Strategic brilliance

## Fundamental Combat Loop
<!-- section: combat-mechanics.fundamental_combat_loop -->

### Initiative System
<!-- subsection: combat-mechanics.fundamental_combat_loop.initiative_system -->

#### Method
<!-- path: combat-mechanics.fundamental_combat_loop.initiative_system.method | type: text -->

Examples:

- Dice roll
- Dexterity score
- Static order
- Narrative declaration

#### Tie-breaking
<!-- path: combat-mechanics.fundamental_combat_loop.initiative_system.tie_breaking | type: text -->

#### Surprise Round Rules
<!-- path: combat-mechanics.fundamental_combat_loop.initiative_system.surprise_round_rules | type: text -->

### Turn Structure
<!-- subsection: combat-mechanics.fundamental_combat_loop.turn_structure -->

#### Actions Available
<!-- path: combat-mechanics.fundamental_combat_loop.turn_structure.actions_available | type: text -->

Examples:

- Move
- Standard Action
- Bonus Action
- Reaction
- Free Action

#### Action Economy
<!-- path: combat-mechanics.fundamental_combat_loop.turn_structure.action_economy | type: text -->

Questions:

- How many actions can a character take per turn?

#### Movement Rules
<!-- path: combat-mechanics.fundamental_combat_loop.turn_structure.movement_rules | type: text -->

Examples:

- Grid-based
- Narrative
- Zones

### Resolution Mechanic (Core Roll)
<!-- subsection: combat-mechanics.fundamental_combat_loop.resolution_mechanic_core_roll -->

#### Dice Used
<!-- path: combat-mechanics.fundamental_combat_loop.resolution_mechanic_core_roll.dice_used | type: text -->

Examples:

- D20
- D100
- Specific dice pools

#### Target Number/Difficulty Class (DC)
<!-- path: combat-mechanics.fundamental_combat_loop.resolution_mechanic_core_roll.target_number_difficulty_class_dc | type: text -->

#### Modifiers
<!-- path: combat-mechanics.fundamental_combat_loop.resolution_mechanic_core_roll.modifiers | type: text -->

Examples:

- Attributes
- Skills
- Equipment
- Situational

#### Critical Success/Failure Rules
<!-- path: combat-mechanics.fundamental_combat_loop.resolution_mechanic_core_roll.critical_success_failure_rules | type: text -->

### Damage & Consequences
<!-- subsection: combat-mechanics.fundamental_combat_loop.damage_consequences -->

#### Damage Types
<!-- path: combat-mechanics.fundamental_combat_loop.damage_consequences.damage_types | type: text -->

Examples:

- Bludgeoning
- Piercing
- Slashing
- Elemental
- Psychic

#### Damage Calculation
<!-- path: combat-mechanics.fundamental_combat_loop.damage_consequences.damage_calculation | type: text -->

Questions:

- How is damage determined and applied?

#### Health/HP System
<!-- path: combat-mechanics.fundamental_combat_loop.damage_consequences.health_hp_system | type: text -->

Examples:

- Hit Points
- Health Levels
- Wound Tracks

#### Status Conditions
<!-- path: combat-mechanics.fundamental_combat_loop.damage_consequences.status_conditions | type: text -->

Examples:

- Poisoned
- Stunned
- Bleeding
- Exhausted

#### Death & Dying Rules
<!-- path: combat-mechanics.fundamental_combat_loop.damage_consequences.death_dying_rules | type: text -->

### End of Combat
<!-- subsection: combat-mechanics.fundamental_combat_loop.end_of_combat -->

#### Conditions for Ending
<!-- path: combat-mechanics.fundamental_combat_loop.end_of_combat.conditions_for_ending | type: text -->

Examples:

- All enemies defeated
- Specific objective achieved
- Retreat

#### Post-Combat Effects
<!-- path: combat-mechanics.fundamental_combat_loop.end_of_combat.post_combat_effects | type: text -->

Examples:

- Recovery
- Lingering injuries
- Exhaustion

## Combat Actions & Options
<!-- section: combat-mechanics.combat_actions_options -->

### Basic Actions
<!-- subsection: combat-mechanics.combat_actions_options.basic_actions -->

#### Attack
<!-- path: combat-mechanics.combat_actions_options.basic_actions.attack | type: text -->

Melee, Ranged, Unarmed.

#### Defend/Dodge
<!-- path: combat-mechanics.combat_actions_options.basic_actions.defend_dodge | type: text -->

#### Move
<!-- path: combat-mechanics.combat_actions_options.basic_actions.move | type: text -->

#### Aid/Assist
<!-- path: combat-mechanics.combat_actions_options.basic_actions.aid_assist | type: text -->

#### Interact with Environment
<!-- path: combat-mechanics.combat_actions_options.basic_actions.interact_with_environment | type: text -->

### Advanced Actions
<!-- subsection: combat-mechanics.combat_actions_options.advanced_actions -->

#### Grapple/Shove
<!-- path: combat-mechanics.combat_actions_options.advanced_actions.grapple_shove | type: text -->

#### Disarm
<!-- path: combat-mechanics.combat_actions_options.advanced_actions.disarm | type: text -->

#### Feint/Demoralize
<!-- path: combat-mechanics.combat_actions_options.advanced_actions.feint_demoralize | type: text -->

#### Specific Skill Uses in Combat
<!-- path: combat-mechanics.combat_actions_options.advanced_actions.specific_skill_uses_in_combat | type: text -->

Examples:

- Athletics for jumping
- Stealth for hiding

### Special Abilities & Powers
<!-- subsection: combat-mechanics.combat_actions_options.special_abilities_powers -->

#### Character Class Abilities
<!-- path: combat-mechanics.combat_actions_options.special_abilities_powers.character_class_abilities | type: text -->

#### Spellcasting Rules
<!-- path: combat-mechanics.combat_actions_options.special_abilities_powers.spellcasting_rules | type: text -->

Examples:

- Spell slots
- Mana points
- Ritual casting
- Components

#### Racial/Species Abilities
<!-- path: combat-mechanics.combat_actions_options.special_abilities_powers.racial_species_abilities | type: text -->

#### Feats/Talents
<!-- path: combat-mechanics.combat_actions_options.special_abilities_powers.feats_talents | type: text -->

### Environmental Interactions
<!-- subsection: combat-mechanics.combat_actions_options.environmental_interactions -->

#### Cover/Concealment
<!-- path: combat-mechanics.combat_actions_options.environmental_interactions.cover_concealment | type: text -->

#### Obstacles/Hazards
<!-- path: combat-mechanics.combat_actions_options.environmental_interactions.obstacles_hazards | type: text -->

#### Destructible Terrain
<!-- path: combat-mechanics.combat_actions_options.environmental_interactions.destructible_terrain | type: text -->

## Character & Enemy Statistics
<!-- section: combat-mechanics.character_enemy_statistics -->

### Player Character (PC) Stats Relevant to Combat
<!-- subsection: combat-mechanics.character_enemy_statistics.player_character_pc_stats_relevant_to_combat -->

#### Attributes
<!-- path: combat-mechanics.character_enemy_statistics.player_character_pc_stats_relevant_to_combat.attributes | type: text -->

Examples:

- Strength
- Dexterity
- Constitution
- Intelligence
- Wisdom
- Charisma

#### Combat Skills
<!-- path: combat-mechanics.character_enemy_statistics.player_character_pc_stats_relevant_to_combat.combat_skills | type: text -->

Examples:

- Melee Combat
- Ranged Combat
- Medicine

#### Defenses
<!-- path: combat-mechanics.character_enemy_statistics.player_character_pc_stats_relevant_to_combat.defenses | type: text -->

Examples:

- Armor Class
- Evasion
- Resistances
- Immunities

#### Offenses
<!-- path: combat-mechanics.character_enemy_statistics.player_character_pc_stats_relevant_to_combat.offenses | type: text -->

Examples:

- Attack Bonus
- Damage Bonus
- Weapon Proficiencies

#### Resources
<!-- path: combat-mechanics.character_enemy_statistics.player_character_pc_stats_relevant_to_combat.resources | type: text -->

Examples:

- Stamina
- Spell Points
- Ammunition

### Non-Player Character (NPC) & Monster Stats
<!-- subsection: combat-mechanics.character_enemy_statistics.non_player_character_npc_monster_stats -->

#### Simplified Stat Blocks vs. Full PC Stats
<!-- path: combat-mechanics.character_enemy_statistics.non_player_character_npc_monster_stats.simplified_stat_blocks_vs_full_pc_stats | type: text -->

#### Threat Levels/Challenge Ratings
<!-- path: combat-mechanics.character_enemy_statistics.non_player_character_npc_monster_stats.threat_levels_challenge_ratings | type: text -->

#### Unique Monster Abilities
<!-- path: combat-mechanics.character_enemy_statistics.non_player_character_npc_monster_stats.unique_monster_abilities | type: text -->

#### Minion Rules
<!-- path: combat-mechanics.character_enemy_statistics.non_player_character_npc_monster_stats.minion_rules | type: text -->

## Combat Encounter Design
<!-- section: combat-mechanics.combat_encounter_design -->

#### Flowchart for Combat Resolution
<!-- path: combat-mechanics.combat_encounter_design.flowchart_for_combat_resolution | type: text -->

A flowchart illustrating the combat turn sequence from initiative to resolution.

### Encounter Budget/Balance
<!-- subsection: combat-mechanics.combat_encounter_design.encounter_budget_balance -->

#### Guidelines for Creating Challenging Encounters
<!-- path: combat-mechanics.combat_encounter_design.encounter_budget_balance.guidelines_for_creating_challenging_encounters | type: text -->

#### Adjusting Difficulty Mid-Combat
<!-- path: combat-mechanics.combat_encounter_design.encounter_budget_balance.adjusting_difficulty_mid_combat | type: text -->

### Objective-Based Encounters
<!-- subsection: combat-mechanics.combat_encounter_design.objective_based_encounters -->

#### Beyond "Kill All Enemies"
<!-- path: combat-mechanics.combat_encounter_design.objective_based_encounters.beyond_kill_all_enemies | type: text -->

Examples:

- Protect an NPC
- Retrieve an item
- Escape a trap
- Disable a device

### Environmental Factors
<!-- subsection: combat-mechanics.combat_encounter_design.environmental_factors -->

#### Impact of Terrain, Weather, Time of Day
<!-- path: combat-mechanics.combat_encounter_design.environmental_factors.impact_of_terrain_weather_time_of_day | type: text -->

### Enemy Tactics & AI
<!-- subsection: combat-mechanics.combat_encounter_design.enemy_tactics_ai -->

#### Guiding Questions
<!-- path: combat-mechanics.combat_encounter_design.enemy_tactics_ai.guiding_questions | type: text -->

Questions:

- How different enemy types behave in combat

## Advanced & Optional Rules
<!-- section: combat-mechanics.advanced_optional_rules -->

#### Morale & Retreat Rules
<!-- path: combat-mechanics.advanced_optional_rules.morale_retreat_rules | type: text -->

#### Called Shots/Targeting Specific Body Parts
<!-- path: combat-mechanics.advanced_optional_rules.called_shots_targeting_specific_body | type: text -->

#### Mass Combat Rules
<!-- path: combat-mechanics.advanced_optional_rules.mass_combat_rules | type: text -->

#### Vehicular/Mount Combat
<!-- path: combat-mechanics.advanced_optional_rules.vehicular_mount_combat | type: text -->

#### Fatigue & Exhaustion from Prolonged Combat
<!-- path: combat-mechanics.advanced_optional_rules.fatigue_exhaustion_from_prolonged_combat | type: text -->

#### Injuries & Lingering Wounds
<!-- path: combat-mechanics.advanced_optional_rules.injuries_lingering_wounds | type: text -->

#### Resource Management during Combat
<!-- path: combat-mechanics.advanced_optional_rules.resource_management_during_combat | type: text -->

Examples:

- Ammunition
- Consumables

## Thematic Integration & Mature Themes
<!-- section: combat-mechanics.thematic_integration_mature_themes | flag: shadow -->

#### Combat as a Reflection of World State
<!-- path: combat-mechanics.thematic_integration_mature_themes.combat_as_a_reflection_of_world_state | type: text -->

Questions:

- How does combat reflect the violence, desperation, or moral decay of the setting?

### Consequences of Violence
<!-- subsection: combat-mechanics.thematic_integration_mature_themes.consequences_of_violence -->

#### Beyond HP Loss
<!-- path: combat-mechanics.thematic_integration_mature_themes.consequences_of_violence.beyond_hp_loss | type: text -->

Examples:

- Psychological trauma
- Disfigurement
- Lasting scars
- Forced moral compromises

#### Impact on NPCs and Communities
<!-- path: combat-mechanics.thematic_integration_mature_themes.consequences_of_violence.impact_on_npcs_and_communities | type: text -->

Examples:

- Civilian casualties
- Retaliatory acts
- Societal breakdown

### Depiction of Brutality & Gore
<!-- subsection: combat-mechanics.thematic_integration_mature_themes.depiction_of_brutality_gore -->

#### Level of Detail
<!-- path: combat-mechanics.thematic_integration_mature_themes.depiction_of_brutality_gore.level_of_detail | type: text -->

Examples:

- Abstract
- Descriptive
- Graphic

#### Trigger Warnings (if applicable)
<!-- path: combat-mechanics.thematic_integration_mature_themes.depiction_of_brutality_gore.trigger_warnings_if_applicable | type: text -->

### Moral Dilemmas in Combat
<!-- subsection: combat-mechanics.thematic_integration_mature_themes.moral_dilemmas_in_combat -->

#### Forced to Fight Innocents/Neutral Parties
<!-- path: combat-mechanics.thematic_integration_mature_themes.moral_dilemmas_in_combat.forced_to_fight_innocents_neutral_parties | type: text -->

#### Using Questionable Tactics/Powers
<!-- path: combat-mechanics.thematic_integration_mature_themes.moral_dilemmas_in_combat.using_questionable_tactics_powers | type: text -->

#### Guiding Questions
<!-- path: combat-mechanics.thematic_integration_mature_themes.moral_dilemmas_in_combat.guiding_questions | type: text -->

Questions:

- When Mercy or Surrender are not Options

### The Allure & Cost of Power
<!-- subsection: combat-mechanics.thematic_integration_mature_themes.the_allure_cost_of_power -->

#### Combat abilities that come with a price (physical, mental, spiritual)
<!-- path: combat-mechanics.thematic_integration_mature_themes.the_allure_cost_of_power.combat_abilities_that_come_with_a_price_physical_mental_spiritual | type: text -->

#### Guiding Questions
<!-- path: combat-mechanics.thematic_integration_mature_themes.the_allure_cost_of_power.guiding_questions | type: text -->

Questions:

- Temptation to use forbidden or morally corrupting powers to gain an advantage

### Power Dynamics in Combat
<!-- subsection: combat-mechanics.thematic_integration_mature_themes.power_dynamics_in_combat -->

#### Guiding Questions
<!-- path: combat-mechanics.thematic_integration_mature_themes.power_dynamics_in_combat.guiding_questions | type: text -->

Questions:

- How different factions/social classes fight
- Exploitation during combat

Examples:

- Taking prisoners for leverage
- Using non-combatants as shields

## Playtesting & Balancing
<!-- section: combat-mechanics.playtesting_balancing -->

#### Goals for Playtesting Combat
<!-- path: combat-mechanics.playtesting_balancing.goals_for_playtesting_combat | type: text -->

#### Key Metrics to Track
<!-- path: combat-mechanics.playtesting_balancing.key_metrics_to_track | type: text -->

Examples:

- Average combat length
- Lethality rates
- Perceived fairness
- Dominant strategies

#### Feedback Questions for Playtesters
<!-- path: combat-mechanics.playtesting_balancing.feedback_questions_for_playtesters | type: text -->

#### Iteration Process for Balancing
<!-- path: combat-mechanics.playtesting_balancing.iteration_process_for_balancing | type: text -->

#### Common Pitfalls to Avoid
<!-- path: combat-mechanics.playtesting_balancing.common_pitfalls_to_avoid | type: text -->

# Affliction
<!-- id: affliction | category: Game Design (TTRPG) | kind: template | sig: AFL | sig_status: catalog | origin: source | domains: games -->

*Display name: Affliction Template*

Describes a disease, curse or lasting condition: cause, transmission, stages, effects and cure.

## Identification & Overview
<!-- section: affliction.identification_overview -->

#### Affliction Name
<!-- path: affliction.identification_overview.affliction_name | type: text -->

The formal, given name for the condition.

#### Common Names/Epithets
<!-- path: affliction.identification_overview.common_names_epithets | type: text -->

Slang, regional names, or fearful titles.

#### Origin & Nature
<!-- path: affliction.identification_overview.origin_nature | type: text -->

The ultimate source of the affliction.

Examples:

- A specific entity
- A magical event
- A natural phenomenon

#### Classification
<!-- path: affliction.identification_overview.classification | type: text -->

Examples:

- Psychic Phenomenon
- Magical Curse
- Biological Plague
- Cosmic Contagion

#### Vector & Transmission
<!-- path: affliction.identification_overview.vector_transmission | type: text -->

Questions:

- How is it spread or triggered?

Examples:

- Proximity
- Physical contact
- A specific sound
- A celestial event

## Symptoms & Manifestation
<!-- section: affliction.symptoms_manifestation -->

#### Core Symptoms
<!-- path: affliction.symptoms_manifestation.core_symptoms | type: text -->

The universal effects experienced by nearly all afflicted individuals.

#### Psychological Manifestations
<!-- path: affliction.symptoms_manifestation.psychological_manifestations | type: text -->

Detailed effects on the mind, emotions, and personality.

Examples:

- Paranoia
- Obsession
- Apathy
- Uncontrollable rage

#### Physical Manifestations
<!-- path: affliction.symptoms_manifestation.physical_manifestations | type: text -->

Any effects on the body.

Examples:

- Tremors
- Spectral growths
- Changes in eye color
- Physical exhaustion
- Phantom pains

#### Vulnerability Factors
<!-- path: affliction.symptoms_manifestation.vulnerability_factors | type: text -->

Questions:

- What makes an individual more or less susceptible?

Examples:

- Emotional state
- Strength of will
- Genetic predisposition
- Magical sensitivity

## Progression & Stages
<!-- section: affliction.progression_stages -->

#### Stage 1
<!-- path: affliction.progression_stages.stage_1 | type: text -->

Incubation / Subtle Influence: (The initial onset.

Questions:

- What are the earliest, often dismissed, signs?

#### Stage 2
<!-- path: affliction.progression_stages.stage_2 | type: text -->

Acute Manifestation: (The full, undeniable effects of the affliction. The point at which it is clearly identified.

#### Stage 3
<!-- path: affliction.progression_stages.stage_3 | type: text -->

Terminal State / Resolution: (The end result if left unchecked.

Examples:

- Madness
- Physical transformation
- Spiritual decay
- Death
- A burnt-out recovery.)

## Lore & Societal Impact
<!-- section: affliction.lore_societal_impact -->

#### Known Cures & Treatments
<!-- path: affliction.lore_societal_impact.known_cures_treatments | type: text -->

Questions:

- Are there any?
- Can it be resisted, cured, or merely managed?
- If so, how?

#### Societal Perception
<!-- path: affliction.lore_societal_impact.societal_perception | type: text -->

Questions:

- How do the people of the world view this affliction?
- As a divine punishment, a new plague, a sign of the end times?

#### Notable Cases & Events
<!-- path: affliction.lore_societal_impact.notable_cases_events | type: list -->

Record of specific, plot-relevant instances of the affliction appearing.

# Biological Ability
<!-- id: biological-ability | category: Game Design (TTRPG) | kind: template | sig: BIA | sig_status: catalog | origin: source | domains: games -->

*Display name: The Crucible of Life: A Biological Ability Template*

Defines an innate biological ability of a creature or species, with its description and game mechanics.

## Identification & Overview
<!-- section: biological-ability.identification_overview -->

#### Ability Name
<!-- path: biological-ability.identification_overview.ability_name | type: text -->

The common name for the ability.

Examples:

- Spore Cloud
- Chameleonic Hide
- Piercing Roar

#### Scientific/Lore Name
<!-- path: biological-ability.identification_overview.scientific_lore_name | type: text -->

A more formal or esoteric name.

Examples:

- Fungal Dehiscence
- Integumentary Chromatic Shift
- Sonic Pressure Wave

#### Source Organism(s)
<!-- path: biological-ability.identification_overview.source_organisms | type: text -->

Questions:

- Which creature(s) or plant(s) possess this ability?

#### Ability Type
<!-- path: biological-ability.identification_overview.ability_type | type: text -->

Examples:

- Passive
- Activated
- Reactive
- Physical
- Sensory
- Metabolic
- Esoteric/Magical

#### Core Concept
<!-- path: biological-ability.identification_overview.core_concept | type: text -->

A one-sentence summary of what the ability does.

## Biological & Lore Description
<!-- section: biological-ability.biological_lore_description -->

#### Physiological Basis
<!-- path: biological-ability.biological_lore_description.physiological_basis | type: text -->

Questions:

- How does this ability work in-world?
- What is its biological mechanism?

Examples:

- Specialized sacs in the fungal cap build up and release pressurized spores
- Pigment cells in the hide react to neural impulses, rapidly altering color and pattern

#### Evolutionary Purpose
<!-- path: biological-ability.biological_lore_description.evolutionary_purpose | type: text -->

Questions:

- Why did this ability evolve?
- What advantage does it provide?

Examples:

- Defense against herbivores
- Camouflage for ambush predation
- A tool for incapacitating prey

#### Sensory Manifestation
<!-- path: biological-ability.biological_lore_description.sensory_manifestation | type: text -->

Questions:

- What does the ability look, sound, smell, or feel like when used?

Examples:

- A puff of iridescent dust that smells of damp earth
- A silent, shimmering ripple across the creature's skin

## TTRPG Mechanics & Gameplay Effects
<!-- section: biological-ability.ttrpg_mechanics_gameplay_effects -->

#### Gameplay Effect
<!-- path: biological-ability.ttrpg_mechanics_gameplay_effects.gameplay_effect | type: text -->

A clear, player-facing description of what the ability does in game terms.

#### Associated Rolls & Modifiers
<!-- path: biological-ability.ttrpg_mechanics_gameplay_effects.associated_rolls_modifiers | type: text -->

#### Trigger
<!-- path: biological-ability.ttrpg_mechanics_gameplay_effects.trigger | type: text -->

Questions:

- When/how is the ability used?

Examples:

- As an Action
- As a Reaction when taking damage
- At the start of the creature's turn (Passive)

#### Roll(s) Required
<!-- path: biological-ability.ttrpg_mechanics_gameplay_effects.rolls_required | type: text -->

Questions:

- Does the creature or the target need to make a roll?

Examples:

- No roll required
- The creature makes a Constitution check
- The target must succeed on a DC 14 Dexterity saving throw

#### Changes to Rolls
<!-- path: biological-ability.ttrpg_mechanics_gameplay_effects.changes_to_rolls | type: text -->

Questions:

- Does it grant advantage/disadvantage or a numerical bonus/penalty?

Examples:

- Attack rolls against the creature have disadvantage
- Grants a +5 bonus to Stealth checks

#### Resource Cost
<!-- path: biological-ability.ttrpg_mechanics_gameplay_effects.resource_cost | type: text -->

Questions:

- Does using the ability have a cost?

Examples:

- None
- 1 use per short rest
- Costs one level of exhaustion
- The creature cannot use it again until the next full moon

#### Range & Area of Effect
<!-- path: biological-ability.ttrpg_mechanics_gameplay_effects.range_area_of_effect | type: text -->

Examples:

- Self
- Touch
- 30-foot cone
- 15-foot radius centered on the creature

#### Duration
<!-- path: biological-ability.ttrpg_mechanics_gameplay_effects.duration | type: text -->

Examples:

- Instantaneous
- 1 minute
- Until the start of the creature's next turn

#### Limitations & Counterplay
<!-- path: biological-ability.ttrpg_mechanics_gameplay_effects.limitations_counterplay | type: text -->

Questions:

- How can the ability be overcome?

Examples:

- Does not affect constructs or undead
- Can be countered by high winds
- Creatures with truesight are immune

## Example Entry
<!-- block: example_entry -->

- I. Identification & Overview
- Ability Name: Sunburst Bloom
- Scientific/Lore Name: Arcane-Phosphor Saturation Release
- Source Organism(s): ancient glowing tree (Flora)
- Ability Type: Reactive, Esoteric/Magical
- Core Concept: When threatened, the ancient tree releases its stored arcane Dust in a blinding, disorienting flash of light.
- II. Biological & Lore Description
- Physiological Basis: Over centuries, the ancient glowing tree absorbs massive quantities of arcane Dust into its sapwood. A sudden, significant physical trauma triggers a systemic shock, causing specialized cells in its petals and leaves to instantly metabolize and release this stored energy as pure, concentrated light.
- Evolutionary Purpose: A defensive mechanism to stun and disorient large, aggressive herbivores or territorial megafauna that might try to feed on it or topple it.
- Sensory Manifestation: An utterly silent, brilliant flash of multicolored bioluminescent light erupts from the entire tree, followed by a shower of slowly fading, glowing petals. The air smells sharply of ozone.
- III. TTRPG Mechanics & Gameplay Effects
- Gameplay Effect: the ancient glowing tree emits a blinding flash of light. All creatures within 60 feet that can see the tree must make a Constitution saving throw or be blinded.
- Associated Rolls & Modifiers:
- Trigger: As a Reaction when the ancient glowing tree takes 20 or more damage in a single turn.
- Roll(s) Required: Each creature in the area must succeed on a DC 15 Constitution saving throw.
- Changes to Rolls: On a failed save, a creature is Blinded for 1 minute. The creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success.
- Resource Cost: 1 use per 24 hours.
- Range & Area of Effect: 60-foot radius centered on the tree.
- Duration: 1 minute (for the Blinded condition).
- Limitations & Counterplay: Creatures that are already blind or cannot see the tree are immune to the effect.

# Campaign Planning
<!-- id: campaign-planning | category: Game Design (TTRPG) | kind: template | sig: CPN | sig_status: proposed | origin: source | domains: games -->

*Display name: The Oracle's Eye: A Game Master's Blueprint*

Plans a tabletop campaign at three levels: the whole campaign, individual adventures and single sessions.

## The Campaign Planner
<!-- section: campaign-planning.the_campaign_planner -->

A high-level document to chart the entire saga.

#### Central Conflict/Pitch
<!-- path: campaign-planning.the_campaign_planner.central_conflict_pitch | type: text -->

A one-sentence summary of the campaign's core tension and what is at stake.

#### Core Themes
<!-- path: campaign-planning.the_campaign_planner.core_themes | type: text -->

What central ideas will the campaign explore?

Examples:

- The corrupting nature of power
- Redemption against all odds
- The cost of survival
- Confronting existential horror

#### The Six Truths
<!-- path: campaign-planning.the_campaign_planner.the_six_truths | type: list -->

List six unique, foundational facts that define this specific campaign and separate it from a generic setting. These are truths the players will discover and interact with.

#### Major Fronts (The Looming Shadows)
<!-- path: campaign-planning.the_campaign_planner.major_fronts_the_looming_shadows | type: text -->

Identify 2-3 major antagonists or impending disasters that will actively advance their goals if the players do not intervene. For each front, note their ultimate goal, their methods, and their next immediate step.

#### Player Character Integration
<!-- path: campaign-planning.the_campaign_planner.player_character_integration | type: text -->

Questions:

- How do the player characters' backstories, personal goals, and dark secrets tie into the central conflict and the major fronts?

#### Potential Endings
<!-- path: campaign-planning.the_campaign_planner.potential_endings | type: text -->

Brainstorm a few possible resolutions.

Questions:

- What does a triumphant victory look like?
- What does a catastrophic failure entail?
- What might a bittersweet, morally grey conclusion be?

## The Adventure Plan
<!-- section: campaign-planning.the_adventure_designer -->

A template for individual story arcs within the campaign.

#### The Hook
<!-- path: campaign-planning.the_adventure_designer.the_hook | type: text -->

Questions:

- How are the players drawn into this specific adventure?
- Is it a plea for help, a rumor of treasure, a personal vendetta, or a threat they cannot ignore?

#### Key Questions
<!-- path: campaign-planning.the_adventure_designer.key_questions | type: list -->

Questions:

- What central mysteries or questions does this adventure pose that the players will seek to answer?

#### Outline Potential Scenes
<!-- path: campaign-planning.the_adventure_designer.outline_potential_scenes | type: list -->

Instead of a rigid plot, list 5-7 potential scenes, encounters, or important locations that players might experience, allowing for flexibility.

#### Secrets & Clues
<!-- path: campaign-planning.the_adventure_designer.secrets_clues | type: list -->

Prepare a list of 10 abstract secrets or clues related to the adventure. These can be inserted dynamically wherever players investigate, rather than being tied to a single NPC or location.

#### Key NPCs & Monsters
<!-- path: campaign-planning.the_adventure_designer.key_npcs_monsters | type: list -->

List the important characters and creatures for this arc, with a brief note on their motivations, appearance, and role.

#### Rewards & Consequences
<!-- path: campaign-planning.the_adventure_designer.rewards_consequences | type: text -->

Questions:

- What tangible loot, intangible rewards (reputation, knowledge, a powerful ally's favor), and potential consequences (a new enemy, a moral burden) might result from this adventure?

## The Session Prep Worksheet
<!-- section: campaign-planning.the_session_prep_worksheet -->

A one-page checklist for preparing a single game session.

#### Review Last Session's Events
<!-- path: campaign-planning.the_session_prep_worksheet.review_last_sessions_events | type: text -->

Briefly summarize the final scene of the last session to set the stage.

#### Review the Characters
<!-- path: campaign-planning.the_session_prep_worksheet.review_the_characters | type: text -->

Note their current goals, conditions, and any unresolved personal arcs.

#### The Strong Start
<!-- path: campaign-planning.the_session_prep_worksheet.the_strong_start | type: text -->

Plan an exciting opening scene that immediately engages all players and presents a clear situation or choice.

#### Potential Scenes
<!-- path: campaign-planning.the_session_prep_worksheet.potential_scenes | type: text -->

From your Adventure Plan, select 3-5 scenes that are most likely to occur in this session.

#### Secrets & Clues to Reveal
<!-- path: campaign-planning.the_session_prep_worksheet.secrets_clues_to_reveal | type: list -->

Choose 1-3 secrets from your adventure's list to reveal during this session.

#### Fantastic Locations
<!-- path: campaign-planning.the_session_prep_worksheet.fantastic_locations | type: text -->

Detail one or two key locations for the session with three evocative, sensory details each.

Examples:

- Sight
- Sound
- Smell

#### NPCs, Monsters, & Treasure
<!-- path: campaign-planning.the_session_prep_worksheet.npcs_monsters_treasure | type: text -->

Prepare necessary stat blocks and potential rewards relevant to the session's potential scenes.

## The NPC Dossier
<!-- section: campaign-planning.the_npc_dossier -->

A streamlined method for creating and managing the cast of the setting.

#### Relationship Map
<!-- path: campaign-planning.the_npc_dossier.relationship_map | type: text -->

A prompt to create a visual flowchart or mind map to track the web of connections—alliances, rivalries, debts, family ties—between player characters, key NPCs, and major factions.

### The 3-Line NPC
<!-- subsection: campaign-planning.the_npc_dossier.the_3_line_npc_for_quick_creation -->

#### Appearance
<!-- path: campaign-planning.the_npc_dossier.the_3_line_npc_for_quick_creation.appearance | type: text -->

One memorable visual detail.

Examples:

- Sickly noblewoman walking a tiger cub on a leash

#### Portrayal
<!-- path: campaign-planning.the_npc_dossier.the_3_line_npc_for_quick_creation.portrayal | type: text -->

One roleplaying cue.

Examples:

- Stern head of household, vain

#### Hook
<!-- path: campaign-planning.the_npc_dossier.the_3_line_npc_for_quick_creation.hook | type: text -->

One goal or secret that connects them to the story.

Examples:

- Husband murdered a servant and needs to dispose of the body

## Mature Theme Integration & Player Safety
<!-- section: campaign-planning.mature_theme_integration_player_safety | flag: shadow -->

#### Establishing Boundaries (Session Zero)
<!-- path: campaign-planning.mature_theme_integration_player_safety.establishing_boundaries_session_zero | type: text -->

Before the story begins, discuss themes that will be included or excluded. Use safety tools (like Lines & Veils) to ensure all players are comfortable with the narrative's potential intensity.

#### Portraying Sensitive Content
<!-- path: campaign-planning.mature_theme_integration_player_safety.portraying_sensitive_content | type: text -->

When depicting violence, trauma, or oppression, focus on the emotional impact and consequences rather than gratuitous detail. Ensure these themes serve the story and respect the established boundaries.

#### The Aftermath
<!-- path: campaign-planning.mature_theme_integration_player_safety.the_aftermath | type: text -->

After a particularly intense session, check in with your players. Acknowledge the fiction and ensure everyone is okay, allowing a space to decompress.

# Encounter
<!-- id: encounter | category: Game Design (TTRPG) | kind: template | sig: ENC | sig_status: catalog | origin: source | domains: games -->

*Display name: A TTRPG Encounter Codex*

Designs a single game encounter: setup, participants, environment, objectives, outcomes and rewards.

## Encounter Identification & Overview
<!-- section: encounter.encounter_identification_overview -->

#### Encounter Name
<!-- path: encounter.encounter_identification_overview.encounter_name | type: text -->

A memorable title.

Examples:

- A haunted bell tower
- An ambush at a bridge
- A wager with a rich stranger

#### Encounter Type
<!-- path: encounter.encounter_identification_overview.encounter_type | type: text -->

Examples:

- Combat
- Social
- Puzzle
- Environmental Hazard
- Hybrid

#### Location
<!-- path: encounter.encounter_identification_overview.location | type: link -->

Link to the relevant Settlement template or Point of Interest (Landmark) template.

Links to: `settlement`, `point-of-interest`

#### Suggested Level / Challenge Rating
<!-- path: encounter.encounter_identification_overview.suggested_level_challenge_rating | type: text -->

Approximate difficulty for a party of a certain level.

#### Executive Summary
<!-- path: encounter.encounter_identification_overview.executive_summary | type: text -->

A one or two-sentence pitch of the encounter for the GM's quick reference.

Examples:

- The party is ambushed by debt collectors in a crowded market, forcing them to fight without harming civilians

## The Setup
<!-- section: encounter.the_setup -->

#### Player-Facing Description
<!-- path: encounter.the_setup.player_facing_description | type: text -->

The "read-aloud" text. Describe what the characters see, hear, smell, and feel as the encounter begins.

#### Initial Hook / Trigger
<!-- path: encounter.the_setup.initial_hook_trigger | type: text -->

Questions:

- What specific action or event initiates the encounter?

Examples:

- Opening the sarcophagus
- Speaking the passphrase to the bartender
- Stepping on the pressure plate

#### Atmosphere & Sensory Details
<!-- path: encounter.the_setup.atmosphere_sensory_details | type: text -->

GM notes on the mood.

Examples:

- Tense and paranoid
- Chaotic and loud
- Eerily silent

## The Actors
<!-- section: encounter.the_actors -->

#### Factions Involved
<!-- path: encounter.the_actors.factions_involved | type: link -->

Link to any relevant Faction / Group template entries.

Questions:

- What are their goals in this scene?

Links to: `faction`

#### Creatures/NPCs Present
<!-- path: encounter.the_actors.creatures_npcs_present | type: list -->

List all participants. Link to Fauna template, People / Sentient Species template, or Character Profile template for full details.

Links to: `fauna`, `race`, `character-profile`

#### Motivations & Goals
<!-- path: encounter.the_actors.motivations_goals | type: text -->

Questions:

- What does each group or key individual want to achieve in this encounter?

Examples:

- Capture the Magus
- Protect the artifact
- Fleece the party of their coin
- Survive

#### Tactics / Behavior
<!-- path: encounter.the_actors.tactics_behavior | type: text -->

Questions:

- How do they act?

Examples:

- Focus fire on the healer
- Attempt to disarm and intimidate
- Will flee if reduced to half health
- Use the environment for cover

## The Arena
<!-- section: encounter.the_arena -->

#### Key Environmental Features
<!-- path: encounter.the_arena.key_environmental_features | type: list -->

Examples:

- Crumbling pillars
- A deep chasm
- Rickety rope bridge
- Large, overturnable market stalls
- Pools of volatile liquid

#### Interactive Elements
<!-- path: encounter.the_arena.interactive_elements | type: text -->

Questions:

- What can the players or NPCs use to their advantage?

Examples:

- Cut the chandelier rope
- Bar the door with a heavy statue
- Ignite the flammable gas vents

#### Environmental Hazards
<!-- path: encounter.the_arena.environmental_hazards | type: text -->

Examples:

- Slippery ice
- Blinding smoke
- Magical anti-gravity zones
- Poisonous spores released when certain plants are disturbed

## Objectives & Stakes
<!-- section: encounter.objectives_stakes -->

#### Primary Objective(s)
<!-- path: encounter.objectives_stakes.primary_objectives | type: text -->

The main goal, ideally more complex than "Defeat all enemies.".

Examples:

- Survive for 5 rounds
- Protect the quest-giver
- Solve the riddle before the chamber floods
- Steal the ledger without raising the alarm

#### Secondary Objective(s)
<!-- path: encounter.objectives_stakes.secondary_objectives | type: text -->

Optional goals that provide bonus rewards or advantages.

Examples:

- Rescue the prisoner
- Prevent the ritual's completion
- Achieve the primary objective without any civilian casualties

#### Success Conditions
<!-- path: encounter.objectives_stakes.success_conditions | type: text -->

Questions:

- What does a victory look like?
- How is it achieved?

#### Failure Consequences
<!-- path: encounter.objectives_stakes.failure_consequences | type: text -->

Questions:

- What happens if the party fails?

Examples:

- The key NPC is killed
- The artifact is destroyed
- The alarm is raised, and the entire complex is on alert
- The party is captured

## Dynamic Progression
<!-- section: encounter.dynamic_progression -->

#### Triggers & Timers
<!-- path: encounter.dynamic_progression.triggers_timers | type: text -->

Events that change the encounter.

Examples:

- After 3 rounds, reinforcements arrive
- If the bell is rung, the town guard appears
- Every minute, the magical storm intensifies

#### Complications & Twists
<!-- path: encounter.dynamic_progression.complications_twists | type: text -->

Unexpected developments.

Examples:

- The 'hostage' is actually the villain
- The floor begins to collapse
- A third faction enters the fray with their own agenda

## Resolution & Aftermath
<!-- section: encounter.resolution_aftermath -->

#### Rewards
<!-- path: encounter.resolution_aftermath.rewards | type: link -->

XP, treasure, currency. Link to Magic Item template or Mundane Item template for specific loot.

Links to: `magic-item`, `mundane-item`

#### Information Gained
<!-- path: encounter.resolution_aftermath.information_gained | type: link -->

Link to Lore & History Toolkit Guide template or Myth & Legend Entry template.

Questions:

- What secrets, clues, or lore can be discovered here?

Links to: `lore-history-guide`, `myth-legend-entry`

#### Long-Term Consequences
<!-- path: encounter.resolution_aftermath.long_term_consequences | type: link -->

Link to World Evolution Ledger template.

Questions:

- How does the outcome of this encounter affect the wider world?

Examples:

- The party is now wanted criminals in this region
- A secret criminal faction faction now views the party as a credible threat
- The death of the merchant disrupts the local economy

Links to: `world-evolution`

## Game Master's Toolkit
<!-- section: encounter.game_masters_toolkit -->

#### Scalability
<!-- path: encounter.game_masters_toolkit.scalability | type: text -->

Suggestions for adjusting the difficulty for different party sizes or levels.

Examples:

- For a higher level party, add two Dire Wolves and give the Ogre leader max HP
- For a smaller party, remove the goblin archers

#### Stat Block References
<!-- path: encounter.game_masters_toolkit.stat_block_references | type: list -->

List names of creatures/NPCs for quick reference to their stat blocks.

#### Music & Ambiance
<!-- path: encounter.game_masters_toolkit.music_ambiance | type: text -->

Suggestions for background music or sounds to enhance the atmosphere.

## Mature Theme Integration
<!-- section: encounter.mature_theme_integration | flag: shadow -->

#### Moral Ambiguity
<!-- path: encounter.mature_theme_integration.moral_ambiguity | type: text -->

Questions:

- How can this encounter present a choice with no clear "right" answer?

Examples:

- The 'monsters' are defending their young
- The 'villain' is stealing medicine for his dying child
- To succeed, an innocent person must be sacrificed or betrayed

#### Consequences of Violence
<!-- path: encounter.mature_theme_integration.consequences_of_violence | type: text -->

Questions:

- How does the encounter portray the brutal reality of combat?

Examples:

- Lingering injuries
- Psychological trauma for NPCs or PCs
- Graphic descriptions of the aftermath
- Suffering of non-combatants

#### Power Dynamics & Exploitation
<!-- path: encounter.mature_theme_integration.power_dynamics_exploitation | type: text -->

Questions:

- Does the encounter involve themes of coercion, slavery, or desperation?

Examples:

- The party fights indentured gladiators who are forced to attack them
- The objective involves enforcing an unjust law on a suffering populace

## Media
<!-- block: media -->

- a battle map, an image of a key NPC, or a diagram of a puzzle

# Foe / Adversary
<!-- id: foe | category: Game Design (TTRPG) | kind: template | sig: FOE | sig_status: source | origin: source | domains: games -->

*Display name: The Adversary Dossier: A Compendium of Foes*

Records game statistics and behavior for an adversary: abilities, tactics, weaknesses and loot.

## Threat Profile & Classification
<!-- section: foe.threat_profile_classification -->

#### Canonical Name
<!-- path: foe.threat_profile_classification.canonical_name | type: text -->

The common or scholarly name of the adversary.

#### Primary Lore Link
<!-- path: foe.threat_profile_classification.primary_lore_link | type: link -->

Direct link to the creature's core Fauna, Flora, or Race template.

Links to: `fauna`, `flora`, `race`

#### Threat Level
<!-- path: foe.threat_profile_classification.threat_level | type: text -->

A classification of its general danger.

Examples:

- Nuisance
- Standard
- Elite
- Champion
- Apex
- Legendary

#### Combat Role
<!-- path: foe.threat_profile_classification.combat_role | type: text -->

Its tactical function in a group.

Examples:

- Brute
- Skirmisher
- Artillery
- Controller
- Leader
- Lurker
- Support

#### Tactical Summary
<!-- path: foe.threat_profile_classification.gms_tactical_summary | type: text -->

A one-sentence overview for quick reference.

Examples:

- A highly mobile skirmisher that uses poison to weaken targets before its allies move in for the kill

## Combat Profile
<!-- section: foe.combat_profile -->

#### Core Attributes
<!-- path: foe.combat_profile.core_attributes | type: text -->

The primary statistics used by your game system.

Examples:

- Strength
- Agility
- Intellect
- Willpower

#### Defensive Capabilities
<!-- path: foe.combat_profile.defensive_capabilities | type: text -->

Examples:

- Health/Hit Points
- Armor/Defense
- Saving Throws
- Evasion

#### Offensive Capabilities
<!-- path: foe.combat_profile.offensive_capabilities | type: list -->

A list of its standard attacks, damage output, range, and any special properties.

#### Special Abilities & Traits
<!-- path: foe.combat_profile.special_abilities_traits | type: text -->

Passive abilities, auras, unique actions, or innate qualities.

Examples:

- Regeneration
- Ambusher
- Corrosive Blood

#### Spells / Rituals
<!-- path: foe.combat_profile.spells_rituals | type: list -->

If applicable, list known spells or link to a relevant Spell / Ritual template.

Links to: `spell`

#### Vulnerabilities, Resistances, & Immunities
<!-- path: foe.combat_profile.vulnerabilities_resistances_immunities | type: text -->

Key mechanical weaknesses and strengths that players can exploit or must overcome.

## Behavioral & Tactical Doctrine
<!-- section: foe.behavioral_tactical_doctrine -->

#### Intelligence & Cunning
<!-- path: foe.behavioral_tactical_doctrine.intelligence_cunning | type: text -->

Describe its cognitive ability.

Examples:

- Animalistic & Instinctive
- Pack Hunter
- Sentient & Tactical
- Genius-level Strategist

#### Standard Tactics
<!-- path: foe.behavioral_tactical_doctrine.standard_tactics | type: text -->

Describe its opening moves, target priority, and preferred positioning.

Questions:

- How does it typically behave in a fight?

#### Morale
<!-- path: foe.behavioral_tactical_doctrine.morale | type: text -->

Questions:

- Under what conditions will it break and flee?
- When will it fight to the death?
- Does it ever surrender?

#### Inter-species Coordination
<!-- path: foe.behavioral_tactical_doctrine.inter_species_coordination | type: text -->

Questions:

- How does it fight alongside others of its kind or different allies?
- Does it set up combos?
- Protect its leaders?

## Social & Environmental Context
<!-- section: foe.social_environmental_context -->

#### Lair & Territory
<!-- path: foe.social_environmental_context.lair_territory | type: text -->

Describe its typical lair. Link to Settlement template or Point of Interest (Landmark) template. Note any traps, alarms, or unique features it creates in its environment.

Links to: `settlement`, `point-of-interest`

#### Known Allies
<!-- path: foe.social_environmental_context.known_allies | type: link -->

Link to other Foe template entries or Faction / Group template.

Questions:

- What other creatures or factions does it work with?

Links to: `foe`, `faction`

#### Known Enemies
<!-- path: foe.social_environmental_context.known_enemies | type: text -->

Questions:

- What creatures or factions hunt or are in conflict with it?

#### Environmental Synergy
<!-- path: foe.social_environmental_context.environmental_synergy | type: text -->

Questions:

- How does it exploit its native environment?

Examples:

- Uses dense fog for cover
- Can burrow through loose sand to ambush prey
- Draws power from nearby corrupted flora

## Knowledge & Lore
<!-- section: foe.knowledge_lore -->

#### Identification DCs
<!-- path: foe.knowledge_lore.identification_dcs | type: text -->

The skill check and difficulty required for a character to recall information about this foe. Detail what is learned at different levels of success.

#### Known Weaknesses (Narrative)
<!-- path: foe.knowledge_lore.known_weaknesses_narrative | type: text -->

Lore-based weaknesses that can be discovered and exploited.

Examples:

- Cannot abide the sound of silver chimes
- Becomes disoriented by its own reflection
- Is bound to the protection of a specific artifact

#### Associated Plot Hooks
<!-- path: foe.knowledge_lore.associated_plot_hooks | type: list -->

List 1-3 brief quest ideas centered around this adversary.

## Treasure & Salvage
<!-- section: foe.treasure_salvage -->

#### Standard Treasure Hoard
<!-- path: foe.treasure_salvage.standard_treasure_hoard | type: text -->

The typical valuables it might possess.

#### Harvestable Components
<!-- path: foe.treasure_salvage.harvestable_components | type: list -->

List the component and its alchemical, arcane, or mundane use.

Questions:

- What useful parts can be recovered from its body with a successful skill check?

#### Unique Drops
<!-- path: foe.treasure_salvage.unique_drops | type: link -->

Link to Magic Item template or Artifact / Relic template.

Questions:

- Does it have a chance to drop a specific item?

Links to: `magic-item`, `artifact`

## Mature Theme Integration
<!-- section: foe.mature_theme_integration | flag: shadow -->

#### Nature of Hostility
<!-- path: foe.mature_theme_integration.nature_of_hostility | type: text -->

Explore the why of its antagonism.

Questions:

- Is it inherently malevolent, tragically misunderstood, driven by a primal need, corrupted by an outside force, or simply defending its territory?

#### Depiction of Violence
<!-- path: foe.mature_theme_integration.depiction_of_violence | type: text -->

Describe the specific nature of its brutality.

Questions:

- Is it a clean killer, a savage mauler, a psychological tormentor, or does it leave behind grotesque tableaus of its victims?

#### Thematic Resonance
<!-- path: foe.mature_theme_integration.thematic_resonance | type: text -->

Questions:

- What broader theme does this adversary represent within the world?

Examples:

- The savagery of nature
- The price of forbidden knowledge
- The consequences of industrial expansion
- The horror of zealotry

## Game Master's Notes & Scalability
<!-- section: foe.game_masters_notes_scalability -->

#### Variants
<!-- path: foe.game_masters_notes_scalability.variants | type: text -->

Provide simple modifications to create different versions of this foe.

Examples:

- Young
- Alpha
- Blight-Corrupted
- Spirit-Possessed

#### Best Practices
<!-- path: foe.game_masters_notes_scalability.best_practices | type: text -->

Tips for the GM on how to best run this adversary to create the intended experience.

Examples:

- Emphasize its speed by describing its movements
- Always have it use its debilitating cry on its first turn

## Media
<!-- block: media -->

- concept art, a token for a virtual tabletop, or anatomical diagrams highlighting harvestable components

# Non-Player Character
<!-- id: npc | category: Game Design (TTRPG) | kind: template | sig: NPC | sig_status: source | origin: source | domains: games -->

*Display name: The Persona Compendium: A Registry of Souls*

Describes a non-player character for a game: role, personality, motivations, secrets and how to portray them.

## Core Identity
<!-- section: npc.core_identity -->

#### Name
<!-- path: npc.core_identity.name | type: text -->

The character's given name.

#### Aliases / Titles
<!-- path: npc.core_identity.aliases_titles | type: text -->

Examples:

- An upscale establishment
- An elderly herbalist
- A gate captain

#### Race
<!-- path: npc.core_identity.race | type: link -->

Link to the relevant People / Sentient Species template.

Links to: `race`

#### Faction / Allegiance
<!-- path: npc.core_identity.faction_allegiance | type: link -->

Link to their primary Faction / Group template, if any.

Links to: `faction`

#### Location
<!-- path: npc.core_identity.location | type: link -->

Their typical residence or place of work. Link to Settlement template.

Links to: `settlement`

#### Role Summary
<!-- path: npc.core_identity.role_summary | type: text -->

A one-sentence description of their function in the world/story.

Examples:

- A cynical but brilliant alchemist who sells volatile potions and seeks a cure for a personal affliction

## The Public Face
<!-- section: npc.the_public_face -->

#### Physical Description
<!-- path: npc.the_public_face.physical_description | type: text -->

Key features, age, build, and distinguishing marks.

#### Voice & Mannerisms
<!-- path: npc.the_public_face.voice_mannerisms | type: text -->

Tone, accent, common gestures, and physical tics.

#### Common Attire
<!-- path: npc.the_public_face.common_attire | type: text -->

What they are usually seen wearing.

#### General Demeanor
<!-- path: npc.the_public_face.general_demeanor | type: text -->

How they typically present themselves to others.

Examples:

- Cheerful and welcoming
- Suspicious and withdrawn
- Arrogant and dismissive
- Weary and pragmatic

## The Inner Self
<!-- section: npc.the_inner_self -->

#### Core Desire
<!-- path: npc.the_inner_self.core_desire | type: text -->

The one thing they want more than anything else.

#### Core Fear
<!-- path: npc.the_inner_self.core_fear | type: text -->

The one thing they are most terrified of.

#### Secret(s)
<!-- path: npc.the_inner_self.secrets | type: text -->

A crucial piece of information they hide from the world.

#### Moral Compass / Guiding Principles
<!-- path: npc.the_inner_self.moral_compass_guiding_principles | type: text -->

A brief statement on their ethics.

Examples:

- The community is more important than the individual
- A deal is a deal
- Survival at any cost
- Knowledge must be shared

## Role in the World
<!-- section: npc.role_in_the_world -->

#### Occupation / Vocation
<!-- path: npc.role_in_the_world.occupation_vocation | type: text -->

How they spend their days and earn a living.

#### Social Status
<!-- path: npc.role_in_the_world.social_status | type: text -->

Their standing in the local community or wider society.

#### Key Relationships
<!-- path: npc.role_in_the_world.key_relationships | type: list -->

List their most important connections—family, allies, rivals, enemies, and a brief description of the relationship.

#### Knowledge & Lore
<!-- path: npc.role_in_the_world.knowledge_lore | type: text -->

Questions:

- What specific information are they a useful source for?

Examples:

- Local gossip
- Ancient history
- Criminal underworld contacts
- Arcane theory

## Capabilities & Assets
<!-- section: npc.capabilities_assets -->

#### Skills & Talents (Non-Combat)
<!-- path: npc.capabilities_assets.skills_talents_non_combat | type: text -->

Questions:

- What are they good at?

Examples:

- Master negotiator
- Expert forger
- Renowned artist
- Master locksmith

#### Resources & Wealth
<!-- path: npc.capabilities_assets.resources_wealth | type: text -->

An assessment of their financial standing and the resources they can command.

#### Significant Possessions
<!-- path: npc.capabilities_assets.significant_possessions | type: link -->

Any notable items they own, mundane or magical. Link to relevant Mundane Item template.

Links to: `mundane-item`

## Ally Profile
<!-- section: npc.ally_profile -->

#### Conditions for Alliance
<!-- path: npc.ally_profile.conditions_for_alliance | type: text -->

Questions:

- Under what circumstances would they join or actively aid the party in a dangerous situation?

#### Stat Block
<!-- path: npc.ally_profile.stat_block | type: text -->

A simplified or full stat block based on your TTRPG system. For non-combatants, this can focus on social or utility stats.

#### Supportive Actions & Abilities
<!-- path: npc.ally_profile.supportive_actions_abilities | type: text -->

This is for "on the battlefield" utility.

Questions:

- What can they do to help?

Examples:

- Patch Wounds
- Provide Tactical Advice (Granting advantage)
- Create a Diversion
- Use a unique magical ward

#### Tactical Behavior
<!-- path: npc.ally_profile.tactical_behavior | type: text -->

Questions:

- How do they act in a conflict?

Examples:

- Avoids combat at all costs
- Stays in the back to provide support
- Acts as a bodyguard for a specific PC
- Fights with surprising ferocity

## Narrative Arc & Development
<!-- section: npc.narrative_arc_development -->

#### Quests & Plot Hooks
<!-- path: npc.narrative_arc_development.quests_plot_hooks | type: list -->

A list of potential quests they could offer, be central to, or be a reward for. Link to Quest template.

Links to: `quest`

#### Potential for Growth
<!-- path: npc.narrative_arc_development.potential_for_growth | type: text -->

Questions:

- How might this NPC change over time, especially in response to the player characters' actions?

#### Possible Fates
<!-- path: npc.narrative_arc_development.possible_fates | type: text -->

A few potential endings for this character's story, which could be influenced by the party.

## Mature Theme Integration
<!-- section: npc.mature_theme_integration | flag: shadow -->

#### Moral Compromises
<!-- path: npc.mature_theme_integration.moral_compromises | type: text -->

Questions:

- What difficult or unethical choices has this character made to survive or achieve their goals?

#### Trauma & Burdens
<!-- path: npc.mature_theme_integration.trauma_burdens | type: text -->

Questions:

- What past event haunts them and informs their present behavior?

#### Prejudices & Flaws
<!-- path: npc.mature_theme_integration.prejudices_flaws | type: text -->

Questions:

- What are their significant character flaws?
- Do they hold prejudices based on race, class, or faction that could create conflict?

## GM's Roleplaying Guide
<!-- section: npc.gms_roleplaying_guide -->

#### Roleplaying Cues
<!-- path: npc.gms_roleplaying_guide.roleplaying_cues | type: text -->

3-4 bullet points to help the GM quickly get into character.

Examples:

- Always answers a question with another question
- Constantly fiddles with a worn coin
- Refuses to make eye contact

#### Key Quotes
<!-- path: npc.gms_roleplaying_guide.key_quotes | type: list -->

A few memorable phrases or sayings the character uses often.

## Media
<!-- block: media -->

- a character portrait or concept art

# Adventure Site
<!-- id: adventure-site | category: Game Design (TTRPG) | kind: template | sig: ADS | sig_status: catalog | origin: source | domains: games -->

Describes a self-contained adventure location such as a dungeon or ruin: map, keyed areas, inhabitants, events and secrets.

## Site Overview & Hooks
<!-- section: adventure-site.site_overview_hooks -->

#### Site Name
<!-- path: adventure-site.site_overview_hooks.site_name | type: text -->

The common or formal name of the location.

#### Primary Lore Link
<!-- path: adventure-site.site_overview_hooks.primary_lore_link | type: link -->

Link to the parent Settlement template or Point of Interest (Landmark) template.

Links to: `settlement`, `point-of-interest`

#### Site Type
<!-- path: adventure-site.site_overview_hooks.site_type | type: text -->

Examples:

- Dungeon
- Ruin
- Wilderness Area
- Urban District
- Lair

#### Executive Summary
<!-- path: adventure-site.site_overview_hooks.gms_executive_summary | type: text -->

A 1-3 sentence pitch.

Examples:

- A forgotten dwarven mine now infested with territorial goblins and a deeper, more ancient horror they have unearthed

#### Narrative Hooks
<!-- path: adventure-site.site_overview_hooks.narrative_hooks | type: list -->

List 2-4 ways to draw player characters to this location. Link to relevant Quest Blueprint or NPC template entries.

Links to: `quest`, `npc`

## General Features & Atmosphere
<!-- section: adventure-site.general_features_atmosphere -->

#### Atmosphere & Mood
<!-- path: adventure-site.general_features_atmosphere.atmosphere_mood | type: text -->

The overall feeling of the site.

Examples:

- Oppressive and claustrophobic
- Eerily silent and sacred
- Chaotic and war-torn

#### Player-Facing Sensory Details
<!-- path: adventure-site.general_features_atmosphere.player_facing_sensory_details | type: text -->

Recurring sights, sounds, and smells.

Examples:

- The constant drip of water
- The scent of decay and wet stone
- Faint, indecipherable whispers
- Walls slick with cold condensation

#### General Environmental Features
<!-- path: adventure-site.general_features_atmosphere.general_environmental_features | type: text -->

Elements common throughout the site.

Examples:

- Crumbling masonry
- Thick, bioluminescent fungi providing dim light
- Flooded passages
- Anti-magic zones

## Factions & Inhabitants
<!-- section: adventure-site.factions_inhabitants -->

#### Primary Faction(s)
<!-- path: adventure-site.factions_inhabitants.primary_factions | type: link -->

Link to Faction / Group template.

Questions:

- Who controls or lives in this site?

Links to: `faction`

#### Roster of Inhabitants
<!-- path: adventure-site.factions_inhabitants.roster_of_inhabitants | type: list -->

List the common creatures and NPCs found here. Link to their Foe template or NPC template entries.

Links to: `foe`, `npc`

#### Inhabitant Dynamics
<!-- path: adventure-site.factions_inhabitants.inhabitant_dynamics | type: text -->

Questions:

- How do the factions/creatures interact?
- Are they allied?
- At war?
- Do they have a social structure?

## Random Encounter Tables
<!-- section: adventure-site.random_encounter_tables -->

#### Wandering Monsters / Events (d12 or d20)
<!-- path: adventure-site.random_encounter_tables.wandering_monsters_events_d12_or_d20 | type: text -->

A table of potential random encounters to make the site feel dynamic and dangerous. Include creatures as well as non-combat events.

#### Example Entry
<!-- path: adventure-site.random_encounter_tables.example_entry | type: text -->

1-3: Goblin Patrol (2 Goblins, 1 Goblin Brute). 4: A lost, whimpering goblin child. 5: A minor tremor shakes dust from the ceiling.

## Keyed Map & Locations
<!-- section: adventure-site.keyed_map_locations -->

#### Master Map
<!-- path: adventure-site.keyed_map_locations.master_map | type: text -->

[Placeholder for the site's map, with areas clearly numbered].

#### Keyed Locations
<!-- path: adventure-site.keyed_map_locations.keyed_locations | type: text -->

Detail each numbered area on the map below, using the following sub-template for each entry.

### Area #. [Area Name]
<!-- subsection: adventure-site.keyed_map_locations.area_area_name -->

#### At a Glance
<!-- path: adventure-site.keyed_map_locations.area_area_name.at_a_glance | type: text -->

A brief, one-line summary for the GM.

Examples:

- Barracks with 4 sleeping goblins
- Trapped hallway
- Shrine to a forgotten god

#### Read-Aloud Text
<!-- path: adventure-site.keyed_map_locations.area_area_name.read_aloud_text | type: text -->

The description you read to the players when they first enter the area.

#### Features & Details
<!-- path: adventure-site.keyed_map_locations.area_area_name.features_details | type: list -->

A bulleted list of important elements.

#### Creatures
<!-- path: adventure-site.keyed_map_locations.area_area_name.creatures | type: list -->

List any creatures present. Link to Foe template.

Links to: `foe`

#### Traps/Puzzles
<!-- path: adventure-site.keyed_map_locations.area_area_name.traps_puzzles | type: link -->

Detail any hazards. Link to the Trap & Puzzle template for complex ones.

Links to: `trap-puzzle`

#### Objects/Treasure
<!-- path: adventure-site.keyed_map_locations.area_area_name.objects_treasure | type: link -->

Note any items of interest, loot, or scenery. Link to Items Overview template.

Links to: `items-overview`

#### Secret Information
<!-- path: adventure-site.keyed_map_locations.area_area_name.secret_information | type: text -->

Clues, lore, or hidden features discoverable here with a skill check.

#### Exits
<!-- path: adventure-site.keyed_map_locations.area_area_name.exits | type: text -->

Describe the exits from this area.

#### Encounter Link
<!-- path: adventure-site.keyed_map_locations.area_area_name.encounter_link | type: link -->

If this area contains a pre-planned, major encounter, link to its full Encounter template entry.

Links to: `encounter`

## Major Events & Timers
<!-- section: adventure-site.major_events_timers -->

#### Scripted Events
<!-- path: adventure-site.major_events_timers.scripted_events | type: text -->

Major events that happen when players reach a certain area or achieve a goal.

Examples:

- When the players retrieve the gem, the guardian awakens

#### Timed Events
<!-- path: adventure-site.major_events_timers.timed_events | type: text -->

Questions:

- What happens as time passes?

Examples:

- Every hour, a patrol sweeps the main halls
- After 24 hours, the ritual will be complete

#### Alarm & Reinforcements
<!-- path: adventure-site.major_events_timers.alarm_reinforcements | type: text -->

Questions:

- What are the consequences of being discovered?
- How and from where do reinforcements arrive?

## Resolution & Rewards
<!-- section: adventure-site.resolution_rewards -->

#### Primary Goal Fulfillment
<!-- path: adventure-site.resolution_rewards.primary_goal_fulfillment | type: text -->

Questions:

- What happens when the main objective within the site is completed?

#### Site-Wide Treasure
<!-- path: adventure-site.resolution_rewards.site_wide_treasure | type: link -->

Major loot, unique rewards, or valuable resources found for completing the site. Link to Magic Item or Artifact / Relic template.

Links to: `magic-item`, `artifact`

#### Lore & Information Gained
<!-- path: adventure-site.resolution_rewards.lore_information_gained | type: text -->

The key secrets or story advancements discovered here.

#### Long-Term Consequences
<!-- path: adventure-site.resolution_rewards.long_term_consequences | type: link -->

Link to World Evolution Ledger template.

Questions:

- How does the clearing or alteration of this site affect the wider region?

Links to: `world-evolution`

## Mature Theme Integration
<!-- section: adventure-site.mature_theme_integration | flag: shadow -->

#### Historical Context
<!-- path: adventure-site.mature_theme_integration.historical_context | type: text -->

Questions:

- What dark history does this place hold?
- Is it a former prison, a site of a massacre, a place of profane ritual?

#### Environmental Storytelling
<!-- path: adventure-site.mature_theme_integration.environmental_storytelling | type: text -->

Questions:

- How does the environment itself tell a story of suffering, desperation, or horror?

Examples:

- Child-sized handprints in the dried blood on the walls
- Skeletons of guards chained to their posts

#### Moral Quandaries
<!-- path: adventure-site.mature_theme_integration.moral_quandaries | type: text -->

Questions:

- Does the site present a difficult choice?

Examples:

- The 'monsters' are the descendants of the site's original prisoners
- The only way to stop the 'evil' is to destroy something beautiful or sacred

## GM's Notes & Secrets
<!-- section: adventure-site.gms_notes_secrets -->

#### Overarching Secrets
<!-- path: adventure-site.gms_notes_secrets.overarching_secrets | type: text -->

The big-picture truths about the site that players may or may not discover.

#### Tips for Running the Site
<!-- path: adventure-site.gms_notes_secrets.tips_for_running_the_site | type: text -->

Advice on how to build tension, utilize the environment, and portray the inhabitants effectively.

## Media
<!-- block: media -->

- the Master Map, key area illustrations, or puzzle diagrams

# Trap & Puzzle
<!-- id: trap-puzzle | category: Game Design (TTRPG) | kind: template | sig: TRP | sig_status: source | origin: source | domains: games -->

Designs a trap or puzzle: trigger, mechanism, effects, clues, solutions and counterplay.

## Codex Entry & Overview
<!-- section: trap-puzzle.codex_entry_overview -->

#### Name
<!-- path: trap-puzzle.codex_entry_overview.name | type: text -->

A descriptive title.

Examples:

- A riddle involving a gemstone
- A clockwork factory district
- A cursed statue

#### Type
<!-- path: trap-puzzle.codex_entry_overview.type | type: text -->

Examples:

- Mechanical Trap
- Magical Trap
- Environmental Hazard
- Logic Puzzle
- Riddle
- Social Challenge

#### Complexity / Threat Level
<!-- path: trap-puzzle.codex_entry_overview.complexity_threat_level | type: text -->

Examples:

- Simple
- Moderate
- Complex
- Deadly

#### Summary
<!-- path: trap-puzzle.codex_entry_overview.summary | type: text -->

A one-sentence overview of the mechanism and effect.

Examples:

- A pressure plate trap that seals the room and floods it with sand unless a riddle is solved correctly

## The Setup
<!-- section: trap-puzzle.the_setup -->

#### Trigger
<!-- path: trap-puzzle.the_setup.trigger | type: text -->

The specific action or condition that activates the trap or puzzle.

Examples:

- Stepping on the central floor tile
- Removing the idol from the pedestal
- Uttering the wrong passphrase
- Failing to answer the sphinx's question

#### Initial Description (Read-Aloud Text)
<!-- path: trap-puzzle.the_setup.initial_description_read_aloud_text | type: text -->

The description of the area before the trap or puzzle is triggered. This text should subtly include the initial clues.

### Perception & Investigation
<!-- subsection: trap-puzzle.the_setup.perception_investigation_the_clues -->

#### Passive Discovery
<!-- path: trap-puzzle.the_setup.perception_investigation_the_clues.passive_discovery | type: text -->

The DC and the information revealed.

Questions:

- What can be noticed without actively searching?

Examples:

- Passive Perception DC 15: You notice the floor tiles in the center of the room are cleaner than the rest

#### Active Discovery
<!-- path: trap-puzzle.the_setup.perception_investigation_the_clues.active_discovery | type: text -->

The skill, DC, and information revealed.

Questions:

- What can be found by actively investigating?

Examples:

- Investigation DC 18: You find nearly invisible seams in the walls from which nozzles are hidden
- Arcana DC 20: You sense a powerful abjuration ward on the chest

#### Puzzle Clues
<!-- path: trap-puzzle.the_setup.perception_investigation_the_clues.puzzle_clues | type: list -->

List all clues available to the players to help them solve the puzzle and where they can be found.

## The Mechanism
<!-- section: trap-puzzle.the_mechanism -->

### The Effect
<!-- subsection: trap-puzzle.the_mechanism.the_effect_the_challenge -->

#### On Trigger
<!-- path: trap-puzzle.the_mechanism.the_effect_the_challenge.on_trigger | type: text -->

Describe exactly what happens the moment it is activated.

Examples:

- With a loud click, stone slabs drop from the ceiling, sealing all exits. A faint grinding sound begins as sand pours from the hidden nozzles

#### Ongoing Effects
<!-- path: trap-puzzle.the_mechanism.the_effect_the_challenge.ongoing_effects | type: text -->

If the effect is not instantaneous, describe how it progresses.

Examples:

- At the end of each round, the sand level rises by one foot
- The target of the curse takes 1d6 necrotic damage at the start of their turn

### The Countermeasure
<!-- subsection: trap-puzzle.the_mechanism.the_countermeasure_the_solution -->

#### Disarm/Bypass Method
<!-- path: trap-puzzle.the_mechanism.the_countermeasure_the_solution.disarm_bypass_method | type: text -->

For traps, the specific actions and skill checks to neutralize them.

Examples:

- Thievery DC 25: A character can jam the gears to stop the sand flow for 3 rounds
- A successful Dispel Magic (DC 18) cast on the central rune deactivates the trap permanently

#### Puzzle Solution Logic
<!-- path: trap-puzzle.the_mechanism.the_countermeasure_the_solution.puzzle_solution_logic | type: text -->

For puzzles, explain the correct answer, sequence, or action and the logic behind it.

Examples:

- The riddle's answer is 'shadow.' Speaking the word aloud causes the sand to stop and the doors to open

## The Consequences
<!-- section: trap-puzzle.the_consequences -->

#### On Activation / Failure
<!-- path: trap-puzzle.the_consequences.on_activation_failure | type: list -->

The full mechanical and narrative result of triggering the trap or failing to solve the puzzle. List damage, status effects, or other penalties.

Examples:

- Any character in the room when the sand reaches the ceiling is suffocated
- Failing the riddle causes the floor to fall away into a pit of spikes

#### On Success
<!-- path: trap-puzzle.the_consequences.on_success | type: text -->

The reward for overcoming the challenge.

Examples:

- The mechanism is disabled
- A hidden door to the treasury swings open
- The magical barrier protecting the artifact dissolves

## GM's Toolkit
<!-- section: trap-puzzle.gms_toolkit -->

#### Scalability
<!-- path: trap-puzzle.gms_toolkit.scalability | type: text -->

Suggestions for adjusting DCs, damage, or complexity for different party levels.

#### Hints & Clues
<!-- path: trap-puzzle.gms_toolkit.hints_clues | type: list -->

A tiered list of hints the GM can provide if players are struggling with a puzzle.

#### Integration Notes
<!-- path: trap-puzzle.gms_toolkit.integration_notes | type: text -->

Ideas for combining this trap/puzzle with a combat encounter.

Examples:

- The trap triggers when combat starts, creating a dynamic hazard
- The puzzle's components are held by different enemies in the room

## Mature Theme Integration
<!-- section: trap-puzzle.mature_theme_integration | flag: shadow -->

#### Design & Purpose
<!-- path: trap-puzzle.mature_theme_integration.design_purpose | type: text -->

Questions:

- Who made this, and why?
- Does its design reflect a sadistic or paranoid creator?
- Is it a desperate measure to contain something worse?

#### Lore & Storytelling
<!-- path: trap-puzzle.mature_theme_integration.lore_storytelling | type: text -->

Questions:

- What story does this challenge tell?
- Does solving a puzzle reveal a tragic historical event?
- Does a trap's victim's remains tell a story?

#### Moral Component
<!-- path: trap-puzzle.mature_theme_integration.moral_component | type: text -->

Questions:

- Is there a moral choice involved?
- Does the solution require a sacrifice?
- Does disarming the trap unleash something that was better left contained?

## Media
<!-- block: media -->

- a diagram of the trap mechanism, the layout of a puzzle, or an image of a key riddle component

# Treasure Generation
<!-- id: treasure-generation | category: Game Design (TTRPG) | kind: template | sig: TRS | sig_status: catalog | origin: source | domains: games -->

A procedure and tables for generating treasure appropriate to an encounter's threat level, including narrative loot.

## Philosophy of Reward
<!-- section: treasure-generation.philosophy_of_reward -->

Treasure should be more than just currency. It should tell a story. The contents of a bandit's lockbox, the gear on a fallen knight, or the offerings in an ancient tomb all paint a picture of the world. Use this system not just to determine loot, but to reinforce the narrative and create new opportunities for adventure.

## Generating a Treasure Parcel
<!-- section: treasure-generation.generating_a_treasure_parcel -->

To generate the contents of a hoard, follow these steps based on the Threat Level of the encounter or the importance of the discovery.

#### Determine Parcel Size
<!-- path: treasure-generation.generating_a_treasure_parcel.determine_parcel_size | type: text -->

Based on the encounter.

Examples:

- Nuisance
- Standard
- Elite
- Champion
- Apex
- Legendary

#### Roll for Currency & Valuables
<!-- path: treasure-generation.generating_a_treasure_parcel.roll_for_currency_valuables | type: text -->

Use the tables below to determine the amount of coinage, gems, and art objects.

#### Roll for Mundane Items
<!-- path: treasure-generation.generating_a_treasure_parcel.roll_for_mundane_items | type: text -->

Check the Mundane Item table. Most minor encounters will include at least one.

#### Roll for Magic Items
<!-- path: treasure-generation.generating_a_treasure_parcel.roll_for_magic_items | type: text -->

For Elite threats or higher, roll on the Magic Item tables. A Legendary hoard might have multiple rolls.

#### Determine Narrative Loot
<!-- path: treasure-generation.generating_a_treasure_parcel.determine_narrative_loot | type: text -->

Consider rolling on the Narrative Loot table, especially for hoards found in a boss's chamber or at a quest's conclusion.

#### Add Salvageable Components
<!-- path: treasure-generation.generating_a_treasure_parcel.add_salvageable_components | type: text -->

If the treasure is on a creature, consult its Foe template for specific harvestable components.

## Currency & Valuables Tables
<!-- section: treasure-generation.currency_valuables_tables -->

Note: These are examples. The exact values should be calibrated to your campaign's economy.

## Mundane & Special Items
<!-- section: treasure-generation.mundane_special_items -->

1-5. Useful Gear: A set of climbing gear, a healer's kit, 50 feet of silk rope. 6-8. Alchemical Concoction: A vial of acid, alchemist's fire, or a antitoxin. 9-10. Trade Goods: A bolt of fine silk, a crate of rare spices, a bar of precious metal. 11-12. Tools of the Trade: A set of high-quality thieves' tools, a portable smith's hammer, a scholar's lens. 13-14. Fine Consumables: A bottle of exquisite wine, a ration of magically preserved food.

#### A Well-made Weapon
<!-- path: treasure-generation.mundane_special_items.a_well_made_weapon | type: text -->

A non-magical but masterfully crafted dagger, sword, or axe.

#### A Sturdy Shield or Armor
<!-- path: treasure-generation.mundane_special_items.a_sturdy_shield_or_armor | type: text -->

A piece of non-magical but well-maintained defensive gear.

#### Intellectual Property
<!-- path: treasure-generation.mundane_special_items.intellectual_property | type: text -->

A book of poetry, a scientific journal, or a partial map.

#### Personal Effects
<!-- path: treasure-generation.mundane_special_items.personal_effects | type: text -->

A fine leather cloak, a silver signet ring, a musical instrument.

#### A Small Mystery
<!-- path: treasure-generation.mundane_special_items.a_small_mystery | type: text -->

A locked box with no obvious keyhole.

#### Choice / Roll again.
<!-- path: treasure-generation.mundane_special_items.gms_choice_roll_again | type: text -->

## Magic Item Chance & Rarity Tables
<!-- section: treasure-generation.magic_item_chance_rarity_tables -->

## Narrative Loot (The "Story Hook" Table)
<!-- section: treasure-generation.narrative_loot_the_story_hook_table -->

#### A Journal or Diary
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_journal_or_diary | type: text -->

Detailing the previous owner's plans, fears, or the secrets of the location.

#### A Map
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_map | type: text -->

Marked with a route to a hidden treasure, a secret entrance, or a dangerous lair.

#### A Coded Letter
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_coded_letter | type: text -->

A missive from a mysterious patron or a conspirator, hinting at a larger plot.

#### A Political Object
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_political_object | type: text -->

A royal signet ring, a writ of passage from a hostile faction, a peace treaty that was never signed.

#### A Key
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_key | type: text -->

An ornate key that belongs to an unknown, but clearly important, lock.

#### A Personal Token
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_personal_token | type: text -->

A locket containing a portrait, a child's toy, or a worn religious symbol that connects to an NPC.

#### A Research Note
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_research_note | type: text -->

A page from a wizard's spellbook or an alchemist's formula, hinting at a powerful ritual or discovery.

#### A Trophy
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_trophy | type: text -->

An item taken from a powerful hero or monster, proving the owner's prowess or crime.

#### A Deed or Title
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_deed_or_title | type: text -->

Legal ownership of a property, a title of nobility, or a charter for a guild.

#### A Prophetic Fragment
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_prophetic_fragment | type: text -->

A cryptic verse, a star chart, or a carved stone tablet that hints at a future event.

#### An Unfinished Item
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.an_unfinished_item | type: text -->

A half-forged magic weapon, an incomplete golem, a ritual circle missing the final rune.

#### A "Wanted" Poster
<!-- path: treasure-generation.narrative_loot_the_story_hook_table.a_wanted_poster | type: text -->

Depicting one of the player characters for a crime they have yet to commit.

## Integrating Mature Themes
<!-- section: treasure-generation.integrating_mature_themes | flag: shadow -->

#### Tainted Treasure
<!-- path: treasure-generation.integrating_mature_themes.tainted_treasure | type: text -->

The coins are from a payroll of soldiers sent to commit a massacre. The beautiful painting depicts a horrific, unspeakable act.

#### The Cost of Wealth
<!-- path: treasure-generation.integrating_mature_themes.the_cost_of_wealth | type: text -->

The gems were clearly pried from a funeral shroud. The art object is a sacred relic stolen from a desperate community.

#### Cursed & Desperate Items
<!-- path: treasure-generation.integrating_mature_themes.cursed_desperate_items | type: text -->

The magic item carries a terrible curse or requires a moral compromise to use. The journal is filled with the paranoid ramblings of a mind breaking under pressure.

#### The Tools of Evil
<!-- path: treasure-generation.integrating_mature_themes.the_tools_of_evil | type: text -->

The hoard contains not just wealth, but manacles, torture implements, or the alchemical formula for a devastating poison, forcing the characters to confront the nature of the evil they defeated.

## Table: Threat Level, Currency (d100), Valuables (Gems/Art) (Currency & Valuables Tables)
<!-- block: table -->

| Threat Level | Currency (d100) | Valuables (Gems/Art) |
|---|---|---|
| Nuisance | 1-50: 2d10 coins | 1-10: A single, low-quality gem (10gp) |
| Standard | 1-75: 4d20 coins | 1-25: 1d4 low-quality gems (10-50gp) |
| Elite | 1-90: 5d100 coins | 1-50: 1d6 mid-quality gems or a simple art piece (50-250gp) |
| Champion | 1-95: 3d10 x 100 coins | 1-75: 2d8 high-quality gems and/or a fine art piece (250-1000gp) |
| Apex | 1-100: 8d10 x 100 coins | 1-90: 3d10 exquisite gems and/or a masterwork art piece (1000-5000gp) |
| Legendary | 1-100: 4d20 x 1000 coins | 1-100: A small chest of assorted gems and unique art objects (5000+ gp) |
| ________________ |  |  |

## Table: Threat Level, Chance of Magic Item, Rarity Table (d100) (Magic Item Chance & Rarity Tables)
<!-- block: table -->

| Threat Level | Chance of Magic Item | Rarity Table (d100) |
|---|---|---|
| Elite | 25% | 1-90: Common, 91-100: Uncommon |
| Champion | 75% | 1-50: Uncommon, 51-95: Rare, 96-100: Very Rare |
| Apex | 100%, roll once | 1-20: Rare, 21-80: Very Rare, 81-100: Legendary |
| Legendary | 100%, roll 1d4 times | 1-10: Very Rare, 11-90: Legendary, 91-100: Artifact |
| (Once rarity is determined, the GM should select a specific item from the relevant Magic Item or Artifact & Relic Template lists, or roll on a more specific table if available.) |  |  |

# Condition
<!-- id: condition | category: Game Design (TTRPG) | kind: template | sig: CND | sig_status: catalog | origin: source | domains: games -->

*Display name: Conditions*

Defines a short-term game condition: trigger, mechanical effects, duration and removal.

## Condition Identification
<!-- section: condition.condition_identification -->

#### Condition Name
<!-- path: condition.condition_identification.condition_name | type: text -->

A single, clear term.

Examples:

- Staggered
- Burning
- Soaked
- Frightened
- Dazed

#### Condition Type
<!-- path: condition.condition_identification.condition_type | type: text -->

A simple classification.

Examples:

- Physical
- Mental
- Magical
- Environmental

#### Player-Facing Tagline
<!-- path: condition.condition_identification.player_facing_tagline | type: text -->

A brief, intuitive summary of the condition's core effect, suitable for a character sheet.

Examples:

- Burning: You are on fire and take damage over time

## Mechanical Effect
<!-- section: condition.mechanical_effect -->

#### Core Mechanics
<!-- path: condition.mechanical_effect.core_mechanics | type: text -->

The precise, unambiguous rules of the condition. This is the most critical section. Use bullet points for clarity.

#### Example (Burning)
<!-- path: condition.mechanical_effect.example_burning | type: text -->

#### Mechanical Effect
<!-- path: condition.mechanical_effect.mechanical_effect | type: text -->

Questions:

- A burning creature takes 1d6 fire damage at the start of each of its turns.
- The creature has disadvantage on Dexterity (Stealth) checks.

#### Synergies & Interactions
<!-- path: condition.mechanical_effect.synergies_interactions | type: text -->

This adds tactical depth.

Questions:

- How does this condition interact with other rules, conditions, or damage types?

#### Example (Burning)
<!-- path: condition.mechanical_effect.example_burning_2 | type: text -->

#### Mechanical Effect
<!-- path: condition.mechanical_effect.mechanical_effect_2 | type: text -->

Questions:

- Casting a fire spell on a Burning creature may increase the ongoing damage.
- This condition immediately ends if the creature becomes Soaked.
- A creature that is Burning emits dim light in a 10-foot radius.

## Application & Duration
<!-- section: condition.application_duration -->

#### Common Sources
<!-- path: condition.application_duration.common_sources | type: text -->

Questions:

- What actions or events typically cause this condition?

#### Example (Burning)
<!-- path: condition.application_duration.example_burning_3 | type: text -->

Being hit by a fire spell, being doused in oil and ignited, failing a check to move through a wall of fire.

#### Duration & Removal
<!-- path: condition.application_duration.duration_removal | type: text -->

The specific ways the condition ends. Be explicit.

#### Example (Burning)
<!-- path: condition.application_duration.example_burning_4 | type: text -->

#### Application & Duration
<!-- path: condition.application_duration.application_duration | type: text -->

Questions:

- A creature can use its Action to make a DC 12 Dexterity (Acrobatics) check to drop prone and put out the flames.
- Another creature within 5 feet can use its Action to help extinguish the flames, automatically ending the effect.
- The condition ends if the creature is fully submerged in water or takes 5 or more points of cold damage from a single source.

## Narrative & Roleplaying
<!-- section: condition.narrative_roleplaying -->

#### Sensory Description
<!-- path: condition.narrative_roleplaying.sensory_description | type: text -->

This helps the GM narrate the effect evocatively.

Questions:

- How does it look, feel, and sound to have this condition?

#### Example (Burning)
<!-- path: condition.narrative_roleplaying.example_burning_5 | type: text -->

"Your cloak is alight, sending up curls of acrid smoke. The heat is a searing, constant pain against your skin, and the crackle of the flames is terrifyingly close to your ear.".

#### Roleplaying Cues
<!-- path: condition.narrative_roleplaying.roleplaying_cues | type: text -->

A brief suggestion for how a character might act while under this effect.

#### Example (Burning)
<!-- path: condition.narrative_roleplaying.example_burning_6 | type: text -->

Act with panic or desperate focus; make putting the fire out your number one priority regardless of other threats.

## GM's Toolkit
<!-- section: condition.gms_toolkit -->

#### Severity Scaling
<!-- path: condition.gms_toolkit.severity_scaling | type: text -->

Optional guidance on how to create weaker or stronger versions of this condition.

#### Example (Burning)
<!-- path: condition.gms_toolkit.example_burning_7 | type: text -->

#### Minor Fire
<!-- path: condition.gms_toolkit.minor_fire | type: text -->

Damage is 1d4.

#### Alchemical Fire
<!-- path: condition.gms_toolkit.alchemical_fire | type: text -->

Damage is 1d8 and is harder to extinguish (DC 15).

#### Thematic Use
<!-- path: condition.gms_toolkit.thematic_use | type: text -->

Questions:

- In what types of environments or against which types of enemies is this condition most thematically appropriate?

# Narrative Blueprint
<!-- id: narrative-blueprint | category: Narrative & Writing | kind: template | sig: NAR | sig_status: source | origin: source | domains: fiction, memoir, any -->

*Display name: The Chronicler's Canvas: A Narrative Blueprint*

Plans a story from concept to plot: premise, characters, setting, structure, themes and key plot points.

## Core Narrative Identification
<!-- section: narrative-blueprint.core_narrative_identification -->

#### Genre(s) & Subgenre(s)
<!-- path: narrative-blueprint.core_narrative_identification.genres_subgenres | type: text -->

Specify any unique genre blends or tonal approaches.

Examples:

- Fantasy
- Sci-Fi
- Horror
- Romance
- Thriller
- Historical Fiction
- Mystery
- Magical Realism
- Dystopian
- Cyberpunk
- Gothic
- Epic
- Urban
- Paranormal

#### Target Audience
<!-- path: narrative-blueprint.core_narrative_identification.target_audience | type: text -->

Consider any specific demographics or interests.

Examples:

- Young Adult
- Adult
- General Audience

#### Logline (1-2 sentences)
<!-- path: narrative-blueprint.core_narrative_identification.logline_1_2_sentences | type: text -->

A concise summary of the story's core conflict, protagonist, and stakes.

#### Synopsis (1 paragraph)
<!-- path: narrative-blueprint.core_narrative_identification.synopsis_1_paragraph | type: text -->

A brief overview of the plot from beginning to end, including major turning points.

### Narrative Title & Working Title
<!-- subsection: narrative-blueprint.core_narrative_identification.narrative_title_working_title -->

#### Formal Title
<!-- path: narrative-blueprint.core_narrative_identification.narrative_title_working_title.formal_title | type: text -->

#### Working Title
<!-- path: narrative-blueprint.core_narrative_identification.narrative_title_working_title.working_title | type: text -->

## World & Setting
<!-- section: narrative-blueprint.world_setting -->

#### Primary World/Setting Name
<!-- path: narrative-blueprint.world_setting.primary_world_setting_name | type: text -->

Link to relevant world-building documents, if applicable.

#### Key Locations & Importance
<!-- path: narrative-blueprint.world_setting.key_locations_importance | type: text -->

Link to relevant Place entries. Mention 2-3 crucial settings where significant events occur.

#### Core Lore/Supernatural/Technology Systems
<!-- path: narrative-blueprint.world_setting.core_lore_magic_technology_systems | type: text -->

Link to relevant Lore/Magic/Technology templates. Briefly describe the fundamental rules or unique elements that shape the world.

#### Dominant Atmosphere/Tone of the World
<!-- path: narrative-blueprint.world_setting.dominant_atmosphere_tone_of_the_world | type: text -->

Examples:

- Hopeful
- Grim
- Wondrous
- Oppressive
- Mysterious
- Vibrant

## Characters
<!-- section: narrative-blueprint.characters -->

### Protagonist
<!-- subsection: narrative-blueprint.characters.protagonists -->

#### Name
<!-- path: narrative-blueprint.characters.protagonists.name | type: text -->

Person.

#### Core Motivation
<!-- path: narrative-blueprint.characters.protagonists.core_motivation | type: text -->

#### Primary Internal Conflict
<!-- path: narrative-blueprint.characters.protagonists.primary_internal_conflict | type: text -->

#### Primary External Conflict
<!-- path: narrative-blueprint.characters.protagonists.primary_external_conflict | type: text -->

#### Arc Summary
<!-- path: narrative-blueprint.characters.protagonists.arc_summary | type: text -->

How they change over the course of the story.

### Antagonist(s)
<!-- subsection: narrative-blueprint.characters.antagonists_if_applicable -->

#### Name
<!-- path: narrative-blueprint.characters.antagonists_if_applicable.name_2 | type: text -->

Person.

#### Core Motivation
<!-- path: narrative-blueprint.characters.antagonists_if_applicable.core_motivation_2 | type: text -->

#### Relationship to Protagonist
<!-- path: narrative-blueprint.characters.antagonists_if_applicable.relationship_to_protagonist | type: text -->

#### Impact on Plot
<!-- path: narrative-blueprint.characters.antagonists_if_applicable.impact_on_plot | type: text -->

### Major Supporting Characters
<!-- subsection: narrative-blueprint.characters.major_supporting_characters -->

#### Name
<!-- path: narrative-blueprint.characters.major_supporting_characters.name_3 | type: text -->

Person (Role, relationship to protagonist, key traits).

#### Name
<!-- path: narrative-blueprint.characters.major_supporting_characters.name_4 | type: text -->

Person (Role, relationship to protagonist, key traits).

## Plot Structure & Key Events
<!-- section: narrative-blueprint.plot_structure_key_events -->

#### Inciting Incident
<!-- path: narrative-blueprint.plot_structure_key_events.inciting_incident | type: text -->

What event kicks off the main plot?

Examples:

- A mysterious discovery
- A sudden threat
- A call to adventure

#### Rising Action
<!-- path: narrative-blueprint.plot_structure_key_events.rising_action | type: list -->

List 3-5 major plot points or escalating conflicts that build tension.

#### 2. 3. C. Climax
<!-- path: narrative-blueprint.plot_structure_key_events.2_3_c_climax | type: text -->

The point of highest tension and confrontation.

Questions:

- What is the ultimate turning point?

#### Falling Action
<!-- path: narrative-blueprint.plot_structure_key_events.falling_action | type: list -->

List 1-2 events that occur immediately after the climax, addressing its direct consequences.

#### Resolution
<!-- path: narrative-blueprint.plot_structure_key_events.resolution | type: text -->

Questions:

- How are the major conflicts resolved?
- What is the final state of the characters and world?

## Themes & Messages
<!-- section: narrative-blueprint.themes_messages -->

#### Core Themes
<!-- path: narrative-blueprint.themes_messages.core_themes | type: text -->

Examples:

- Love
- Loss
- Power
- Sacrifice
- Identity
- Redemption
- Corruption
- Fate vs. free will
- Justice

#### Intended Message or Question for the Audience
<!-- path: narrative-blueprint.themes_messages.intended_message_or_question_for_the | type: text -->

Questions:

- What underlying message do you want to convey, or what question do you want to leave your audience pondering?

### Mature Themes
<!-- subsection: narrative-blueprint.themes_messages.mature_themes_if_applicable_and | flag: shadow -->

How does the narrative engage with topics such as

#### Violence & Conflict
<!-- path: narrative-blueprint.themes_messages.mature_themes_if_applicable_and.violence_conflict | type: text -->

Examples:

- Depictions of war
- Specific acts of violence
- Psychological impact of conflict
- Moral ambiguities of combat

#### Sexuality & Relationships
<!-- path: narrative-blueprint.themes_messages.mature_themes_if_applicable_and.sexuality_relationships | type: text -->

Examples:

- Exploration of intimacy
- Non-consensual acts
- Forbidden desires
- Complex power dynamics in relationships

#### Social Injustice & Oppression
<!-- path: narrative-blueprint.themes_messages.mature_themes_if_applicable_and.social_injustice_oppression | type: text -->

Examples:

- Systemic discrimination
- Slavery
- Political corruption
- The struggles of marginalized groups

#### Psychological/Existential Horror
<!-- path: narrative-blueprint.themes_messages.mature_themes_if_applicable_and.psychological_existential_horror | type: text -->

Examples:

- Madness
- Existential dread
- Trauma
- Moral decay
- Loss of humanity

#### Substance Use/Addiction
<!-- path: narrative-blueprint.themes_messages.mature_themes_if_applicable_and.substance_use_addiction | type: text -->

Examples:

- The consequences of addiction
- Illicit trades
- Societal impact

#### Death & Morality
<!-- path: narrative-blueprint.themes_messages.mature_themes_if_applicable_and.death_morality | type: text -->

Examples:

- Portrayal of death
- Suicide
- Assisted dying
- Ethical dilemmas around life and death

## Narrative Style & Voice
<!-- section: narrative-blueprint.narrative_style_voice -->

#### Point of View
<!-- path: narrative-blueprint.narrative_style_voice.point_of_view | type: text -->

Examples:

- First-person
- Third-person limited
- Third-person omniscient
- Alternating POVs

#### Narrative Voice
<!-- path: narrative-blueprint.narrative_style_voice.narrative_voice | type: text -->

Examples:

- Formal
- Informal
- Poetic
- Gritty
- Humorous
- Detached
- Intimate

#### Pacing
<!-- path: narrative-blueprint.narrative_style_voice.pacing | type: text -->

Examples:

- Fast-paced
- Slow-burn
- Episodic
- Cinematic

#### Key Narrative Techniques
<!-- path: narrative-blueprint.narrative_style_voice.key_narrative_techniques | type: list -->

Examples:

- Flashbacks
- Foreshadowing
- Unreliable narration
- Epistolary elements
- Dream sequences

## Outline / Scene Breakdown
<!-- section: narrative-blueprint.outline_scene_breakdown -->

#### Outline / Scene Breakdown
<!-- path: narrative-blueprint.outline_scene_breakdown.outline_scene_breakdown | type: text -->

Questions:

- Consider breaking down your plot into smaller scenes or chapters, detailing key actions and character beats.
- This section can be a separate document or a high-level list here.

## Research & Resources
<!-- section: narrative-blueprint.research_resources -->

#### Key Research Areas
<!-- path: narrative-blueprint.research_resources.key_research_areas | type: list -->

Examples:

- Historical periods
- Scientific concepts
- Cultural practices
- Psychological conditions

#### Inspirational Works / Media
<!-- path: narrative-blueprint.research_resources.inspirational_works_media | type: text -->

Other stories, films, games, or art that influence your narrative.

#### Supporting Documents
<!-- path: narrative-blueprint.research_resources.supporting_documents | type: text -->

Link to character sheets, detailed world-building notes, scene breakdowns, etc., if applicable, using.

## Development Notes & Future Plans
<!-- section: narrative-blueprint.development_notes_future_plans -->

#### Remaining Questions / Areas for Development
<!-- path: narrative-blueprint.development_notes_future_plans.remaining_questions_areas_for | type: text -->

Questions:

- What aspects of the narrative still need further exploration or refinement?

#### Potential Spin-offs or Sequels
<!-- path: narrative-blueprint.development_notes_future_plans.potential_spin_offs_or_sequels | type: text -->

Questions:

- Are there ideas for expanding this narrative into a series or related stories?

#### Challenges & Solutions
<!-- path: narrative-blueprint.development_notes_future_plans.challenges_solutions | type: text -->

Questions:

- What difficulties might arise during creation, and how do you plan to address them?

## Visual Inspiration
<!-- section: narrative-blueprint.visual_inspiration -->

# Character Arc
<!-- id: character-arc | category: Narrative & Writing | kind: template | sig: ARC | sig_status: source | origin: source | domains: fiction, memoir, any -->

*Display name: The Soulforger's Anvil: A Character Arc Codex*

Tracks a character's internal change across a story: starting state, catalyst, key stages and end state.

## The Lie vs. The Truth
<!-- section: character-arc.the_lie_vs_the_truth -->

#### The Lie
<!-- path: character-arc.the_lie_vs_the_truth.the_lie | type: text -->

This lie dictates their flawed behavior.

Questions:

- What core misconception does the character believe about themselves, others, or the world at the beginning of the story?

#### The Truth
<!-- path: character-arc.the_lie_vs_the_truth.the_truth | type: text -->

Questions:

- What is the fundamental truth they must learn to overcome their flaw and achieve their inner need?

## The Want vs. The Need
<!-- section: character-arc.the_want_vs_the_need -->

#### The External Want
<!-- path: character-arc.the_want_vs_the_need.the_external_want | type: text -->

Questions:

- What is the character's external, conscious goal?

Examples:

- I want to find the treasure

#### The Internal Need
<!-- path: character-arc.the_want_vs_the_need.the_internal_need | type: text -->

The plot is driven by the pursuit of the want, but the character arc is fulfilled by achieving the need.

Questions:

- What is their internal, subconscious requirement for growth and fulfillment?

Examples:

- I need to learn to trust others

## The Arc Trajectory
<!-- section: character-arc.the_arc_trajectory -->

Define the type of character arc.

#### Positive Arc
<!-- path: character-arc.the_arc_trajectory.positive_arc | type: text -->

The character overcomes their flaw, learns the truth, and becomes a better version of themself.

#### Negative Arc
<!-- path: character-arc.the_arc_trajectory.negative_arc | type: text -->

The character fails to overcome their flaw, embraces their lie, and ends up worse than they began.

#### Flat Arc
<!-- path: character-arc.the_arc_trajectory.flat_arc | type: text -->

The character already knows the truth and does not change internally; instead, their steadfastness changes the world around them.

## Key Transformative Moments
<!-- section: character-arc.key_transformative_moments -->

A worksheet to map the major plot points of the chosen narrative structure  to specific moments of internal change, challenge, and revelation for the character.

#### The Inciting Incident
<!-- path: character-arc.key_transformative_moments.the_inciting_incident | type: text -->

Questions:

- How does the initial plot event challenge the character's Lie?

#### The Midpoint
<!-- path: character-arc.key_transformative_moments.the_midpoint | type: text -->

Questions:

- What revelation or event forces the character to confront their Lie and start actively seeking the Truth?

#### The Dark Night of the Soul
<!-- path: character-arc.key_transformative_moments.the_dark_night_of_the_soul | type: text -->

Questions:

- How is the character's Lie proven utterly false, leaving them at their lowest point before they can fully embrace the Truth?

#### The Climax
<!-- path: character-arc.key_transformative_moments.the_climax | type: text -->

Questions:

- How does the character demonstrate they have learned the Truth through their final, decisive actions?

## Mature Theme Integration in Character Arcs
<!-- section: character-arc.mature_theme_integration_in_character | flag: shadow -->

#### Arcs of Trauma
<!-- path: character-arc.mature_theme_integration_in_character.arcs_of_trauma | type: text -->

Questions:

- How does past trauma (physical, psychological, sexual) define the character's Lie?
- Is their arc about healing, succumbing to their trauma, or weaponizing it?

#### Arcs of Corruption
<!-- path: character-arc.mature_theme_integration_in_character.arcs_of_corruption | type: text -->

Questions:

- In a Negative Arc, what temptations, forbidden desires, or moral compromises lead the character down their path of decay?
- Is their Want inherently corrupting?

#### Arcs of Addiction
<!-- path: character-arc.mature_theme_integration_in_character.arcs_of_addiction | type: text -->

Questions:

- Is the character's central flaw an addiction to a substance, to power, to a specific sensation?
- How does their journey reflect the cycle of addiction and the potential for recovery or ruin?

#### Arcs of Redemption
<!-- path: character-arc.mature_theme_integration_in_character.arcs_of_redemption | type: text -->

Questions:

- For a character starting from a dark place, what is the terrible truth they must accept about themselves?
- What difficult, painful actions are required for them to find redemption?

## Media
<!-- block: media -->

- a flowchart or diagram illustrating the different arc trajectories

# World Evolution Ledger
<!-- id: world-evolution | category: Narrative & Writing | kind: template | sig: EVO | sig_status: catalog | origin: source | domains: fiction, games -->

*Display name: The Chronicle of Ages: A World Evolution Ledger*

Logs the long-term consequences of significant actions and events so a setting's history stays continuous.

## Era Tracking
<!-- section: world-evolution.era_tracking -->

#### Defining the Ages
<!-- path: world-evolution.era_tracking.defining_the_ages | type: text -->

A master timeline to define and describe the world's major historical ages. This provides a high-level context for all other changes.

Examples:

- An age of collapse
- The Imperial Era
- The Post-Cataclysmic Age

## Event Impact Log
<!-- section: world-evolution.event_impact_log -->

This framework directly links to the existing "Events" template. For each major event recorded, this log will prompt you to consider and document the long-term consequences across multiple domains

#### Geopolitics
<!-- path: world-evolution.event_impact_log.geopolitics | type: text -->

Questions:

- How did the event alter borders, topple or create governments (linking to the Governance template), and shift the balance of power between different groups (linking to the Factions template)?

#### Economy
<!-- path: world-evolution.event_impact_log.economy | type: text -->

Did it open or close major trade routes (linking to the.

Questions:

- Did the event lead to a boom or a depression?
- Were new resources discovered or vital ones lost?
- Macro-Economic Framework)?

#### Society & Culture
<!-- path: world-evolution.event_impact_log.society_culture | type: text -->

Did it change the relationship between different species (linking to the.

Questions:

- Did the event cause major migrations or demographic shifts?
- Did it forge a new cultural identity or create deep-seated societal trauma?
- Culture and Race templates)?

#### Environment
<!-- path: world-evolution.event_impact_log.environment | type: text -->

Questions:

- Did the event leave lasting physical scars on the landscape, such as ruined cities, blighted lands, or magically altered terrain (linking to the Ecosystems and Regions templates)?

#### Technology & Supernatural
<!-- path: world-evolution.event_impact_log.technology_magic | type: text -->

Did the pressures of the event spur new innovations or the rediscovery of lost arts (linking to the.

Questions:

- Was knowledge lost or gained as a result of the event?
- Technology and Magic Systems templates)?

## TTRPG Campaign Log
<!-- section: world-evolution.ttrpg_campaign_log -->

A specialized version of the Impact Log for tracking the consequences of player character actions, ensuring their choices have meaningful and lasting effects on the world.

#### Player Actions
<!-- path: world-evolution.ttrpg_campaign_log.player_actions | type: text -->

Record the significant decisions and actions made by the players during an adventure or campaign arc.

#### Immediate Consequences
<!-- path: world-evolution.ttrpg_campaign_log.immediate_consequences | type: text -->

Note the direct results of their actions.

Examples:

- The players killed the local ruler

#### Ripple Effects
<!-- path: world-evolution.ttrpg_campaign_log.ripple_effects | type: text -->

Use the prompts from the Event Impact Log to brainstorm and record the secondary and tertiary consequences of their actions over time.

Examples:

- A power vacuum in a named town leads to a bloody succession crisis
- Trade along the main royal road is disrupted
- The common folk, fearing instability, begin hoarding food

# Narrative Structure
<!-- id: narrative-structure | category: Narrative & Writing | kind: template | sig: NST | sig_status: proposed | origin: source | domains: fiction, memoir -->

*Display name: The Storyforger's Compass: A Narrative Structure Codex*

Reference descriptions of common story structures (three-act, five-act, hero's journey and others) for planning a narrative.

## The Three-Act Structure
<!-- section: narrative-structure.the_three_act_structure -->

A universally recognized model that divides a story into a clear beginning, middle, and end.

### Act I
<!-- subsection: narrative-structure.the_three_act_structure.act_i -->

The Setup (The First ~25%).

#### The Ordinary World
<!-- path: narrative-structure.the_three_act_structure.act_i.the_ordinary_world | type: text -->

Introduces the protagonist and their status quo.

#### The Inciting Incident
<!-- path: narrative-structure.the_three_act_structure.act_i.the_inciting_incident | type: text -->

The event that disrupts the ordinary and establishes the central conflict.

#### The First Plot Point
<!-- path: narrative-structure.the_three_act_structure.act_i.the_first_plot_point | type: text -->

The moment the hero commits to the journey, launching the main action.

### Act II
<!-- subsection: narrative-structure.the_three_act_structure.act_ii -->

The Confrontation (The Middle ~50%).

#### Rising Action
<!-- path: narrative-structure.the_three_act_structure.act_ii.rising_action | type: text -->

The protagonist faces escalating obstacles and the stakes are raised.

#### The Midpoint
<!-- path: narrative-structure.the_three_act_structure.act_ii.the_midpoint | type: text -->

A crucial revelation or reversal that shifts the hero from reactive to proactive.

#### The Second Plot Point / Dark Night of the Soul
<!-- path: narrative-structure.the_three_act_structure.act_ii.the_second_plot_point_dark_night_of_the_soul | type: text -->

All seems lost; the hero faces their lowest point.

### Act III
<!-- subsection: narrative-structure.the_three_act_structure.act_iii -->

The Resolution (The Final ~25%).

#### Pre-Climax
<!-- path: narrative-structure.the_three_act_structure.act_iii.pre_climax | type: text -->

The final build-up to the story's peak.

#### The Climax
<!-- path: narrative-structure.the_three_act_structure.act_iii.the_climax | type: text -->

The ultimate confrontation where the central conflict is resolved.

#### The Denouement / Resolution
<!-- path: narrative-structure.the_three_act_structure.act_iii.the_denouement_resolution | type: text -->

The aftermath, showing the new status quo.

## The Five-Act Structure
<!-- section: narrative-structure.the_five_act_structure -->

Ideal for complex plots with rising and falling fortunes, often culminating in a tragic conclusion.

#### Act I
<!-- path: narrative-structure.the_five_act_structure.act_i_2 | type: text -->

Exposition: Introduce the characters, setting, and the seeds of the central conflict.

#### Act II
<!-- path: narrative-structure.the_five_act_structure.act_ii_2 | type: text -->

Rising Action: The conflict begins in earnest, complications arise, and the protagonist commits to a course of action.

#### Act III
<!-- path: narrative-structure.the_five_act_structure.act_iii_2 | type: text -->

The Climax: The peak of the story; a major turning point where the protagonist's fortunes irrevocably change, for better or for worse.

#### Act IV
<!-- path: narrative-structure.the_five_act_structure.act_iv | type: text -->

Falling Action: The consequences of the climax unfold. For a tragedy, the hero's control unravels and the forces of opposition rally.

#### Act V
<!-- path: narrative-structure.the_five_act_structure.act_v | type: text -->

Dénouement / Catastrophe: The final resolution. In a tragedy, this is the final, often fatal, outcome for the hero, where their flaws lead to their ultimate ruin.

## The Seven-Point Story Structure
<!-- section: narrative-structure.the_seven_point_story_structure -->

A goal-oriented framework that focuses on key reversals and applying pressure, excellent for thrillers and fast-paced adventures.

#### The Hook
<!-- path: narrative-structure.the_seven_point_story_structure.the_hook | type: text -->

The character's starting point and ordinary world.

#### Plot Point 1
<!-- path: narrative-structure.the_seven_point_story_structure.plot_point_1 | type: text -->

An event that pushes the character into the story's true conflict.

#### Pinch Point 1
<!-- path: narrative-structure.the_seven_point_story_structure.pinch_point_1 | type: text -->

Pressure is applied, revealing the nature and power of the antagonistic force.

#### The Midpoint
<!-- path: narrative-structure.the_seven_point_story_structure.the_midpoint_2 | type: text -->

The character shifts from reacting to the conflict to actively taking control of the narrative.

#### Pinch Point 2
<!-- path: narrative-structure.the_seven_point_story_structure.pinch_point_2 | type: text -->

More pressure is applied. The stakes are raised, and the hero is at their lowest point, often suffering a major setback.

#### Plot Point 2
<!-- path: narrative-structure.the_seven_point_story_structure.plot_point_2 | type: text -->

The hero discovers the final piece of information, a hidden strength, or a unique opportunity they need to face the antagonist.

#### The Resolution
<!-- path: narrative-structure.the_seven_point_story_structure.the_resolution | type: text -->

The hero confronts the antagonist and resolves the conflict.

## The Hero's Journey
<!-- section: narrative-structure.the_heros_journey -->

A 12-stage archetypal structure, ideal for grand tales of personal transformation.

#### Act I
<!-- path: narrative-structure.the_heros_journey.act_i_3 | type: text -->

Departure: The Ordinary World, The Call to Adventure, Refusal of the Call, Meeting the Mentor, Crossing the First Threshold.

#### Act II
<!-- path: narrative-structure.the_heros_journey.act_ii_3 | type: text -->

Initiation: Tests, Allies, and Enemies; Approach to the Inmost Cave; The Ordeal (the central crisis); Reward (Seizing the Sword).

#### Act III
<!-- path: narrative-structure.the_heros_journey.act_iii_3 | type: text -->

The Return: The Road Back, The Resurrection (the final climax), Return with the Elixir.

## Mature Theme Integration Within Narrative Structure
<!-- section: narrative-structure.mature_theme_integration_within | flag: shadow -->

These frameworks are the bones; the darkness is the marrow. Use these pressure points to explore more complex themes.

#### The Corrupted Hook
<!-- path: narrative-structure.mature_theme_integration_within.the_corrupted_hook | type: text -->

Questions:

- How can the Inciting Incident or Call to Adventure be an act of violence, a moral transgression, or a coercion that immediately immerses the protagonist in a morally grey world?

#### The Agonizing Midpoint
<!-- path: narrative-structure.mature_theme_integration_within.the_agonizing_midpoint | type: text -->

Use the Midpoint not just as a plot reversal, but as a moment of profound psychological trauma, a horrific choice, or a revelation that shatters the hero's worldview and innocence.

#### The Pyrrhic Victory
<!-- path: narrative-structure.mature_theme_integration_within.the_pyrrhic_victory | type: text -->

Frame the Climax or Resolution so that victory comes at a terrible cost. The hero may win, but lose their soul, their loved ones, or their sanity in the process. The "Elixir" they bring back might be a poison.

#### The Villain's Journey
<!-- path: narrative-structure.mature_theme_integration_within.the_villains_journey | type: text -->

Apply these structures to an antagonist. Frame their story as a tragic fall, where their Inciting Incident was a genuine injustice, and their "victory" is the damnation of their own soul.

## Forging Your Saga
<!-- section: narrative-structure.forging_your_saga -->

#### Choose Your Framework
<!-- path: narrative-structure.forging_your_saga.choose_your_framework | type: text -->

Select the structure that best fits the tone and pacing of your intended story.

#### Identify Your Core Conflict
<!-- path: narrative-structure.forging_your_saga.identify_your_core_conflict | type: text -->

Questions:

- What is the central struggle of your story?

#### Map Your Plot Points
<!-- path: narrative-structure.forging_your_saga.map_your_plot_points | type: text -->

Questions:

- Using your chosen structure, identify the key moments: What is your Inciting Incident?
- Your Midpoint?
- Your Climax?

#### Integrate Your World
<!-- path: narrative-structure.forging_your_saga.integrate_your_world | type: text -->

Questions:

- How do your established locations, factions, and lore serve as the setting and catalysts for each stage of the journey?
- Where is the "Ordinary World"?
- What faction represents the "Enemies"?
- What crucial piece of lore is revealed at the "Midpoint"?

## Media
<!-- block: media -->

- a flowchart or diagram illustrating the different narrative structures

# Chapter Plan
<!-- id: chapter-plan | category: Narrative & Writing | kind: template | sig: CHP | sig_status: catalog | origin: source | domains: fiction, memoir, research -->

*Display name: Chapter Planning Template*

Outlines a single chapter: purpose, point of view, events, character development, pacing and links to the wider story.

## Chapter Identification
<!-- section: chapter-plan.chapter_identification -->

#### Chapter Number
<!-- path: chapter-plan.chapter_identification.chapter_number | type: text -->

#### Chapter Title
<!-- path: chapter-plan.chapter_identification.chapter_title | type: text -->

#### Working Title (Optional)
<!-- path: chapter-plan.chapter_identification.working_title_optional | type: text -->

#### Target Page/Word Count
<!-- path: chapter-plan.chapter_identification.target_page_word_count | type: text -->

#### Date Planned
<!-- path: chapter-plan.chapter_identification.date_planned | type: text -->

#### Planner
<!-- path: chapter-plan.chapter_identification.planner | type: text -->

## Chapter Summary
<!-- section: chapter-plan.chapter_summary -->

#### Brief Synopsis
<!-- path: chapter-plan.chapter_summary.brief_synopsis | type: text -->

1-3 sentences outlining the main events and purpose of the chapter.

#### Chapter Goal
<!-- path: chapter-plan.chapter_summary.chapter_goal | type: text -->

Questions:

- What do you aim to achieve with this chapter?

Examples:

- Introduce a new character
- Reveal a secret
- Build tension
- Resolve a conflict
- Advance the plot

#### Emotional Arc
<!-- path: chapter-plan.chapter_summary.emotional_arc | type: text -->

Questions:

- What emotions should the reader feel at the beginning, middle, and end of the chapter?

## Plot & Pacing
<!-- section: chapter-plan.plot_pacing -->

#### Key Plot Points/Events
<!-- path: chapter-plan.plot_pacing.key_plot_points_events | type: list -->

#### Event 1
<!-- path: chapter-plan.plot_pacing.event_1 | type: text -->

#### Event 2
<!-- path: chapter-plan.plot_pacing.event_2 | type: text -->

#### Event 3
<!-- path: chapter-plan.plot_pacing.event_3 | type: text -->

#### Pacing
<!-- path: chapter-plan.plot_pacing.pacing | type: text -->

Fast, moderate, slow, build-up, climax, denouement.

#### Conflict(s) Introduced/Advanced/Resolved
<!-- path: chapter-plan.plot_pacing.conflicts_introduced_advanced_resolved | type: text -->

#### Tension/Stakes
<!-- path: chapter-plan.plot_pacing.tension_stakes | type: text -->

Questions:

- How is tension built or heightened?
- What is at risk for the characters?

## Character Development
<!-- section: chapter-plan.character_development -->

#### Main POV Character(s)
<!-- path: chapter-plan.character_development.main_pov_characters | type: text -->

#### Key Characters Appearing
<!-- path: chapter-plan.character_development.key_characters_appearing | type: text -->

#### Character Arc Progress
<!-- path: chapter-plan.character_development.character_arc_progress | type: text -->

Questions:

- How do characters change, learn, or grow in this chapter?

#### Relationships Explored/Advanced
<!-- path: chapter-plan.character_development.relationships_explored_advanced | type: text -->

## Setting & Atmosphere
<!-- section: chapter-plan.setting_atmosphere -->

#### Primary Location(s)
<!-- path: chapter-plan.setting_atmosphere.primary_locations | type: text -->

#### Atmosphere/Mood
<!-- path: chapter-plan.setting_atmosphere.atmosphere_mood | type: text -->

Examples:

- Ominous
- Hopeful
- Tense
- Romantic
- Mysterious

#### Sensory Details to Include
<!-- path: chapter-plan.setting_atmosphere.sensory_details_to_include | type: text -->

Sights, sounds, smells, tastes, textures specific to the setting.

## Dialogue & Themes
<!-- section: chapter-plan.dialogue_themes -->

#### Key Dialogue Moments/Exchanges
<!-- path: chapter-plan.dialogue_themes.key_dialogue_moments_exchanges | type: list -->

#### Information Revealed Through Dialogue
<!-- path: chapter-plan.dialogue_themes.information_revealed_through_dialogue | type: text -->

#### Themes Explored/Reinforced
<!-- path: chapter-plan.dialogue_themes.themes_explored_reinforced | type: text -->

Questions:

- How does this chapter contribute to the overarching themes of your story?

## Foreshadowing & Hooks
<!-- section: chapter-plan.foreshadowing_hooks -->

#### Elements Foreshadowed
<!-- path: chapter-plan.foreshadowing_hooks.elements_foreshadowed | type: text -->

Questions:

- What future events or revelations are hinted at?

#### Cliffhanger/Hook for Next Chapter
<!-- path: chapter-plan.foreshadowing_hooks.cliffhanger_hook_for_next_chapter | type: text -->

Questions:

- How will you leave the reader wanting more?

## Connections to Other Chapters
<!-- section: chapter-plan.connections_to_other_chapters -->

#### Preceding Chapter
<!-- path: chapter-plan.connections_to_other_chapters.preceding_chapter | type: text -->

Questions:

- What events from the previous chapter lead into this one?

#### Following Chapter
<!-- path: chapter-plan.connections_to_other_chapters.following_chapter | type: text -->

Questions:

- How does this chapter set up the next one?

#### Relevant Files/Notes
<!-- path: chapter-plan.connections_to_other_chapters.relevant_files_notes | type: text -->

## Self-Correction & Notes
<!-- section: chapter-plan.self_correction_notes -->

#### Potential Challenges/Problems
<!-- path: chapter-plan.self_correction_notes.potential_challenges_problems | type: text -->

Questions:

- What difficulties might arise in writing this chapter?

#### Ideas to Explore/Experiment With
<!-- path: chapter-plan.self_correction_notes.ideas_to_explore_experiment_with | type: text -->

#### Revisions/Adjustments Made During Planning
<!-- path: chapter-plan.self_correction_notes.revisions_adjustments_made_during | type: text -->

## Related Calendar Events
<!-- section: chapter-plan.related_calendar_events -->

#### Chapter Planning Meeting
<!-- path: chapter-plan.related_calendar_events.chapter_planning_meeting | type: text -->

#### Writing Sprint Session
<!-- path: chapter-plan.related_calendar_events.writing_sprint_session | type: text -->

## Media
<!-- block: media -->

- Insert or generate a visual aid

# Scene
<!-- id: scene | category: Narrative & Writing | kind: template | sig: SCN | sig_status: source | origin: source | domains: fiction, memoir -->

Plans a single scene: setting, participants, goal, conflict, turning point and outcome.

## Scene Identification & Placement
<!-- section: scene.scene_identification_placement -->

#### Scene Name/Working Title
<!-- path: scene.scene_identification_placement.scene_name_working_title | type: text -->

A short, descriptive title.

Examples:

- The Argument in the Archives
- First Kiss by the Docks
- The Rooftop Chase

#### Chapter & Sequence
<!-- path: scene.scene_identification_placement.chapter_sequence | type: text -->

Where this scene fits.

Examples:

- Chapter 12
- Scene 4

#### Primary Link
<!-- path: scene.scene_identification_placement.primary_link | type: link -->

Link to the parent Chapter Plan template.

Links to: `chapter-plan`

#### Scene Logline
<!-- path: scene.scene_identification_placement.scene_logline | type: text -->

A one-sentence summary of the scene's core action and outcome.

Examples:

- A named character confronts his father about the hidden ledger but is disowned as a result

## Narrative Purpose
<!-- section: scene.narrative_purpose -->

#### Scene Goal
<!-- path: scene.narrative_purpose.scene_goal | type: text -->

Questions:

- What is the primary function of this scene?

Examples:

- Advance the main plot
- Reveal character backstory
- Introduce a new mystery
- Develop a romantic subplot
- Escalate the stakes

#### Thematic Resonance
<!-- path: scene.narrative_purpose.thematic_resonance | type: text -->

Questions:

- How does this scene express or challenge one of the story's core themes?

## The Actors & The Stage
<!-- section: scene.the_actors_the_stage -->

#### Point of View (POV) Character
<!-- path: scene.the_actors_the_stage.point_of_view_pov_character | type: text -->

Questions:

- Through whose eyes is the scene experienced?

#### Characters Present
<!-- path: scene.the_actors_the_stage.characters_present | type: list -->

List all active characters in the scene.

#### Setting
<!-- path: scene.the_actors_the_stage.setting | type: link -->

Link to Settlement template or Point of Interest (Landmark) template if applicable.

Questions:

- Where and when does the scene take place?

Links to: `settlement`, `point-of-interest`

#### Atmosphere & Mood
<!-- path: scene.the_actors_the_stage.atmosphere_mood | type: text -->

The intended feeling of the scene.

Examples:

- Tense
- Melancholic
- Frantic
- Hopeful
- Terrifying

## The Anatomy of Conflict
<!-- section: scene.the_anatomy_of_conflict -->

#### POV Character's Scene Goal
<!-- path: scene.the_anatomy_of_conflict.pov_characters_scene_goal | type: text -->

Be specific and tangible.

Questions:

- What does the POV character want to achieve by the end of this scene?

Examples:

- To get a confession
- To escape the guards
- To convince {character} to trust them

#### The Obstacle / Antagonistic Force
<!-- path: scene.the_anatomy_of_conflict.the_obstacle_antagonistic_force | type: text -->

This must be in direct opposition to the goal.

Questions:

- What is standing in their way?

Examples:

- The guard captain wants to arrest them
- {character} refuses to listen, believing them to be a liar

#### The Core Conflict (Stated)
<!-- path: scene.the_anatomy_of_conflict.the_core_conflict_stated | type: text -->

Clearly articulate the opposing desires.

Examples:

- He wants the truth, but she wants to protect her secret

## The Narrative Flow
<!-- section: scene.the_narrative_flow -->

#### Opening Beat
<!-- path: scene.the_narrative_flow.opening_beat | type: text -->

The first moment of the scene. The initial state of affairs before the conflict is fully engaged.

#### Mid-Scene Turn
<!-- path: scene.the_narrative_flow.mid_scene_turn | type: text -->

The point of no return. A new piece of information, a sudden action, or a critical decision that irrevocably changes the scene's dynamic.

#### Climax
<!-- path: scene.the_narrative_flow.climax | type: text -->

The peak of the conflict where the opposing forces meet directly. The goal is either won, lost, or a compromise is reached.

#### Closing Beat
<!-- path: scene.the_narrative_flow.closing_beat | type: text -->

The final image, line of dialogue, or action that resolves the scene's conflict and provides a hook into the next scene.

## The Value Shift
<!-- section: scene.the_value_shift -->

#### Opening Value
<!-- path: scene.the_value_shift.opening_value | type: text -->

The narrative or emotional state at the start of the scene.

Examples:

- Hope
- Safety
- Ignorance
- Power

#### Closing Value
<!-- path: scene.the_value_shift.closing_value | type: text -->

The state at the end of the scene. Note: A compelling scene must have a change in value. If the value is the same at the beginning and the end, the scene may not be necessary.

Examples:

- Despair
- Danger
- Knowledge
- Powerlessness

## Key Details & Inclusions
<!-- section: scene.key_details_inclusions -->

#### Key Dialogue
<!-- path: scene.key_details_inclusions.key_dialogue | type: text -->

Any specific, critical lines of dialogue that must be included.

#### Sensory Details
<!-- path: scene.key_details_inclusions.sensory_details | type: list -->

List 3-5 crucial sensory details—sights, sounds, smells—to ground the scene in its setting.

#### Symbols & Motifs
<!-- path: scene.key_details_inclusions.symbols_motifs | type: text -->

Note any recurring story symbols or motifs that appear or are referenced in this scene.

## Mature Theme Integration
<!-- section: scene.mature_theme_integration | flag: shadow -->

#### Thematic Expression
<!-- path: scene.mature_theme_integration.thematic_expression | type: text -->

Questions:

- How does this scene's conflict, dialogue, or outcome manifest the world's darker or more complex themes?

Examples:

- The character must make a morally compromising choice to achieve their goal
- The scene depicts the visceral, unglamorous reality of violence
- A character's past trauma directly influences their actions in the scene

## Post-Scene Checklist
<!-- section: scene.post_scene_checklist -->

#### Post-Scene Checklist Checklist
<!-- path: scene.post_scene_checklist.post_scene_checklist_checklist | type: checklist -->

Questions:

- Does this scene advance the plot or develop a character?
- Is there a clear goal and a direct conflict?
- Does the scene's value change from beginning to end?
- Does the scene's ending make the reader ask a question that the next scene will answer?

## Media
<!-- block: media -->

- storyboards, blocking diagrams, or inspirational art

# Theme
<!-- id: theme | category: Narrative & Writing | kind: template | sig: THM | sig_status: catalog | origin: source | domains: fiction, memoir, any -->

Defines and tracks one core theme across a narrative: statement, character embodiment, motifs and setting.

## Theme Definition & Argument
<!-- section: theme.theme_definition_argument -->

#### Core Theme (Stated)
<!-- path: theme.theme_definition_argument.core_theme_stated | type: text -->

A clear, concise statement of the central idea.

Examples:

- The corrupting nature of power
- Freedom vs. Security
- Nature's indifference to human ambition

#### Thematic Question
<!-- path: theme.theme_definition_argument.thematic_question | type: text -->

Rephrase the theme as the central dramatic question the story will explore.

Examples:

- Is it possible to wield great power without becoming a monster?
- Is a life without risk truly worth living?

#### Thematic Premise (The Story's Answer)
<!-- path: theme.theme_definition_argument.thematic_premise_the_storys_answer | type: text -->

This can be a single, powerful sentence.

Questions:

- What is the ultimate answer your narrative provides to the thematic question?

Examples:

- True freedom requires embracing chaos
- Power doesn't corrupt, it reveals

## Expression Through Character Arcs
<!-- section: theme.expression_through_character_arcs -->

This section tracks how major characters embody, challenge, or are transformed by the theme.

#### Character
<!-- path: theme.expression_through_character_arcs.character | type: link -->

Link to the Character Arc template.

Links to: `character-arc`

#### Role in Thematic Argument
<!-- path: theme.expression_through_character_arcs.role_in_thematic_argument | type: text -->

Questions:

- How does this character's journey relate to the theme?

Examples:

- Protagonist: Proves the premise
- Antagonist: Embodies the antithesis of the premise
- Supporting Character: Shows the tragic cost of failing to understand the theme

#### Key Thematic Moments
<!-- path: theme.expression_through_character_arcs.key_thematic_moments | type: list -->

List 2-3 key scenes or decisions where this character's actions directly engage with the thematic question.

#### Character
<!-- path: theme.expression_through_character_arcs.character_2 | type: link -->

Link to the Character Arc template.

Links to: `character-arc`

#### Role in Thematic Argument
<!-- path: theme.expression_through_character_arcs.role_in_thematic_argument_2 | type: text -->

.

#### Key Thematic Moments
<!-- path: theme.expression_through_character_arcs.key_thematic_moments_2 | type: list -->

.

## Expression Through Plot Structure
<!-- section: theme.expression_through_plot_structure -->

This section tracks how the plot is used to develop and resolve the thematic argument over the course of the story.

#### Act I (Thesis - The Introduction)
<!-- path: theme.expression_through_plot_structure.act_i_thesis_the_introduction | type: text -->

Questions:

- How are the thematic question and its stakes introduced?
- What is the "normal world" in relation to the theme?

#### Act II (Antithesis - The Complication)
<!-- path: theme.expression_through_plot_structure.act_ii_antithesis_the_complication | type: text -->

This is where the argument is tested.

Questions:

- How is the initial understanding of the theme challenged?
- How do characters grapple with the thematic question through escalating trials and failures?

#### Act III (Synthesis - The Conclusion)
<!-- path: theme.expression_through_plot_structure.act_iii_synthesis_the_conclusion | type: text -->

Questions:

- How is the thematic question answered through the climax and resolution?
- How does the story's outcome prove the thematic premise?

## Expression Through Symbols & Motifs
<!-- section: theme.expression_through_symbols_motifs -->

This section tracks recurring images and ideas that give the theme a physical or sensory presence.

#### Symbol/Motif
<!-- path: theme.expression_through_symbols_motifs.symbol_motif | type: text -->

A concrete, recurring element.

Examples:

- A broken crown
- A wilting flower
- The sound of a ticking clock

#### Thematic Meaning
<!-- path: theme.expression_through_symbols_motifs.thematic_meaning | type: text -->

Questions:

- What does it represent in relation to the theme?

Examples:

- The broken crown represents the failure and fragility of power

#### Key Appearances & Evolution
<!-- path: theme.expression_through_symbols_motifs.key_appearances_evolution | type: list -->

List key scenes where it appears.

Questions:

- Does its meaning change over the course of the story?

## Expression Through Setting & World
<!-- section: theme.expression_through_setting_world -->

This section tracks how the story's environment itself reinforces the theme.

#### Setting Element
<!-- path: theme.expression_through_setting_world.setting_element | type: link -->

Link to the Settlement template.

Links to: `settlement`

#### Thematic Resonance
<!-- path: theme.expression_through_setting_world.thematic_resonance | type: text -->

Questions:

- How does this setting's description, history, or atmosphere reflect the core theme?

Examples:

- The opulent, decaying palace mirrors the moral rot of the royal family, reinforcing the theme of power's corruption

## Mature Theme Integration & Nuance
<!-- section: theme.mature_theme_integration_nuance | flag: shadow -->

#### The Counter-Argument
<!-- path: theme.mature_theme_integration_nuance.the_counter_argument | type: text -->

A strong theme is a debate, not a lecture.

Questions:

- How does the story present a compelling, intelligent argument against your thematic premise?

Examples:

- If the theme is 'freedom is worth any price,' the antagonist should make a very compelling case for the safety and prosperity that their tyranny provides

#### Dark & Complex Expressions
<!-- path: theme.mature_theme_integration_nuance.dark_complex_expressions | type: text -->

Questions:

- How is the theme explored through morally ambiguous actions, violence, or psychological trauma?

Examples:

- A 'good' character uses their power for a brutal act they believe is necessary, showing how even noble intentions can be corrupted

# Editing Checklist
<!-- id: editing-checklist | category: Narrative & Writing | kind: checklist | sig: EDC | sig_status: proposed | origin: source | domains: any -->

*Display name: Editors checklist*

A multi-pass editing checklist covering structure, scenes, prose and proofreading.

## Pass 1: The Developmental Edit
<!-- section: editing-checklist.pass_1_the_developmental_edit -->

Focus on the big picture: the story's core structure, characters, and themes. Do not fix typos or rephrase sentences here.

### Plot & Pacing Checklist
<!-- subsection: editing-checklist.pass_1_the_developmental_edit.plot_pacing_checklist -->

#### Plot & Pacing Checklist Checklist
<!-- path: editing-checklist.pass_1_the_developmental_edit.plot_pacing_checklist.plot_pacing_checklist_checklist | type: checklist -->

Questions:

- Does the beginning effectively hook the reader and establish the stakes?
- Is the central conflict clear and compelling?
- Are there any major plot holes or logical inconsistencies?
- Is the pacing effective? Are there sections that drag or feel rushed?
- Does the climax resolve the central conflict in a satisfying way?
- Does the ending feel earned and provide a sense of closure?
- Character Arc Checklist (Reference Character Arc Template)
- Is the protagonist's motivation clear and consistent?
- Is their character arc believable and complete?
- Is the antagonist a worthy and compelling opponent for the protagonist?
- Do supporting characters have distinct personalities and serve a purpose in the story?

### Theme Checklist
<!-- subsection: editing-checklist.pass_1_the_developmental_edit.theme_checklist_reference_thematic -->

#### Theme Checklist Checklist
<!-- path: editing-checklist.pass_1_the_developmental_edit.theme_checklist_reference_thematic.theme_checklist_checklist | type: checklist -->

Questions:

- Is the story's central theme clear?
- Does the plot and character development consistently support and explore this theme?
- Does the story's resolution successfully "answer" the thematic question?

## Pass 2: The Scene Edit
<!-- section: editing-checklist.pass_2_the_scene_edit -->

Zoom in to the scene level. Read through the manuscript one scene at a time and ask these questions. Scene-by-Scene Checklist (Reference Scene template draft)

#### Pass 2: The Scene Edit Checklist
<!-- path: editing-checklist.pass_2_the_scene_edit.pass_2_the_scene_edit_checklist | type: checklist -->

Questions:

- Does this scene have a clear purpose (advance plot or develop character)?
- Is there a clear conflict, even a minor one?
- Does the scene's emotional or narrative value change from beginning to end?
- Can this scene be cut, condensed, or combined with another scene without losing anything important?
- Does the scene's ending effectively hook into the next one?

## Pass 3: The Line Edit
<!-- section: editing-checklist.pass_3_the_line_edit -->

Focus on the prose itself—the rhythm and flow of your sentences and paragraphs.

### Prose & Voice Checklist
<!-- subsection: editing-checklist.pass_3_the_line_edit.prose_voice_checklist -->

#### Prose & Voice Checklist Checklist
<!-- path: editing-checklist.pass_3_the_line_edit.prose_voice_checklist.prose_voice_checklist_checklist | type: checklist -->

Questions:

- Is the narrative voice consistent and engaging?
- Are there repetitive sentence structures or overused words ("just," "suddenly," "began to")?
- Is the dialogue distinct for each character and does it reveal character/advance plot?
- Are there opportunities to strengthen verbs and reduce adverbs?
- Are you "showing" more than "telling"? Check for passages that explain emotions or events rather than depicting them through action and sensory detail.

## Pass 4: The Proofread
<!-- section: editing-checklist.pass_4_the_proofread -->

This is the final pass. Read slowly, ideally aloud, to catch mechanical errors.

### Mechanical Checklist
<!-- subsection: editing-checklist.pass_4_the_proofread.mechanical_checklist -->

#### Mechanical Checklist Checklist
<!-- path: editing-checklist.pass_4_the_proofread.mechanical_checklist.mechanical_checklist_checklist | type: checklist -->

Questions:

- Run a spell check, then manually read for typos the software missed (e.g., "their" vs. "there").
- Check for grammatical errors (e.g., subject-verb agreement, consistent tense).
- Check for punctuation errors (e.g., comma splices, incorrect apostrophe use).
- Check for formatting inconsistencies (e.g., chapter headings, scene breaks).

# Person
<!-- id: person | category: General Purpose | kind: template | sig: PER | sig_status: proposed | version: 1.0 | origin: new | domains: memoir, biography, real-world, research, organization -->

Records a real person for memoir, biography, research or organizational knowledge: identity, life events, relationships and sources.

## Identity
<!-- section: person.identity -->

#### Full Name
<!-- path: person.identity.full_name | type: text -->

The person's name as it should be recorded, with other names they are known by.

Questions:

- What name do they use day to day?
- Have they changed their name, and why?

Examples:

- Maria Lopez (née Ortiz)
- Dr. K. Okafor
- 'Grandpa Joe'

#### Role / Relation to Subject
<!-- path: person.identity.role_relation_to_subject | type: text -->

Why this person matters to the project.

Questions:

- How are they connected to the author or main subject?

Examples:

- Author's grandmother
- Founding engineer of the company
- Interviewee for a local history project

#### Life Dates
<!-- path: person.identity.life_dates | type: text -->

Birth date, death date or approximate era; mark uncertainty explicitly.

Questions:

- Which dates are confirmed and which are estimates?

Examples:

- b. 1948, d. 2019
- born c. 1890s
- living

#### Places
<!-- path: person.identity.places | type: list -->

Places of birth, residence and work over time.

Questions:

- Where did they spend the most formative years?

Examples:

- Grew up in a farming town, moved to the city at 18
- Lived abroad 2005-2012

#### Occupation(s)
<!-- path: person.identity.occupation_s | type: list -->

Work, roles and positions held.

Questions:

- What did they do for a living, and did it change?

Examples:

- Nurse
- Ship's machinist
- Open-source maintainer

## Life Story
<!-- section: person.life_story -->

#### Key Events
<!-- path: person.life_story.key_events | type: list -->

Major events in chronological order. Link to Event entries where they exist.

Questions:

- Which three events most shaped them?
- What turning points changed their direction?

Examples:

- Emigrated after a factory closure
- Won a scholarship
- Survived a serious illness

Links to: `event`

#### Character & Values
<!-- path: person.life_story.character_values | type: text -->

How the person is remembered or described; distinguish first-hand observation from report.

Questions:

- What did they care about most?
- How would different people describe them differently?

Examples:

- Patient, stubborn, quietly funny
- Driven by fairness

#### Accomplishments & Failures
<!-- path: person.life_story.accomplishments_failures | type: text -->

What they achieved and what did not work out.

Questions:

- What are they proudest of?
- What do they regret?

#### Open Questions
<!-- path: person.life_story.open_questions | type: text -->

What is still unknown or disputed about this person.

Questions:

- What do sources disagree about?
- What would you ask them if you could?

## Connections & Sources
<!-- section: person.connections_sources -->

#### Relationships
<!-- path: person.connections_sources.relationships | type: list -->

Important people in their life. Link to Relationship entries for detail.

Questions:

- Who influenced them most?
- Who did they influence?

Examples:

- Married to a fellow teacher in 1972
- Mentored by a former supervisor

Links to: `relationship`, `person`

#### Organizations
<!-- path: person.connections_sources.organizations | type: list -->

Groups, employers and institutions they belonged to.

Examples:

- A labor union
- A church choir
- A research lab

Links to: `organization`

#### Sources
<!-- path: person.connections_sources.sources | type: list -->

Interviews, documents and records this entry is based on. Link to Source Document entries.

Questions:

- How reliable is each source?
- Which facts rest on a single source?

Examples:

- Recorded interview, 2021
- Birth certificate
- Company newsletter archive

Links to: `source-document`

#### Privacy & Consent
<!-- path: person.connections_sources.privacy_consent | type: text -->

Sensitivity notes: whether the person (or family) has consented to inclusion, and what must stay private.

Questions:

- Is this person living?
- What details should never be published?

# Organization
<!-- id: organization | category: General Purpose | kind: template | sig: ORG | sig_status: proposed | version: 1.0 | origin: new | domains: any, real-world, organization, research, fiction -->

Describes any organization, real or fictional: company, nonprofit, team, agency, club or institution, with its structure, purpose and history.

## Identity
<!-- section: organization.identity -->

#### Name
<!-- path: organization.identity.name | type: text -->

Official name and common short names or acronyms.

Examples:

- A regional food bank
- A two-person design studio
- An interstellar trade consortium
- A medieval craft guild

#### Type
<!-- path: organization.identity.type | type: text -->

What kind of organization it is.

Questions:

- Is it formal or informal, for-profit or not?

Examples:

- Corporation
- Nonprofit
- Government agency
- Volunteer group
- Open-source project
- Military unit

#### Mission / Purpose
<!-- path: organization.identity.mission_purpose | type: text -->

What it exists to do, in its own words and in practice.

Questions:

- Does what it says it does match what it actually does?

#### Founded / Status
<!-- path: organization.identity.founded_status | type: text -->

When and how it began, and whether it is active, merged or dissolved.

Examples:

- Founded 1998 by three nurses
- Dissolved after a merger in 2015

## Structure
<!-- section: organization.structure -->

#### Leadership
<!-- path: organization.structure.leadership | type: list -->

Who leads it and how leaders are chosen.

Questions:

- Where does real decision-making power sit?

Links to: `person`

#### Units / Teams
<!-- path: organization.structure.units_teams | type: list -->

Departments, teams or branches and what each does.

Examples:

- Engineering, Sales, Support
- Three regional chapters

#### Size & Resources
<!-- path: organization.structure.size_resources | type: text -->

Members or staff, budget, assets or other resources.

Examples:

- About 40 staff
- Annual budget around $2M
- Fleet of 12 ships

#### Culture & Norms
<!-- path: organization.structure.culture_norms | type: text -->

How people inside behave, what is rewarded and what is taboo.

Questions:

- What would a new member find surprising?

## Relationships & History
<!-- section: organization.relationships_history -->

#### Key Relationships
<!-- path: organization.relationships_history.key_relationships | type: list -->

Partners, competitors, regulators, funders and rivals.

Questions:

- Who depends on this organization, and who does it depend on?

Links to: `relationship`, `organization`

#### Timeline
<!-- path: organization.relationships_history.timeline | type: list -->

Major milestones and crises.

Questions:

- What events changed its direction?

Links to: `event`

#### Current Challenges
<!-- path: organization.relationships_history.current_challenges | type: text -->

Problems, risks and open decisions facing it now.

Questions:

- What could cause it to fail?

#### Sources
<!-- path: organization.relationships_history.sources | type: list -->

Where the information comes from.

Examples:

- Annual report
- Staff interviews
- Founding charter

Links to: `source-document`

# Project
<!-- id: project | category: General Purpose | kind: template | sig: PRJ | sig_status: proposed | version: 1.0 | origin: new | domains: any, organization, research, software -->

Tracks a bounded effort with a goal: its scope, people, plan, status, decisions and outcomes.

## Definition
<!-- section: project.definition -->

#### Name
<!-- path: project.definition.name | type: text -->

Project name or working title.

Examples:

- Kitchen renovation
- Thesis chapter 3
- Billing system migration
- A starship refit

#### Goal
<!-- path: project.definition.goal | type: text -->

What success looks like, stated so it can be checked.

Questions:

- How will you know it is done?
- What is explicitly out of scope?

Examples:

- Ship v1 of the mobile app to 100 beta users
- Submit the grant application by March 1

#### Motivation
<!-- path: project.definition.motivation | type: text -->

Why the project exists and what happens if it is not done.

Questions:

- Who asked for it, and why now?

#### Scope
<!-- path: project.definition.scope | type: list -->

What is included and excluded.

## People & Resources
<!-- section: project.people_resources -->

#### Owner
<!-- path: project.people_resources.owner | type: link -->

The single person accountable.

Links to: `person`

#### Contributors
<!-- path: project.people_resources.contributors | type: list -->

People and teams involved and their roles.

Links to: `person`, `organization`

#### Budget & Constraints
<!-- path: project.people_resources.budget_constraints | type: text -->

Money, time, tools, rules or other limits.

Questions:

- What constraint is most likely to bite?

## Plan & Status
<!-- section: project.plan_status -->

#### Milestones
<!-- path: project.plan_status.milestones | type: list -->

Ordered checkpoints with target dates.

Examples:

- Draft outline - week 2
- Prototype - month 1
- Launch - Q3

#### Status
<!-- path: project.plan_status.status | type: text -->

Current state and last update date.

Examples:

- Not started
- In progress - on track
- Blocked
- Done
- Cancelled

#### Risks & Dependencies
<!-- path: project.plan_status.risks_dependencies | type: list -->

What could go wrong and what the project relies on.

Questions:

- What single dependency would stop everything?

Links to: `project`, `code-module`

#### Decisions Log
<!-- path: project.plan_status.decisions_log | type: list -->

Important decisions, when they were made, by whom and why.

Questions:

- Which decisions are reversible?

#### Outcome & Lessons
<!-- path: project.plan_status.outcome_lessons | type: text -->

What actually happened versus the goal, and what to repeat or avoid.

Questions:

- What would you do differently?

# Source Document
<!-- id: source-document | category: General Purpose | kind: template | sig: REF | sig_status: proposed | version: 1.0 | origin: new | domains: research, memoir, real-world, any -->

Records a source (book, article, interview, record, dataset or file) with its provenance, reliability and the claims it supports.

## Identification
<!-- section: source-document.identification -->

#### Title
<!-- path: source-document.identification.title | type: text -->

Title or a short description if untitled.

Examples:

- Interview with a retired machinist
- Census record, 1910
- A peer-reviewed article on soil chemistry
- Ship's log, fictional

#### Type
<!-- path: source-document.identification.type | type: text -->

Kind of source.

Examples:

- Book
- Journal article
- Oral interview
- Letter
- Photograph
- Dataset
- Web page
- Internal memo

#### Creator(s)
<!-- path: source-document.identification.creator_s | type: list -->

Author, interviewer, organization or unknown.

Links to: `person`, `organization`

#### Date
<!-- path: source-document.identification.date | type: text -->

Date created, and date accessed for online material.

Examples:

- 1910-04-15
- c. 1950s
- Accessed 2026-11-19

#### Location / Identifier
<!-- path: source-document.identification.location_identifier | type: text -->

Where it is held or how to find it again (archive, file path, catalog number, DOI).

Examples:

- Family archive box 3
- doi:10.xxxx/xxxx
- /docs/specs/v2.pdf

## Reliability
<!-- section: source-document.reliability -->

#### Provenance
<!-- path: source-document.reliability.provenance | type: text -->

How the source came to exist and who has held it.

Questions:

- Is this the original or a copy?
- Could it have been altered?

#### Perspective & Bias
<!-- path: source-document.reliability.perspective_bias | type: text -->

The creator's position, interests and blind spots.

Questions:

- Who benefits from this account?
- What would someone on the other side say?

#### Confidence
<!-- path: source-document.reliability.confidence | type: text -->

How much weight to give this source and why.

Examples:

- High - primary record
- Medium - secondhand account
- Low - unattributed rumor

## Content
<!-- section: source-document.content -->

#### Summary
<!-- path: source-document.content.summary | type: text -->

A neutral summary of what the source contains.

#### Key Claims
<!-- path: source-document.content.key_claims | type: list -->

Specific claims, each with a page, timestamp or location pointer.

Questions:

- Which claims are corroborated elsewhere?

Examples:

- p. 42: the factory closed in 1983
- 00:14:10: describes the move abroad

#### Supports / Contradicts
<!-- path: source-document.content.supports_contradicts | type: list -->

Entries this source supports or conflicts with.

Links to: `event`, `person`, `concept`

#### Notes
<!-- path: source-document.content.notes | type: text -->

Transcription notes, gaps, damage or open questions.

# Concept / Idea
<!-- id: concept | category: General Purpose | kind: template | sig: CPT | sig_status: proposed | version: 1.0 | origin: new | domains: any, research, fiction, software -->

Defines a concept, idea, term or principle: its meaning, boundaries, relationships to other concepts and examples.

## Definition
<!-- section: concept.definition -->

#### Term
<!-- path: concept.definition.term | type: text -->

The name of the concept and any synonyms.

Examples:

- Opportunity cost
- Eventual consistency
- Honor debt (fictional custom)
- Feudal obligation

#### Definition
<!-- path: concept.definition.definition | type: text -->

A short, precise definition.

Questions:

- Could someone new to the field understand this?

#### Scope / Domain
<!-- path: concept.definition.scope_domain | type: text -->

The field or context in which the concept applies.

Examples:

- Economics
- Distributed systems
- A fictional culture's ethics
- Medieval law

#### Not to Be Confused With
<!-- path: concept.definition.not_to_be_confused_with | type: list -->

Similar concepts and how they differ.

Questions:

- What is the most common misunderstanding?

Links to: `concept`

## Explanation
<!-- section: concept.explanation -->

#### Key Properties
<!-- path: concept.explanation.key_properties | type: list -->

Essential characteristics or conditions.

#### Examples
<!-- path: concept.explanation.examples | type: list -->

Concrete cases where the concept applies.

Examples:

- Choosing to study instead of working a shift
- A replicated database that converges after a network split

#### Counterexamples
<!-- path: concept.explanation.counterexamples | type: list -->

Cases that look similar but do not qualify.

#### Origin
<!-- path: concept.explanation.origin | type: text -->

Where the idea comes from and how it has changed.

Questions:

- Who first described it?

Links to: `source-document`, `person`

## Connections
<!-- section: concept.connections -->

#### Related Concepts
<!-- path: concept.connections.related_concepts | type: list -->

Broader, narrower and related ideas.

Links to: `concept`

#### Applications
<!-- path: concept.connections.applications | type: list -->

Where the concept is used: projects, systems, cultures or arguments.

Links to: `project`, `code-module`, `culture`

#### Open Questions & Debates
<!-- path: concept.connections.open_questions_debates | type: text -->

Disagreements or unresolved aspects.

Questions:

- What do experts or characters disagree about?

# Code Module
<!-- id: code-module | category: General Purpose | kind: template | sig: MOD | sig_status: proposed | version: 1.0 | origin: new | domains: software, organization -->

Documents a unit of software (module, package, service or component): responsibility, interfaces, dependencies, behavior and known issues.

## Identity
<!-- section: code-module.identity -->

#### Name / Path
<!-- path: code-module.identity.name_path | type: text -->

Module name and its location in the repository.

Examples:

- auth/session.py
- packages/ui-button
- billing-service

#### Responsibility
<!-- path: code-module.identity.responsibility | type: text -->

What this module does, in one or two sentences, and what it deliberately does not do.

Questions:

- If this module disappeared, what would break?

#### Owner(s)
<!-- path: code-module.identity.owner_s | type: list -->

Person or team responsible.

Links to: `person`, `organization`

#### Status
<!-- path: code-module.identity.status | type: text -->

Maturity and lifecycle stage.

Examples:

- Experimental
- Stable
- Deprecated - use the replacement module
- Legacy

## Interfaces
<!-- section: code-module.interfaces -->

#### Public API
<!-- path: code-module.interfaces.public_api | type: list -->

Functions, classes, endpoints or events other code relies on.

Questions:

- Which parts are stable contracts and which are internal?

Examples:

- create_session(user_id) -> Session
- POST /v1/invoices
- emits order.created

#### Inputs & Outputs
<!-- path: code-module.interfaces.inputs_outputs | type: list -->

Data formats, configuration and side effects.

Examples:

- Reads DATABASE_URL
- Writes to the invoices table
- Sends email

#### Dependencies
<!-- path: code-module.interfaces.dependencies | type: list -->

Modules, libraries and services it depends on.

Questions:

- Which dependency is riskiest?

Links to: `code-module`

#### Dependents
<!-- path: code-module.interfaces.dependents | type: list -->

Code that depends on this module.

Links to: `code-module`

## Behavior & Quality
<!-- section: code-module.behavior_quality -->

#### Key Logic
<!-- path: code-module.behavior_quality.key_logic | type: text -->

Important algorithms, invariants and state transitions.

Questions:

- What invariants must always hold?

#### Error Handling
<!-- path: code-module.behavior_quality.error_handling | type: text -->

How failures are detected, reported and recovered from.

#### Tests
<!-- path: code-module.behavior_quality.tests | type: text -->

Test coverage and where tests live.

Examples:

- tests/test_session.py
- Integration tests in CI

#### Known Issues & Tech Debt
<!-- path: code-module.behavior_quality.known_issues_tech_debt | type: list -->

Bugs, limitations and planned refactors.

Links to: `project`

#### Decision History
<!-- path: code-module.behavior_quality.decision_history | type: text -->

Why it is built this way; link to design docs.

Questions:

- What alternatives were rejected, and why?

Links to: `source-document`

# Relationship
<!-- id: relationship | category: General Purpose | kind: template | sig: RLT | sig_status: proposed | version: 1.0 | origin: new | domains: any, memoir, fiction, organization, research -->

Records a relationship between any two entries (people, organizations, concepts, places or modules): its type, direction, history and evidence.

## Definition
<!-- section: relationship.definition -->

#### Entry A
<!-- path: relationship.definition.entry_a | type: link -->

The first participant.

Links to: `person`, `organization`, `concept`, `code-module`, `character-profile`, `faction`

#### Entry B
<!-- path: relationship.definition.entry_b | type: link -->

The second participant.

Links to: `person`, `organization`, `concept`, `code-module`, `character-profile`, `faction`

#### Relationship Type
<!-- path: relationship.definition.relationship_type | type: text -->

The kind of relationship.

Examples:

- Parent of
- Employed by
- Depends on
- Rival of
- Mentor of
- Allied with
- Derived from

#### Direction
<!-- path: relationship.definition.direction | type: text -->

Whether the relationship is one-way or mutual, and who holds power in it.

Questions:

- Is the relationship symmetrical?

Examples:

- Mutual
- A depends on B
- B reports to A

#### Status
<!-- path: relationship.definition.status | type: text -->

Current state of the relationship.

Examples:

- Active
- Ended
- Strained
- Unknown

## History
<!-- section: relationship.history -->

#### Start / End
<!-- path: relationship.history.start_end | type: text -->

When it began and ended, if known.

Examples:

- Met in 1985
- Contract signed 2019, ended 2023

#### Key Moments
<!-- path: relationship.history.key_moments | type: list -->

Events that formed, changed or ended the relationship.

Questions:

- What was the turning point?

Links to: `event`

#### Perceptions
<!-- path: relationship.history.perceptions | type: text -->

How each side, and outsiders, see the relationship.

Questions:

- Do both sides describe it the same way?

## Evidence
<!-- section: relationship.evidence -->

#### Sources
<!-- path: relationship.evidence.sources | type: list -->

What supports the existence and nature of this relationship.

Links to: `source-document`

#### Confidence
<!-- path: relationship.evidence.confidence | type: text -->

How certain the relationship is.

Examples:

- Confirmed
- Probable
- Rumored
