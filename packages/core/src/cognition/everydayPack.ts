// @target: /packages/core/src/cognition/everydayPack.ts [new file] | @lang: typescript | @theory: Opt-In Domain Packs & Credential-Safe Schema Design
// @intent: Provide Odin's opt-in Everyday Pack: non-destructive ~92 everyday Yggdrasil synsets, everyday domain category schema (zero SIG suppression), cognitive primitives, and credential-safe ACC validator.

import type {
  CognitiveOntologyPack,
  CognitivePrimitiveDef,
  DomainCategorySchema,
} from './cognitiveOntology';
import type { LexicalPos, LexicalSynsetNode, YggdrasilLexicalGraph } from './yggdrasilLexicalGraph';

export const EVERYDAY_CATEGORIES = [
  'People & Contacts',
  'Household & Places',
  'Accounts & Services',
  'Tasks & Errands',
  'Finance & Bills',
  'Health & Routines',
  'Projects & Notes',
  'Documents & Records',
] as const;

export const EVERYDAY_CATEGORY_SCHEMA: DomainCategorySchema = {
  domainPack: 'everyday',
  categories: EVERYDAY_CATEGORIES,
  defaultCategory: 'Projects & Notes',
  defaultSig: 'CPT',
  categoryColors: {
    'People & Contacts': '#f43f5e',
    'Household & Places': '#0ea5e9',
    'Accounts & Services': '#8b5cf6',
    'Tasks & Errands': '#f59e0b',
    'Finance & Bills': '#10b981',
    'Health & Routines': '#06b6d4',
    'Projects & Notes': '#60a5fa',
    'Documents & Records': '#94a3b8',
  },
  sigToCategory: {
    PER: 'People & Contacts',
    CHA: 'People & Contacts',
    LNK: 'People & Contacts',
    LOC: 'Household & Places',
    INT: 'Household & Places',
    VEH: 'Household & Places',
    ACC: 'Accounts & Services',
    ORG: 'Accounts & Services',
    PRJ: 'Tasks & Errands',
    EVN: 'Tasks & Errands',
    ITM: 'Household & Places',
    REF: 'Documents & Records',
    CPT: 'Projects & Notes',
    MOD: 'Projects & Notes',
    SKL: 'Health & Routines',
    CND: 'Health & Routines',
    BIO: 'Health & Routines',
  },
  // Explicitly NO 80-SIG suppression blocklist (opt-in non-destructive pack)
  suppressedAutoSigs: [],
};

function ep(
  id: string,
  family: CognitivePrimitiveDef['family'],
  pol: CognitivePrimitiveDef['polarity'],
  desc: string,
  opts: {
    cat?: readonly string[];
    inh?: readonly string[];
    conf?: readonly string[];
    req?: readonly string[];
    imp?: readonly string[];
  } = {},
): CognitivePrimitiveDef {
  return {
    id,
    tag: `#${id}`,
    label: id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    family,
    volatilityMilli: 120,
    bindingMilli: 700,
    activationEnergyMilli: 380,
    polarity: pol,
    catalysts: opts.cat ?? [],
    inhibitors: opts.inh ?? [],
    counterparts: [],
    conflicts: opts.conf ?? [],
    requires: opts.req ?? [],
    implies: opts.imp ?? [],
    description: desc,
  };
}

