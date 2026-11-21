"""New general-purpose templates (origin: new), same structure as the converted ones."""
def F(label, desc, q=(), e=(), links=(), type="text"):
    import re
    fid = re.sub(r'[^a-z0-9]+', '_', label.lower()).strip('_')
    f = {"id": fid, "label": label, "description": desc, "type": type}
    if q: f["questions"] = list(q)
    if e: f["examples"] = list(e)
    if links: f["links_to"] = list(links)
    return f
def S(title, fields, desc=""):
    import re
    s = {"id": re.sub(r'[^a-z0-9]+', '_', title.lower()).strip('_'), "title": title, "fields": fields}
    if desc: s["description"] = desc
    return s

NEW = [
{"id": "person", "title": "Person", "sig": "PER", "category": "General Purpose", "domains": ["memoir", "biography", "real-world", "research", "organization"],
 "purpose": "Records a real person for memoir, biography, research or organizational knowledge: identity, life events, relationships and sources.",
 "sections": [
  S("Identity", [
    F("Full Name", "The person's name as it should be recorded, with other names they are known by.", ["What name do they use day to day?", "Have they changed their name, and why?"], ["Maria Lopez (née Ortiz)", "Dr. K. Okafor", "'Grandpa Joe'"]),
    F("Role / Relation to Subject", "Why this person matters to the project.", ["How are they connected to the author or main subject?"], ["Author's grandmother", "Founding engineer of the company", "Interviewee for a local history project"]),
    F("Life Dates", "Birth date, death date or approximate era; mark uncertainty explicitly.", ["Which dates are confirmed and which are estimates?"], ["b. 1948, d. 2019", "born c. 1890s", "living"], type="text"),
    F("Places", "Places of birth, residence and work over time.", ["Where did they spend the most formative years?"], ["Grew up in a farming town, moved to the city at 18", "Lived abroad 2005-2012"], type="list"),
    F("Occupation(s)", "Work, roles and positions held.", ["What did they do for a living, and did it change?"], ["Nurse", "Ship's machinist", "Open-source maintainer"], type="list")]),
  S("Life Story", [
    F("Key Events", "Major events in chronological order. Link to Event entries where they exist.", ["Which three events most shaped them?", "What turning points changed their direction?"], ["Emigrated after a factory closure", "Won a scholarship", "Survived a serious illness"], ["event"], "list"),
    F("Character & Values", "How the person is remembered or described; distinguish first-hand observation from report.", ["What did they care about most?", "How would different people describe them differently?"], ["Patient, stubborn, quietly funny", "Driven by fairness"]),
    F("Accomplishments & Failures", "What they achieved and what did not work out.", ["What are they proudest of?", "What do they regret?"]),
    F("Open Questions", "What is still unknown or disputed about this person.", ["What do sources disagree about?", "What would you ask them if you could?"])]),
  S("Connections & Sources", [
    F("Relationships", "Important people in their life. Link to Relationship entries for detail.", ["Who influenced them most?", "Who did they influence?"], ["Married to a fellow teacher in 1972", "Mentored by a former supervisor"], ["relationship", "person"], "list"),
    F("Organizations", "Groups, employers and institutions they belonged to.", [], ["A labor union", "A church choir", "A research lab"], ["organization"], "list"),
    F("Sources", "Interviews, documents and records this entry is based on. Link to Source Document entries.", ["How reliable is each source?", "Which facts rest on a single source?"], ["Recorded interview, 2021", "Birth certificate", "Company newsletter archive"], ["source-document"], "list"),
    F("Privacy & Consent", "Sensitivity notes: whether the person (or family) has consented to inclusion, and what must stay private.", ["Is this person living?", "What details should never be published?"])])]},
{"id": "organization", "title": "Organization", "sig": "ORG", "category": "General Purpose", "domains": ["any", "real-world", "organization", "research", "fiction"],
 "purpose": "Describes any organization, real or fictional: company, nonprofit, team, agency, club or institution, with its structure, purpose and history.",
 "sections": [
  S("Identity", [
    F("Name", "Official name and common short names or acronyms.", [], ["A regional food bank", "A two-person design studio", "An interstellar trade consortium", "A medieval craft guild"]),
    F("Type", "What kind of organization it is.", ["Is it formal or informal, for-profit or not?"], ["Corporation", "Nonprofit", "Government agency", "Volunteer group", "Open-source project", "Military unit"]),
    F("Mission / Purpose", "What it exists to do, in its own words and in practice.", ["Does what it says it does match what it actually does?"]),
    F("Founded / Status", "When and how it began, and whether it is active, merged or dissolved.", [], ["Founded 1998 by three nurses", "Dissolved after a merger in 2015"])]),
  S("Structure", [
    F("Leadership", "Who leads it and how leaders are chosen.", ["Where does real decision-making power sit?"], [], ["person"], "list"),
    F("Units / Teams", "Departments, teams or branches and what each does.", [], ["Engineering, Sales, Support", "Three regional chapters"], [], "list"),
    F("Size & Resources", "Members or staff, budget, assets or other resources.", [], ["About 40 staff", "Annual budget around $2M", "Fleet of 12 ships"]),
    F("Culture & Norms", "How people inside behave, what is rewarded and what is taboo.", ["What would a new member find surprising?"])]),
  S("Relationships & History", [
    F("Key Relationships", "Partners, competitors, regulators, funders and rivals.", ["Who depends on this organization, and who does it depend on?"], [], ["relationship", "organization"], "list"),
    F("Timeline", "Major milestones and crises.", ["What events changed its direction?"], [], ["event"], "list"),
    F("Current Challenges", "Problems, risks and open decisions facing it now.", ["What could cause it to fail?"]),
    F("Sources", "Where the information comes from.", [], ["Annual report", "Staff interviews", "Founding charter"], ["source-document"], "list")])]},
{"id": "project", "title": "Project", "sig": "PRJ", "category": "General Purpose", "domains": ["any", "organization", "research", "software"],
 "purpose": "Tracks a bounded effort with a goal: its scope, people, plan, status, decisions and outcomes.",
 "sections": [
  S("Definition", [
    F("Name", "Project name or working title.", [], ["Kitchen renovation", "Thesis chapter 3", "Billing system migration", "A starship refit"]),
    F("Goal", "What success looks like, stated so it can be checked.", ["How will you know it is done?", "What is explicitly out of scope?"], ["Ship v1 of the mobile app to 100 beta users", "Submit the grant application by March 1"]),
    F("Motivation", "Why the project exists and what happens if it is not done.", ["Who asked for it, and why now?"]),
    F("Scope", "What is included and excluded.", [], [], [], "list")]),
  S("People & Resources", [
    F("Owner", "The single person accountable.", [], [], ["person"], "link"),
    F("Contributors", "People and teams involved and their roles.", [], [], ["person", "organization"], "list"),
    F("Budget & Constraints", "Money, time, tools, rules or other limits.", ["What constraint is most likely to bite?"])]),
  S("Plan & Status", [
    F("Milestones", "Ordered checkpoints with target dates.", [], ["Draft outline - week 2", "Prototype - month 1", "Launch - Q3"], [], "list"),
    F("Status", "Current state and last update date.", [], ["Not started", "In progress - on track", "Blocked", "Done", "Cancelled"]),
    F("Risks & Dependencies", "What could go wrong and what the project relies on.", ["What single dependency would stop everything?"], [], ["project", "code-module"], "list"),
    F("Decisions Log", "Important decisions, when they were made, by whom and why.", ["Which decisions are reversible?"], [], [], "list"),
    F("Outcome & Lessons", "What actually happened versus the goal, and what to repeat or avoid.", ["What would you do differently?"])])]},
{"id": "source-document", "title": "Source Document", "sig": "REF", "category": "General Purpose", "domains": ["research", "memoir", "real-world", "any"],
 "purpose": "Records a source (book, article, interview, record, dataset or file) with its provenance, reliability and the claims it supports.",
 "sections": [
  S("Identification", [
    F("Title", "Title or a short description if untitled.", [], ["Interview with a retired machinist", "Census record, 1910", "A peer-reviewed article on soil chemistry", "Ship's log, fictional"]),
    F("Type", "Kind of source.", [], ["Book", "Journal article", "Oral interview", "Letter", "Photograph", "Dataset", "Web page", "Internal memo"]),
    F("Creator(s)", "Author, interviewer, organization or unknown.", [], [], ["person", "organization"], "list"),
    F("Date", "Date created, and date accessed for online material.", [], ["1910-04-15", "c. 1950s", "Accessed 2026-11-19"]),
    F("Location / Identifier", "Where it is held or how to find it again (archive, file path, catalog number, DOI).", [], ["Family archive box 3", "doi:10.xxxx/xxxx", "/docs/specs/v2.pdf"])]),
  S("Reliability", [
    F("Provenance", "How the source came to exist and who has held it.", ["Is this the original or a copy?", "Could it have been altered?"]),
    F("Perspective & Bias", "The creator's position, interests and blind spots.", ["Who benefits from this account?", "What would someone on the other side say?"]),
    F("Confidence", "How much weight to give this source and why.", [], ["High - primary record", "Medium - secondhand account", "Low - unattributed rumor"])]),
  S("Content", [
    F("Summary", "A neutral summary of what the source contains.", []),
    F("Key Claims", "Specific claims, each with a page, timestamp or location pointer.", ["Which claims are corroborated elsewhere?"], ["p. 42: the factory closed in 1983", "00:14:10: describes the move abroad"], [], "list"),
    F("Supports / Contradicts", "Entries this source supports or conflicts with.", [], [], ["event", "person", "concept"], "list"),
    F("Notes", "Transcription notes, gaps, damage or open questions.", [])])]},
{"id": "concept", "title": "Concept / Idea", "sig": "CPT", "category": "General Purpose", "domains": ["any", "research", "fiction", "software"],
 "purpose": "Defines a concept, idea, term or principle: its meaning, boundaries, relationships to other concepts and examples.",
 "sections": [
  S("Definition", [
    F("Term", "The name of the concept and any synonyms.", [], ["Opportunity cost", "Eventual consistency", "Honor debt (fictional custom)", "Feudal obligation"]),
    F("Definition", "A short, precise definition.", ["Could someone new to the field understand this?"]),
    F("Scope / Domain", "The field or context in which the concept applies.", [], ["Economics", "Distributed systems", "A fictional culture's ethics", "Medieval law"]),
    F("Not to Be Confused With", "Similar concepts and how they differ.", ["What is the most common misunderstanding?"], [], ["concept"], "list")]),
  S("Explanation", [
    F("Key Properties", "Essential characteristics or conditions.", [], [], [], "list"),
    F("Examples", "Concrete cases where the concept applies.", [], ["Choosing to study instead of working a shift", "A replicated database that converges after a network split"], [], "list"),
    F("Counterexamples", "Cases that look similar but do not qualify.", [], [], [], "list"),
    F("Origin", "Where the idea comes from and how it has changed.", ["Who first described it?"], [], ["source-document", "person"])]),
  S("Connections", [
    F("Related Concepts", "Broader, narrower and related ideas.", [], [], ["concept"], "list"),
    F("Applications", "Where the concept is used: projects, systems, cultures or arguments.", [], [], ["project", "code-module", "culture"], "list"),
    F("Open Questions & Debates", "Disagreements or unresolved aspects.", ["What do experts or characters disagree about?"])])]},
{"id": "code-module", "title": "Code Module", "sig": "MOD", "category": "General Purpose", "domains": ["software", "organization"],
 "purpose": "Documents a unit of software (module, package, service or component): responsibility, interfaces, dependencies, behavior and known issues.",
 "sections": [
  S("Identity", [
    F("Name / Path", "Module name and its location in the repository.", [], ["auth/session.py", "packages/ui-button", "billing-service"]),
    F("Responsibility", "What this module does, in one or two sentences, and what it deliberately does not do.", ["If this module disappeared, what would break?"]),
    F("Owner(s)", "Person or team responsible.", [], [], ["person", "organization"], "list"),
    F("Status", "Maturity and lifecycle stage.", [], ["Experimental", "Stable", "Deprecated - use the replacement module", "Legacy"])]),
  S("Interfaces", [
    F("Public API", "Functions, classes, endpoints or events other code relies on.", ["Which parts are stable contracts and which are internal?"], ["create_session(user_id) -> Session", "POST /v1/invoices", "emits order.created"], [], "list"),
    F("Inputs & Outputs", "Data formats, configuration and side effects.", [], ["Reads DATABASE_URL", "Writes to the invoices table", "Sends email"], [], "list"),
    F("Dependencies", "Modules, libraries and services it depends on.", ["Which dependency is riskiest?"], [], ["code-module"], "list"),
    F("Dependents", "Code that depends on this module.", [], [], ["code-module"], "list")]),
  S("Behavior & Quality", [
    F("Key Logic", "Important algorithms, invariants and state transitions.", ["What invariants must always hold?"]),
    F("Error Handling", "How failures are detected, reported and recovered from.", []),
    F("Tests", "Test coverage and where tests live.", [], ["tests/test_session.py", "Integration tests in CI"]),
    F("Known Issues & Tech Debt", "Bugs, limitations and planned refactors.", [], [], ["project"], "list"),
    F("Decision History", "Why it is built this way; link to design docs.", ["What alternatives were rejected, and why?"], [], ["source-document"])])]},
{"id": "relationship", "title": "Relationship", "sig": "RLT", "category": "General Purpose", "domains": ["any", "memoir", "fiction", "organization", "research"],
 "purpose": "Records a relationship between any two entries (people, organizations, concepts, places or modules): its type, direction, history and evidence.",
 "sections": [
  S("Definition", [
    F("Entry A", "The first participant.", [], [], ["person", "organization", "concept", "code-module", "character-profile", "faction"], "link"),
    F("Entry B", "The second participant.", [], [], ["person", "organization", "concept", "code-module", "character-profile", "faction"], "link"),
    F("Relationship Type", "The kind of relationship.", [], ["Parent of", "Employed by", "Depends on", "Rival of", "Mentor of", "Allied with", "Derived from"]),
    F("Direction", "Whether the relationship is one-way or mutual, and who holds power in it.", ["Is the relationship symmetrical?"], ["Mutual", "A depends on B", "B reports to A"]),
    F("Status", "Current state of the relationship.", [], ["Active", "Ended", "Strained", "Unknown"])]),
  S("History", [
    F("Start / End", "When it began and ended, if known.", [], ["Met in 1985", "Contract signed 2019, ended 2023"]),
    F("Key Moments", "Events that formed, changed or ended the relationship.", ["What was the turning point?"], [], ["event"], "list"),
    F("Perceptions", "How each side, and outsiders, see the relationship.", ["Do both sides describe it the same way?"])]),
  S("Evidence", [
    F("Sources", "What supports the existence and nature of this relationship.", [], [], ["source-document"], "list"),
    F("Confidence", "How certain the relationship is.", [], ["Confirmed", "Probable", "Rumored"])])]},
]