export const EVERYDAY_DOMAIN_PACK: CognitiveOntologyPack = {
  packId: 'pack:everyday',
  name: 'Everyday Personal Operations Pack',
  domain: 'everyday',
  version: '1.0.0',
  categorySchema: EVERYDAY_CATEGORY_SCHEMA,
  primitives: [
    ep('errand_due', 'relational', '-', 'Pending physical or administrative errand requiring execution.', {
      cat: ['car_in_shop', 'only_30_min'],
      imp: ['maintenance_needed'],
    }),
    ep('bill_due', 'relational', '-', 'Recurring or one-time payment approaching deadline.', {
      cat: ['budget_tight'],
      imp: ['credential_ref_verified'],
    }),
    ep('maintenance_needed', 'causal', '-', 'Household, vehicle, or system upkeep requiring scheduled attention.', {
      cat: ['car_in_shop'],
    }),
    ep('appointment_scheduled', 'metacognitive', '+', 'Time-bounded calendar commitment with a person or provider.', {
      conf: ['only_30_min'],
    }),
    ep('car_in_shop', 'causal', '-', 'Primary vehicle unavailable; prunes driving-dependent actions pre-search.', {
      imp: ['errand_due'],
    }),
    ep('only_30_min', 'causal', '-', 'Tight time window; prunes deep-work blocks and long errands pre-search.', {
      conf: ['appointment_scheduled'],
    }),
    ep('offline', 'epistemic', '-', 'No active network connectivity; prunes online-dependent actions pre-search.', {
      inh: ['credential_ref_verified'],
    }),
    ep('household_shared', 'relational', '0', 'Shared resource, task, or note visible to household lens.'),
    ep('budget_tight', 'causal', '-', 'Constrained cashflow window favoring essential recurring expenses.'),
    ep('health_followup', 'metacognitive', '0', 'Medical, dental, or prescription follow-up awaiting completion.', {
      imp: ['appointment_scheduled'],
    }),
    ep('travel_packed', 'relational', '+', 'Checklist items ready for departure.'),
    ep('credential_ref_verified', 'epistemic', '+', 'Account references a vault pointer label rather than a raw secret.', {
      inh: ['offline'],
    }),
  ],
};

// ── Keeper 3: Credential-Safe ACC Convention ─────────────────────────────────

const FORBIDDEN_SECRET_KEY_SET = new Set([
  'password',
  'passwd',
  'pwd',
  'passcode',
  'secret',
  'client_secret',
  'api_key',
  'apikey',
  'access_token',
  'refresh_token',
  'auth_token',
  'bearer_token',
  'private_key',
  'seed_phrase',
  'mnemonic',
  'recovery_codes',
  'ssn',
  'cvv',
  'cvc',
  'pin',
  'card_number',
]);

const RAW_SECRET_VALUE_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: 'openai-style key', pattern: /\bsk-[A-Za-z0-9_-]{12,}\b/ },
  { label: 'github token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b/ },
  { label: 'aws access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'private key block', pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { label: 'bearer token', pattern: /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/ },
  { label: 'jwt token', pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/ },
  { label: 'payment card number', pattern: /\b(?:\d[ -]*?){16}\b/ },
];

const SAFE_CREDENTIAL_REF_RE = /^(?:vault:\/\/|keychain:|1password:|bitwarden:|pass:|op:\/\/|env:)[A-Za-z0-9._/@:-]+$/;

export const CREDENTIAL_SAFE_ACCOUNT_SCHEMA = {
  sig: 'ACC',
  allowedPointerField: 'credential_ref',
  forbiddenSecretKeys: Array.from(FORBIDDEN_SECRET_KEY_SET).sort(),
  pointerPrefixes: ['vault://', 'op://', 'keychain:', '1password:', 'bitwarden:', 'pass:', 'env:'],
} as const;

export interface CredentialSafetyResult {
  readonly ok: boolean;
  readonly violations: string[];
  readonly credentialRef: string | null;
}

/**
 * Fail-closed validator for `ACC` (Account / Service Reference) card fields.
 * Accepts vault pointer labels (`credential_ref`) and rejects any raw secret key or token pattern.
 */
export function validateCredentialSafeAccountFields(
  fields: Readonly<Record<string, unknown>>,
): CredentialSafetyResult {
  const violations: string[] = [];
  let credentialRef: string | null = null;

  for (const [rawKey, value] of Object.entries(fields ?? {})) {
    const key = rawKey.trim().toLowerCase();
    if (FORBIDDEN_SECRET_KEY_SET.has(key)) {
      violations.push(`forbidden_secret_key:${key}`);
    }
    if (key === 'credential_ref') {
      if (typeof value !== 'string' || !value.trim()) {
        violations.push('invalid_credential_ref:empty');
      } else {
        const trimmed = value.trim();
        if (!SAFE_CREDENTIAL_REF_RE.test(trimmed)) {
          violations.push('invalid_credential_ref:must_be_vault_pointer');
        } else {
          credentialRef = trimmed;
        }
      }
    }
    if (typeof value === 'string') {
      for (const rule of RAW_SECRET_VALUE_PATTERNS) {
        if (rule.pattern.test(value)) {
          violations.push(`raw_secret_value:${key}:${rule.label}`);
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    credentialRef,
  };
}

// ── Keeper 4: Non-Destructive ~92 Everyday Yggdrasil Synsets Overlay ─────────

function syn(
  id: string,
  lemma: string,
  pos: LexicalPos,
  gloss: string,
  sig: string,
  hypernymId: string,
  tags: readonly string[],
  synonyms: readonly string[] = [],
  inflections: readonly string[] = [],
): LexicalSynsetNode {
  return {
    id,
    lemma,
    pos,
    gloss,
    sig,
    hypernymId,
    hyponymIds: [],
    meronymPartIds: [],
    holonymIds: [],
    synonyms: [...synonyms],
    antonyms: [],
    inflections: [...inflections],
    tags: ['everyday', ...tags],
    contextCueTags: ['everyday', ...tags],
    status: 'verified',
    provenance: 'everyday-pack-overlay',
  };
}

export const EVERYDAY_YGGDRASIL_SYNSETS: readonly LexicalSynsetNode[] = [
  // Household & Rooms (12)
  syn('kitchen.everyday.n.01', 'kitchen', 'NOUN', 'Room equipped for storing and preparing food.', 'LOC', 'entity.n.01', ['household', 'room']),
  syn('bedroom.everyday.n.01', 'bedroom', 'NOUN', 'Room primarily used for sleeping and personal rest.', 'LOC', 'entity.n.01', ['household', 'room']),
  syn('bathroom.everyday.n.01', 'bathroom', 'NOUN', 'Room with plumbing fixtures for washing and sanitation.', 'LOC', 'entity.n.01', ['household', 'room']),
  syn('pantry.everyday.n.01', 'pantry', 'NOUN', 'Storage space for shelf-stable groceries and kitchen supplies.', 'LOC', 'entity.n.01', ['household', 'food']),
  syn('garage.everyday.n.01', 'garage', 'NOUN', 'Enclosed space for parking a vehicle and storing tools.', 'LOC', 'entity.n.01', ['household', 'vehicle']),
  syn('laundry_room.everyday.n.01', 'laundry', 'NOUN', 'Area or chore involving washing, drying, and folding clothes.', 'LOC', 'entity.n.01', ['household', 'chore']),
  syn('thermostat.everyday.n.01', 'thermostat', 'NOUN', 'Control device regulating indoor heating and cooling.', 'ITM', 'artifact.n.01', ['household', 'appliance']),
  syn('refrigerator.everyday.n.01', 'refrigerator', 'NOUN', 'Appliance keeping perishable food chilled.', 'ITM', 'artifact.n.01', ['household', 'appliance'], ['fridge']),
  syn('dishwasher.everyday.n.01', 'dishwasher', 'NOUN', 'Machine that washes and rinses dishes automatically.', 'ITM', 'artifact.n.01', ['household', 'appliance']),
  syn('vacuum.everyday.n.01', 'vacuum', 'NOUN', 'Cleaning appliance using suction to remove dust and debris.', 'ITM', 'artifact.n.01', ['household', 'appliance']),
  syn('router.everyday.n.01', 'router', 'NOUN', 'Networking appliance distributing local internet access.', 'ITM', 'artifact.n.01', ['household', 'network']),
  syn('landlord.everyday.n.01', 'landlord', 'NOUN', 'Property owner or manager leasing a residence.', 'PER', 'entity.n.01', ['household', 'contact']),

  // Groceries & Meals (10)
  syn('groceries.everyday.n.01', 'groceries', 'NOUN', 'Food and staple household items bought regularly.', 'ITM', 'object.n.01', ['food', 'errand']),
  syn('produce.everyday.n.01', 'produce', 'NOUN', 'Fresh fruits and vegetables sold at market.', 'ITM', 'object.n.01', ['food']),
  syn('staple.everyday.n.01', 'staple', 'NOUN', 'Frequently consumed basic food or supply item.', 'ITM', 'object.n.01', ['food', 'pantry']),
  syn('recipe.everyday.n.01', 'recipe', 'NOUN', 'Structured set of ingredients and steps for preparing a dish.', 'REF', 'entity.n.01', ['food', 'document']),
  syn('meal_prep.everyday.n.01', 'meal_prep', 'NOUN', 'Batch preparation of meals ahead of a busy week.', 'CPT', 'entity.n.01', ['food', 'routine']),
  syn('breakfast.everyday.n.01', 'breakfast', 'NOUN', 'First meal of the day eaten in the morning.', 'EVN', 'entity.n.01', ['food', 'routine']),
  syn('lunch.everyday.n.01', 'lunch', 'NOUN', 'Midday meal between morning and afternoon work.', 'EVN', 'entity.n.01', ['food', 'routine']),
  syn('dinner.everyday.n.01', 'dinner', 'NOUN', 'Evening meal concluding the day.', 'EVN', 'entity.n.01', ['food', 'routine']),
  syn('leftovers.everyday.n.01', 'leftovers', 'NOUN', 'Remaining cooked food stored for later meals.', 'ITM', 'object.n.01', ['food']),
  syn('grocery_list.everyday.n.01', 'grocery_list', 'NOUN', 'Checklist of items needed during the next shopping trip.', 'REF', 'entity.n.01', ['food', 'errand']),

  // Finance & Bills (12)
  syn('budget.everyday.n.01', 'budget', 'NOUN', 'Planned allocation of income across recurring and discretionary expenses.', 'CPT', 'entity.n.01', ['finance']),
  syn('invoice.everyday.n.01', 'invoice', 'NOUN', 'Itemized bill requesting payment for goods or services.', 'REF', 'entity.n.01', ['finance', 'document']),
  syn('receipt.everyday.n.01', 'receipt', 'NOUN', 'Proof of purchase documenting amount paid and date.', 'REF', 'entity.n.01', ['finance', 'document']),
  syn('mortgage.everyday.n.01', 'mortgage', 'NOUN', 'Long-term loan secured by residential property.', 'CPT', 'entity.n.01', ['finance', 'bill']),
  syn('rent.everyday.n.01', 'rent', 'NOUN', 'Periodic payment to occupy a leased home or workspace.', 'CPT', 'entity.n.01', ['finance', 'bill']),
  syn('utility_bill.everyday.n.01', 'utility', 'NOUN', 'Recurring household service such as electricity, water, or gas.', 'ORG', 'entity.n.01', ['finance', 'bill']),
  syn('insurance.everyday.n.01', 'insurance', 'NOUN', 'Contract transferring specified risk in exchange for premiums.', 'CPT', 'entity.n.01', ['finance', 'policy']),
  syn('tax_return.everyday.n.01', 'tax', 'NOUN', 'Mandatory financial levy reported and settled periodically.', 'CPT', 'entity.n.01', ['finance', 'document']),
  syn('savings.everyday.n.01', 'savings', 'NOUN', 'Reserved funds set aside for emergencies or future goals.', 'CPT', 'entity.n.01', ['finance']),
  syn('checking.everyday.n.01', 'checking', 'NOUN', 'Liquid bank account used for everyday bills and purchases.', 'ACC', 'entity.n.01', ['finance', 'account']),
  syn('subscription.everyday.n.01', 'subscription', 'NOUN', 'Recurring membership or software service billed on a cycle.', 'ACC', 'entity.n.01', ['finance', 'account']),
  syn('warranty.everyday.n.01', 'warranty', 'NOUN', 'Written guarantee covering repair or replacement of an item.', 'REF', 'entity.n.01', ['finance', 'document']),

  // Errands, Commute & Vehicles (10)
  syn('errand.everyday.n.01', 'errand', 'NOUN', 'Short trip or task performed to handle practical daily business.', 'EVN', 'entity.n.01', ['errand']),
  syn('commute.everyday.n.01', 'commute', 'NOUN', 'Regular travel between home and workplace.', 'EVN', 'entity.n.01', ['travel', 'routine']),
  syn('sedan.everyday.n.01', 'car', 'NOUN', 'Passenger motor vehicle used for daily transport.', 'VEH', 'artifact.n.01', ['vehicle', 'errand'], ['auto', 'automobile']),
  syn('mechanic.everyday.n.01', 'mechanic', 'NOUN', 'Skilled technician who inspects and repairs vehicles.', 'PER', 'entity.n.01', ['vehicle', 'contact']),
  syn('registration.everyday.n.01', 'registration', 'NOUN', 'Official record authorizing a vehicle or service for use.', 'REF', 'entity.n.01', ['vehicle', 'document']),
  syn('fuel.everyday.n.01', 'fuel', 'NOUN', 'Energy source consumed by a vehicle or heating system.', 'ITM', 'object.n.01', ['vehicle']),
  syn('parcel.everyday.n.01', 'parcel', 'NOUN', 'Wrapped package shipped to or from a household.', 'ITM', 'object.n.01', ['errand'], ['package']),
  syn('post_office.everyday.n.01', 'post_office', 'NOUN', 'Facility handling mail dispatch and parcel pickup.', 'LOC', 'entity.n.01', ['errand', 'place']),
  syn('passport.everyday.n.01', 'passport', 'NOUN', 'Government identity document required for international travel.', 'REF', 'entity.n.01', ['travel', 'document']),
  syn('itinerary.everyday.n.01', 'itinerary', 'NOUN', 'Planned schedule of stops, transport, and reservations.', 'REF', 'entity.n.01', ['travel', 'document']),

  // Health & Routines (10)
  syn('dentist.everyday.n.01', 'dentist', 'NOUN', 'Clinician providing oral exams, cleanings, and dental care.', 'PER', 'entity.n.01', ['health', 'contact']),
  syn('pharmacy.everyday.n.01', 'pharmacy', 'NOUN', 'Dispensary filling prescriptions and supplying medications.', 'LOC', 'entity.n.01', ['health', 'errand']),
  syn('prescription.everyday.n.01', 'prescription', 'NOUN', 'Authorized medication order from a healthcare provider.', 'REF', 'entity.n.01', ['health', 'document']),
  syn('checkup.everyday.n.01', 'checkup', 'NOUN', 'Routine preventive examination with a doctor or clinic.', 'EVN', 'entity.n.01', ['health', 'appointment']),
  syn('allergy.everyday.n.01', 'allergy', 'NOUN', 'Immune sensitivity to specific foods, pollen, or medications.', 'CND', 'entity.n.01', ['health']),
  syn('workout.everyday.n.01', 'workout', 'NOUN', 'Structured session of physical exercise.', 'EVN', 'entity.n.01', ['health', 'routine']),
  syn('sleep_schedule.everyday.n.01', 'sleep', 'NOUN', 'Restorative overnight period maintaining cognitive clarity.', 'BIO', 'entity.n.01', ['health', 'routine']),
  syn('hydration.everyday.n.01', 'hydration', 'NOUN', 'Maintaining adequate fluid intake throughout the day.', 'BIO', 'entity.n.01', ['health', 'routine']),
  syn('vitamins.everyday.n.01', 'vitamin', 'NOUN', 'Nutritional supplement supporting daily health.', 'ITM', 'object.n.01', ['health']),
  syn('clinic.everyday.n.01', 'clinic', 'NOUN', 'Outpatient facility providing medical consultation and treatment.', 'LOC', 'entity.n.01', ['health', 'place']),

  // Work, Calendar & Accounts (12)
  syn('calendar.everyday.n.01', 'calendar', 'NOUN', 'Chronological schedule tracking appointments and deadlines.', 'REF', 'entity.n.01', ['work', 'planning']),
  syn('deadline.everyday.n.01', 'deadline', 'NOUN', 'Latest date or time by which a deliverable must finish.', 'EVN', 'entity.n.01', ['work', 'planning']),
  syn('meeting.everyday.n.01', 'meeting', 'NOUN', 'Scheduled discussion between collaborators to align decisions.', 'EVN', 'entity.n.01', ['work']),
  syn('agenda.everyday.n.01', 'agenda', 'NOUN', 'Ordered list of topics planned for a meeting.', 'REF', 'entity.n.01', ['work', 'document']),
  syn('backlog.everyday.n.01', 'backlog', 'NOUN', 'Prioritized queue of tasks waiting to be scheduled.', 'CPT', 'entity.n.01', ['work', 'planning']),
  syn('checklist.everyday.n.01', 'checklist', 'NOUN', 'Verifiable list of steps ensuring nothing is omitted.', 'REF', 'entity.n.01', ['planning', 'document']),
  syn('credential_ref.everyday.n.01', 'credential_ref', 'NOUN', 'Safe vault pointer naming where an account secret lives without storing it.', 'ACC', 'entity.n.01', ['account', 'security']),
  syn('vault.everyday.n.01', 'vault', 'NOUN', 'Encrypted password manager or secure storage system.', 'ACC', 'entity.n.01', ['account', 'security']),
  syn('backup.everyday.n.01', 'backup', 'NOUN', 'Verified copy of important files preserved for recovery.', 'REF', 'entity.n.01', ['account', 'maintenance']),
  syn('passkey.everyday.n.01', 'passkey', 'NOUN', 'Phishing-resistant cryptographic sign-in reference.', 'ACC', 'entity.n.01', ['account', 'security']),
  syn('newsletter.everyday.n.01', 'newsletter', 'NOUN', 'Periodic email digest delivered to subscribers.', 'REF', 'entity.n.01', ['account', 'reading']),
  syn('bookmark.everyday.n.01', 'bookmark', 'NOUN', 'Saved reference link pointing to a useful resource.', 'REF', 'entity.n.01', ['planning', 'reference']),

  // Maintenance, Repairs & Contacts (8)
  syn('plumber.everyday.n.01', 'plumber', 'NOUN', 'Tradesperson specializing in pipes, drains, and water fixtures.', 'PER', 'entity.n.01', ['maintenance', 'contact']),
  syn('electrician.everyday.n.01', 'electrician', 'NOUN', 'Tradesperson installing and servicing electrical wiring.', 'PER', 'entity.n.01', ['maintenance', 'contact']),
  syn('filter.everyday.n.01', 'filter', 'NOUN', 'Replaceable cartridge cleaning air, water, or oil.', 'ITM', 'artifact.n.01', ['maintenance', 'household']),
  syn('toolbox.everyday.n.01', 'toolbox', 'NOUN', 'Portable case organizing hand tools for repairs.', 'ITM', 'artifact.n.01', ['maintenance']),
  syn('wrench.everyday.n.01', 'wrench', 'NOUN', 'Hand tool used to grip and turn nuts or fittings.', 'ITM', 'artifact.n.01', ['maintenance', 'tool']),
  syn('manual.everyday.n.01', 'manual', 'NOUN', 'Manufacturer guide explaining setup, operation, and care.', 'REF', 'entity.n.01', ['maintenance', 'document']),
  syn('neighbor.everyday.n.01', 'neighbor', 'NOUN', 'Person residing near one another in the same community.', 'PER', 'entity.n.01', ['contact', 'household']),
  syn('emergency_contact.everyday.n.01', 'emergency_contact', 'NOUN', 'Designated person to notify in urgent situations.', 'PER', 'entity.n.01', ['contact', 'health']),

  // Everyday Verbs (10)
  syn('schedule.everyday.v.01', 'schedule', 'VERB', 'Assign a task or appointment to a specific date and time.', 'EVN', 'act.v.01', ['planning'], ['book'], ['schedules', 'scheduled', 'scheduling']),
  syn('pay.everyday.v.01', 'pay', 'VERB', 'Transfer funds to settle a bill or purchase.', 'CPT', 'act.v.01', ['finance'], ['settle'], ['pays', 'paid', 'paying']),
  syn('renew.everyday.v.01', 'renew', 'VERB', 'Extend the active term of a subscription, policy, or license.', 'ACC', 'act.v.01', ['account', 'finance'], ['extend'], ['renews', 'renewed', 'renewing']),
  syn('repair.everyday.v.01', 'repair', 'VERB', 'Restore a damaged or malfunctioning item to working order.', 'CPT', 'act.v.01', ['maintenance'], ['fix'], ['repairs', 'repaired', 'repairing']),
  syn('restock.everyday.v.01', 'restock', 'VERB', 'Replenish depleted groceries or household supplies.', 'ITM', 'act.v.01', ['errand', 'household'], ['replenish'], ['restocks', 'restocked', 'restocking']),
  syn('cook.everyday.v.01', 'cook', 'VERB', 'Prepare food by combining and heating ingredients.', 'CPT', 'act.v.01', ['food', 'household'], ['prepare'], ['cooks', 'cooked', 'cooking']),
  syn('clean.everyday.v.01', 'clean', 'VERB', 'Remove dirt, clutter, or mess from a surface or space.', 'CPT', 'act.v.01', ['household', 'chore'], ['tidy'], ['cleans', 'cleaned', 'cleaning']),
  syn('file.everyday.v.01', 'file', 'VERB', 'Archive or submit a document in an organized record.', 'REF', 'act.v.01', ['document', 'finance'], ['archive'], ['files', 'filed', 'filing']),
  syn('cancel.everyday.v.01', 'cancel', 'VERB', 'Terminate a reservation, appointment, or recurring subscription.', 'EVN', 'act.v.01', ['planning', 'account'], ['abort'], ['cancels', 'canceled', 'canceling']),
  syn('deliver.everyday.v.01', 'deliver', 'VERB', 'Transport an item or parcel to its destination address.', 'ITM', 'act.v.01', ['errand'], ['drop_off'], ['delivers', 'delivered', 'delivering']),

  // Everyday Adjectives (8)
  syn('overdue.everyday.a.01', 'overdue', 'ADJ', 'Past the expected deadline or payment date.', 'EVN', 'state_property.a.01', ['finance', 'planning'], ['late']),
  syn('recurring.everyday.a.01', 'recurring', 'ADJ', 'Repeating on a regular calendar interval.', 'EVN', 'state_property.a.01', ['finance', 'routine'], ['periodic']),
  syn('urgent.everyday.a.01', 'urgent', 'ADJ', 'Requiring immediate attention before routine work.', 'CPT', 'state_property.a.01', ['planning'], ['pressing']),
  syn('perishable.everyday.a.01', 'perishable', 'ADJ', 'Subject to spoilage if not stored or used promptly.', 'ITM', 'state_property.a.01', ['food']),
  syn('shared.everyday.a.01', 'shared', 'ADJ', 'Accessible or co-owned by multiple household or team members.', 'CPT', 'state_property.a.01', ['household', 'work']),
  syn('archived.everyday.a.01', 'archived', 'ADJ', 'Preserved for historical reference rather than active daily use.', 'REF', 'state_property.a.01', ['document']),
  syn('offline.everyday.a.01', 'offline', 'ADJ', 'Disconnected from network services or remote sync.', 'CND', 'state_property.a.01', ['work', 'constraint']),
  syn('unopened.everyday.a.01', 'unopened', 'ADJ', 'Still sealed in original packaging or unread state.', 'ITM', 'state_property.a.01', ['household', 'errand']),
];

/**
 * Applies the everyday synset overlay non-destructively (never overwrites existing or locked seed synsets).
 */
export function applyEverydaySynsetsOverlay(
  lexicon: YggdrasilLexicalGraph,
): { added: number; skipped: number } {
  return lexicon.registerSynsetOverlay(EVERYDAY_YGGDRASIL_SYNSETS, {
    overwriteExisting: false,
  });
}
