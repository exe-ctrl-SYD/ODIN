// @target: /apps/observatory/chatLoop.mjs | @lang: javascript | @theory: Automata Theory & Dialogue Safety
// @intent: Input sanitization, prompt-injection neutralization, intent & follow-up routing, auto-learn candidate extraction, LM reply hardening, and bounded chat session memory for Odin Observatory.

import fs from 'node:fs';
import path from 'node:path';

const INVISIBLE_UNICODE_RE = /[\u200B-\u200D\uFEFF\u00AD]/g;
const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

const CONVERSATIONAL_VOCATIVE_RE =
  /^(?:(?:hey|hi|hello|yo|ok|okay)\s+)?odin(?:\s*[,:!-]\s*|\s+)(.+)$/i;
const LEADING_GREETING_PREFIX_RE =
  /^(?:hey|hi|hello|greetings|yo)(?:\s+odin)?(?:\s*[,!.-]\s*|\s+)(.+)$/i;

const ELONGATED_GREETING_RULES = [
  [/\bhe+l+o+\b/gi, 'hello'],
  [/\bhe+y+\b/gi, 'hey'],
  [/\bhi{2,}\b/gi, 'hi'],
  [/\byo{2,}\b/gi, 'yo'],
  [/\bthan+k+s+\b/gi, 'thanks'],
  [/\boka+y+\b/gi, 'okay'],
  [/\bby+e+\b/gi, 'bye'],
  [/\bplea+se+\b/gi, 'please'],
];

const KNOWN_SOCIAL_WORDS = new Set([
  'hello', 'hey', 'hi', 'yo', 'greetings', 'hola', 'howdy', 'sup',
  'thanks', 'thank', 'thx', 'ty', 'bye', 'goodbye', 'cya',
  'ok', 'okay', 'cool', 'nice', 'great', 'awesome', 'sure', 'yes', 'yeah', 'yep', 'no', 'nope',
  'help', 'status', 'recap', 'odin', 'please',
]);

const GREETING_ONLY_RE =
  /^(?:hello|hi|hey|yo|greetings|good\s+(?:morning|afternoon|evening|day)|howdy|sup|hola)(?:\s+(?:there|odin|everyone|buddy|friend))?(?:\s+how\s+(?:are\s+you|is\s+it\s+going|do\s+you\s+do|you\s+doing))?[!?.\s]*$/i;
const FAREWELL_ONLY_RE =
  /^(?:bye|goodbye|see\s+you(?:\s+(?:later|soon))?|later|good\s+night|take\s+care|cya)(?:\s+odin)?[!?.\s]*$/i;
const THANKS_ONLY_RE =
  /^(?:thanks?(?:\s+(?:a\s+lot|so\s+much|very\s+much))?|thank\s+you(?:\s+(?:so\s+much|very\s+much))?|thx|ty|appreciated|much\s+appreciated)(?:\s+odin)?[!?.\s]*$/i;
const ACK_ONLY_RE =
  /^(?:ok|okay|k|kk|got\s+it|understood|makes\s+sense|sounds\s+good|all\s+good|cool|nice|great|awesome|perfect|alright|right|sure|yep|yeah|yes|nope|no\s+worries)(?:\s+odin)?[!?.\s]*$/i;
const IDENTITY_ONLY_RE =
  /^(?:who\s+are\s+you|what\s+are\s+you|tell\s+me\s+about\s+yourself|introduce\s+yourself|how\s+do\s+you\s+work|what\s+is\s+odin)[?!.\s]*$/i;
const HELP_ONLY_RE =
  /^(?:help|commands?|how\s+(?:do\s+i|can\s+i)\s+(?:use\s+(?:you|this|odin)|talk\s+to\s+you)|what\s+can\s+you\s+do|what\s+do\s+you\s+do)[?!.\s]*$/i;
const STATUS_ONLY_RE =
  /^(?:(?:vault|system|odin)\s+status|status|how\s+many\s+(?:cards|links|synsets|concepts|whispers)(?:\s+are)?(?:\s+in\s+(?:the\s+)?(?:vault|lexicon|yggdrasil|memory))?|what\s+(?:is\s+in\s+the\s+vault|do\s+you\s+know|workspace\s+is\s+this))[?!.\s]*$/i;
const RECAP_ONLY_RE =
  /^(?:what\s+did\s+we\s+(?:just\s+)?talk\s+about|summarize\s+(?:our\s+)?(?:chat|conversation)|recap|chat\s+history|what\s+have\s+we\s+discussed)[?!.\s]*$/i;

const EXPLICIT_FOLLOWUP_RE =
  /^(?:tell\s+me\s+more(?:\s+about\s+(?:it|that|this|them))?|elaborate(?:\s+on\s+(?:it|that|this))?|explain\s+(?:that|it|more|further)|go\s+on|continue|why|how\s+so|what\s+else(?:\s+about\s+(?:it|that|this))?|and\s+what\s+about\s+(?:it|that|them)|more\s+details?(?:\s+please)?)[?!.\s]*$/i;

const REFERENTIAL_PRONOUN_RE = /\b(?:it|its|they|them|their|that|this|he|she|his|her)\b/i;

const CONTRACTED_SUFFIX_RE = /([a-zA-Z])(?:'|’)(?:t|re|ve|ll|d|m|s)\b/g;
const IRREGULAR_CONTRACTION_MAP = {
  "don't": 'do',
  "doesn't": 'does',
  "didn't": 'did',
  "can't": 'can',
  "cannot": 'can',
  "won't": 'will',
  "wouldn't": 'would',
  "couldn't": 'could',
  "shouldn't": 'should',
  "isn't": 'is',
  "aren't": 'are',
  "wasn't": 'was',
  "weren't": 'were',
  "haven't": 'have',
  "hasn't": 'has',
  "hadn't": 'had',
  "i'm": 'i',
  "you're": 'you',
  "we're": 'we',
  "they're": 'they',
  "it's": 'it',
  "that's": 'that',
  "what's": 'what',
  "who's": 'who',
  "where's": 'where',
  "when's": 'when',
  "why's": 'why',
  "how's": 'how',
  "here's": 'here',
  "there's": 'there',
  "let's": 'let',
  im: 'i',
  ive: 'i',
  youre: 'you',
  dont: 'do',
  cant: 'can',
  wont: 'will',
  didnt: 'did',
  doesnt: 'does',
  isnt: 'is',
  arent: 'are',
  wasnt: 'was',
  werent: 'were',
  havent: 'have',
  hasnt: 'has',
  hadnt: 'had',
  wouldnt: 'would',
  couldnt: 'could',
  shouldnt: 'should',
  thats: 'that',
  whats: 'what',
  gonna: 'going',
  wanna: 'want',
};

export const EXTRA_NON_CONTENT_WORDS = new Set([
  'the', 'and', 'for', 'but', 'nor', 'yet', 'not', 'all', 'out', 'one', 'two', 'our', 'from', 'with', 'into', 'onto', 'upon', 'about', 'after', 'over', 'under', 'than', 'then',
  'what', 'which', 'who', 'whom', 'whose', 'where', 'when', 'why', 'how', 'that', 'this', 'these', 'those',
  'do', 'does', 'did', 'is', 'are', 'was', 'were', 'be', 'am', 'being', 'been',
  'have', 'has', 'had', 'can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must',
  'yes', 'yeah', 'yep', 'nah', 'nope', 'okay', 'ok', 'hi', 'hey', 'yo',
  'let', 'lets', 'got', 'get', 'gets', 'getting', 'put', 'set', 'say', 'says', 'said',
  'make', 'makes', 'made', 'take', 'takes', 'took', 'give', 'gives', 'gave',
  'know', 'knows', 'knew', 'think', 'thinks', 'thought', 'want', 'wants', 'wanted',
  'need', 'needs', 'needed', 'use', 'uses', 'used', 'using', 'try', 'tries', 'tried',
  'very', 'really', 'just', 'also', 'well', 'much', 'many', 'more', 'most', 'some', 'any',
  'here', 'there', 'now', 'then', 'only', 'even', 'still', 'back', 'too', 'own',
  'its', 'it', 'you', 'your', 'yours', 'me', 'my', 'mine', 'we', 'us', 'our', 'ours',
  'he', 'him', 'his', 'she', 'her', 'hers', 'they', 'them', 'theirs',
  'im', 'ive', 'youre', 'dont', 'cant', 'wont', 'didnt', 'doesnt', 'isnt', 'arent',
  'wasnt', 'werent', 'havent', 'hasnt', 'hadn', 'wouldnt', 'couldnt', 'shouldnt',
  'thats', 'whats', 'gonna', 'wanna', 'gotta', 'kinda', 'sorta',
  'thing', 'things', 'stuff', 'together', 'actually', 'basically', 'literally',
  'maybe', 'probably', 'someone', 'something', 'anything', 'everything', 'nothing', 'everyone',
  'another', 'other', 'different',
  'aren', 'isn', 'wasn', 'weren', 'doesn', 'didn', 'haven', 'hasn', 'hadn', 'wouldn', 'couldn', 'shouldn',
]);

const NON_NAME_WORDS = new Set([
  'odin', 'ready', 'going', 'gonna', 'here', 'good', 'fine', 'happy', 'sorry', 'trying',
  'uploading', 'not', 'just', 'a', 'an', 'the', 'male', 'female', 'learning', 'sure',
  'back', 'testing', 'asking', 'curious', 'confused', 'bored', 'tired', 'fine', 'well',
]);

const COMMON_LONG_WORDS = new Set([
  'mysterious', 'different', 'difficult', 'question', 'character', 'remember', 'understand',
  'something', 'learning', 'together', 'important', 'because', 'thought', 'through',
  'between', 'without', 'another', 'believe', 'pronoun', 'sentence', 'definition',
  'knowledge', 'mystery', 'murder', 'circumstance', 'everything', 'available', 'actually',
  'probably', 'favorite', 'wonderful', 'terrible', 'surprise', 'possible', 'business',
  'computer', 'language', 'evidence', 'suspect',
]);

export function sanitizeChatInput(rawMessage, { maxChars = 8000 } = {}) {
  let text = String(rawMessage ?? '');
  text = text.replace(INVISIBLE_UNICODE_RE, '').replace(CONTROL_CHARS_RE, '');
  text = text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();

  let truncated = false;
  if (text.length > maxChars) {
    text = text.slice(0, maxChars).trim();
    truncated = true;
  }

  if (!text) {
    return {
      text: '',
      cleanText: '',
      normalizedForIntent: '',
      truncated,
      isEmpty: true,
      isNoise: false,
    };
  }

  let normalizedForIntent = text.toLowerCase();
  for (const [pattern, replacement] of ELONGATED_GREETING_RULES) {
    normalizedForIntent = normalizedForIntent.replace(pattern, replacement);
  }
  normalizedForIntent = normalizedForIntent.replace(/\s+/g, ' ').trim();

  const alnumOnly = text.replace(/[^a-zA-Z0-9]/g, '');
  let isNoise = alnumOnly.length === 0;

  if (!isNoise && !/\s/.test(normalizedForIntent)) {
    const bare = normalizedForIntent.replace(/^[!?.,;:'"()[\]{}]+|[!?.,;:'"()[\]{}]+$/g, '');
    if (bare && !KNOWN_SOCIAL_WORDS.has(bare) && !bare.startsWith('@') && !bare.includes('-')) {
      if (/(.)\1{5,}/i.test(bare)) {
        isNoise = true;
      } else if (/^[a-z]{6,}$/i.test(bare)) {
        const noVowels = !/[aeiouy]/i.test(bare);
        const consonantRun = /[^aeiouy]{6,}/i.test(bare);
        const keyboardMash = /^(?:asdf|qwer|zxcv|hjkl|uiop|fghj|dfgh|vbnm)/i.test(bare);
        if (noVowels || consonantRun || keyboardMash) {
          isNoise = true;
        }
      }
    }
  }

  return {
    text,
    cleanText: text,
    normalizedForIntent,
    truncated,
    isEmpty: false,
    isNoise,
  };
}

export function guardPromptText(text, maxLen = 1200) {
  let clean = String(text ?? '')
    .replace(INVISIBLE_UNICODE_RE, '')
    .replace(CONTROL_CHARS_RE, '')
    .replace(/<\|(?:im_start|im_end|system|assistant|user|endoftext)\|>/gi, ' ')
    .replace(/\[\/?INST\]|<<\/?SYS>>/gi, ' ')
    .replace(/^(system|assistant|developer|user|human)\s*:/gim, '[$1]:')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (clean.length > maxLen) {
    clean = clean.slice(0, maxLen).trim();
  }
  return clean;
}

export function sanitizeLoopbackChatReply(rawReply, { userPrompt = '' } = {}) {
  let text = String(rawReply ?? '');
  text = text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<\|(?:im_start|im_end|system|assistant|user|endoftext)\|>/gi, '')
    .replace(/\[\/?INST\]|<<\/?SYS>>/gi, '')
    .replace(/\r\n?/g, '\n')
    .trim();

  // Cut off hallucinated multi-turn self-continuations emitted by tiny models
  const continuationIdx = text.search(/\n(?:User|Human|Assistant|Odin|System)\s*:/i);
  if (continuationIdx > 0) {
    text = text.slice(0, continuationIdx).trim();
  }

  // Remove leaked prompt boilerplate lines
  const filteredLines = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (
      /^RECENT CONVERSATION\s*:?$/i.test(trimmed) ||
      /^User Question\s*:/i.test(trimmed) ||
      /^Answer concisely using ONLY/i.test(trimmed) ||
      /^Respond naturally and concisely as Odin/i.test(trimmed) ||
      /^You are Odin\s*\(/i.test(trimmed)
    ) {
      continue;
    }
    filteredLines.push(line);
  }
  text = filteredLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  if (!text) {
    return { ok: false, text: '', reason: 'degenerate_or_empty_lm_reply' };
  }

  // Detect degenerate consecutive repetition loops
  const clauses = text
    .split(/(?<=[.!?\n])\s+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 20);
  if (clauses.length >= 3) {
    let consecutive = 1;
    for (let i = 1; i < clauses.length; i += 1) {
      if (clauses[i] === clauses[i - 1]) {
        consecutive += 1;
        if (consecutive >= 3) {
          return { ok: false, text: '', reason: 'degenerate_or_empty_lm_reply' };
        }
      } else {
        consecutive = 1;
      }
    }
  }

  // Detect pure prompt echo (>85% overlap for substantial prompts)
  const cleanPrompt = String(userPrompt ?? '').trim().toLowerCase();
  const cleanReply = text.toLowerCase();
  if (cleanPrompt.length >= 24 && (cleanReply === cleanPrompt || (cleanReply.startsWith(cleanPrompt) && cleanReply.length <= cleanPrompt.length * 1.15))) {
    return { ok: false, text: '', reason: 'degenerate_or_empty_lm_reply' };
  }

  return { ok: true, text };
}

export function extractUserProfileUpdates(rawText, existingProfile = null) {
  const text = String(rawText ?? '').trim();
  if (!text) return null;
  const patch = {};

  const nameMatch =
    /\b(?:my\s+name\s+is|call\s+me)\s+([A-Za-z][A-Za-z-]{1,19})\b/i.exec(text) ??
    /\b(?:i\s+am|i'm|im)\s+([A-Z][a-z]{1,19})\b/.exec(text);
  if (nameMatch && nameMatch[1]) {
    const rawName = nameMatch[1].trim();
    const lowName = rawName.toLowerCase();
    if (!NON_NAME_WORDS.has(lowName) && !EXTRA_NON_CONTENT_WORDS.has(lowName)) {
      patch.name = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    }
  }

  const pronMatch = /\b(?:my\s+)?pronouns\s+(?:are|is)\s+([a-z]{1,6}\s*\/\s*[a-z]{1,6})\b/i.exec(text);
  if (pronMatch && pronMatch[1]) {
    patch.pronouns = pronMatch[1].toLowerCase().replace(/\s+/g, '');
  }

  const firstPersonGender = /\b(?:i\s+am\s+(?:a\s+)?|i'm\s+(?:a\s+)?|im\s+(?:a\s+)?)(male|female|man|woman|non-?binary)\b/i.exec(text);
  const selfName = typeof existingProfile?.name === 'string' && existingProfile.name.trim() ? existingProfile.name.trim() : '';
  const escapedSelfName = selfName ? selfName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
  const selfNamedGender =
    !firstPersonGender && escapedSelfName
      ? new RegExp(`\\b${escapedSelfName}\\s+is\\s+(?:a\\s+)?(male|female|man|woman|non-?binary)\\b`, 'i').exec(text)
      : null;
  const contextualGender =
    !firstPersonGender && !selfNamedGender && patch.pronouns
      ? /\b(?:is\s+a\s+)(male|female|man|woman|non-?binary)\b/i.exec(text)
      : null;
  const genderMatch = firstPersonGender ?? selfNamedGender ?? contextualGender;
  if (genderMatch && genderMatch[1]) {
    const g = genderMatch[1].toLowerCase();
    patch.gender = g;
    if (!patch.pronouns) {
      if (g === 'male' || g === 'man') patch.pronouns = 'he/him';
      else if (g === 'female' || g === 'woman') patch.pronouns = 'she/her';
    }
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

export function verifyLmChatReply(
  replyText,
  { userProfile = null, expectedConcept = null, isToolReply = false } = {},
) {
  let text = String(replyText ?? '').trim();
  if (!text) return { ok: false, text: '', reason: 'empty_reply' };

  if (userProfile?.name) {
    const escapedName = userProfile.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const claimRe = new RegExp(`\\b(?:my\\s+name\\s+is|i\\s+am|i'm|call\\s+me)\\s+${escapedName}\\b`, 'i');
    if (claimRe.test(text)) {
      return { ok: false, text, reason: 'identity_bleed' };
    }
  }

  if (userProfile?.pronouns) {
    const p = userProfile.pronouns.toLowerCase();
    if (p.startsWith('he/')) {
      text = text
        .replace(/\bhe\/she\b/gi, 'he')
        .replace(/\bhim\/her\b/gi, 'him')
        .replace(/\bhis\/her\b/gi, 'his')
        .replace(/\bhimself\/herself\b/gi, 'himself');
    } else if (p.startsWith('she/')) {
      text = text
        .replace(/\bhe\/she\b/gi, 'she')
        .replace(/\bhim\/her\b/gi, 'her')
        .replace(/\bhis\/her\b/gi, 'her')
        .replace(/\bhimself\/herself\b/gi, 'herself');
    } else if (p.startsWith('they/')) {
      text = text
        .replace(/\bhe\/she\b/gi, 'they')
        .replace(/\bhim\/her\b/gi, 'them')
        .replace(/\bhis\/her\b/gi, 'their')
        .replace(/\bhimself\/herself\b/gi, 'themselves');
    }
  }

  if (isToolReply) {
    text = text.replace(/\bCONCEPT:([a-z0-9_]+)\.\d+\b/gi, (_m, lemma) => lemma.replace(/_/g, ' '));
  }

  if (expectedConcept?.definition) {
    const defWords = Array.from(
      new Set(
        String(expectedConcept.definition)
          .toLowerCase()
          .split(/[^a-z]+/)
          .filter((w) => w.length >= 4 && !EXTRA_NON_CONTENT_WORDS.has(w)),
      ),
    );
    if (defWords.length >= 2) {
      const replyWords = String(text)
        .toLowerCase()
        .split(/[^a-z]+/)
        .filter((w) => w.length >= 4);
      const hasOverlap = defWords.some((dw) =>
        replyWords.some((rw) => rw === dw || rw.slice(0, 4) === dw.slice(0, 4)),
      );
      if (!hasOverlap) {
        return { ok: false, text, reason: 'concept_gloss_drift' };
      }
    }
  }

  return { ok: true, text };
}

export function classifyChatTurnIntent(
  sanitized,
  { history = [], lastFocalNuid = null, lastFocalTitle = null } = {},
) {
  if (!sanitized || sanitized.isEmpty) {
    return { intent: 'vault_query', subIntent: null, strippedQuery: '', carryFocalNuid: null };
  }
  if (sanitized.isNoise) {
    return { intent: 'noise', subIntent: 'noise', strippedQuery: sanitized.cleanText, carryFocalNuid: null };
  }

  const rawNorm = sanitized.normalizedForIntent;
  let strippedQuery = sanitized.cleanText;

  // Strip leading greeting and/or vocative ("hello, Odin my name is Damean." -> "my name is Damean.")
  const stripGreetingAndVocative = (input) => {
    let cur = input;
    const greetMatch = LEADING_GREETING_PREFIX_RE.exec(cur);
    if (greetMatch && greetMatch[1]) {
      const rest = greetMatch[1].trim();
      const restLow = rest.toLowerCase();
      if (
        !restLow.startsWith('there') &&
        !restLow.startsWith('how are you') &&
        !restLow.startsWith('how is it going') &&
        !restLow.startsWith('how you doing') &&
        rest.length >= 3
      ) {
        cur = rest;
      }
    }
    const vocMatch = CONVERSATIONAL_VOCATIVE_RE.exec(cur);
    if (vocMatch && vocMatch[1]) {
      cur = vocMatch[1].trim();
    }
    return cur;
  };

  strippedQuery = stripGreetingAndVocative(sanitized.cleanText);
  const checkNorm = stripGreetingAndVocative(rawNorm);

  if (GREETING_ONLY_RE.test(rawNorm) || GREETING_ONLY_RE.test(checkNorm)) {
    return { intent: 'conversational', subIntent: 'greeting', strippedQuery: '', carryFocalNuid: null };
  }
  if (FAREWELL_ONLY_RE.test(rawNorm) || FAREWELL_ONLY_RE.test(checkNorm)) {
    return { intent: 'conversational', subIntent: 'farewell', strippedQuery: '', carryFocalNuid: null };
  }
  if (THANKS_ONLY_RE.test(rawNorm) || THANKS_ONLY_RE.test(checkNorm)) {
    return { intent: 'conversational', subIntent: 'thanks', strippedQuery: '', carryFocalNuid: null };
  }
  if (ACK_ONLY_RE.test(rawNorm) || ACK_ONLY_RE.test(checkNorm)) {
    return { intent: 'conversational', subIntent: 'ack', strippedQuery: '', carryFocalNuid: null };
  }
  if (IDENTITY_ONLY_RE.test(rawNorm) || IDENTITY_ONLY_RE.test(checkNorm)) {
    return { intent: 'conversational', subIntent: 'identity', strippedQuery: '', carryFocalNuid: null };
  }
  if (HELP_ONLY_RE.test(rawNorm) || HELP_ONLY_RE.test(checkNorm)) {
    return { intent: 'conversational', subIntent: 'help', strippedQuery: '', carryFocalNuid: null };
  }
  if (STATUS_ONLY_RE.test(rawNorm) || STATUS_ONLY_RE.test(checkNorm)) {
    return { intent: 'conversational', subIntent: 'status', strippedQuery: '', carryFocalNuid: null };
  }
  if (RECAP_ONLY_RE.test(rawNorm) || RECAP_ONLY_RE.test(checkNorm)) {
    return { intent: 'conversational', subIntent: 'recap', strippedQuery: '', carryFocalNuid: null };
  }

  // Task & Source Box tool routing
  if (/^(?:ok(?:ay)?\s+then\s+|so\s+)?(?:i\s+have\s+a\s+task\s+for\s+you|i\s+want\s+to\s+give\s+you\s+a\s+task)[?!.\s]*$/i.test(checkNorm)) {
    return { intent: 'conversational', subIntent: 'task_prompt', strippedQuery: '', carryFocalNuid: null };
  }
  if (/^(?:organize|group|box|sort)\s+(?:the\s+)?(?:vault|cards)(?:\s+by\s+source)?[?!.\s]*$/i.test(checkNorm) || /^organize\s+by\s+source[?!.\s]*$/i.test(checkNorm)) {
    return { intent: 'tool_request', subIntent: 'organize_sources', strippedQuery, carryFocalNuid: null };
  }
  if (
    /^(?:how(?:'s|\s+is)\s+(?:the\s+|my\s+)?task(?:\s+going)?|task\s+status|what\s+(?:have\s+you\s+found|did\s+the\s+task\s+find|are\s+(?:the\s+)?task\s+findings)|show\s+(?:me\s+)?(?:the\s+)?tasks?|list\s+tasks?)[?!.\s]*$/i.test(checkNorm)
  ) {
    return { intent: 'tool_request', subIntent: 'task_status', strippedQuery, carryFocalNuid: null };
  }
  if (/^(?:step\s+(?:the\s+)?task|work\s+on\s+(?:the\s+)?task|continue\s+(?:the\s+)?task|run\s+(?:the\s+)?next\s+task\s+step|advance\s+(?:the\s+)?task)[?!.\s]*$/i.test(checkNorm)) {
    return { intent: 'tool_request', subIntent: 'task_step', strippedQuery, carryFocalNuid: null };
  }
  if (/^(?:pause|hold)\s+(?:the\s+)?task(?:\s+(.+))?[?!.\s]*$/i.test(checkNorm)) {
    const m = /^(?:pause|hold)\s+(?:the\s+)?task(?:\s+(.+))?[?!.\s]*$/i.exec(strippedQuery);
    return { intent: 'tool_request', subIntent: 'task_control', action: 'pause', target: m?.[1]?.trim() || null, strippedQuery, carryFocalNuid: null };
  }
  if (/^(?:resume|unpause|restart)\s+(?:the\s+)?task(?:\s+(.+))?[?!.\s]*$/i.test(checkNorm)) {
    const m = /^(?:resume|unpause|restart)\s+(?:the\s+)?task(?:\s+(.+))?[?!.\s]*$/i.exec(strippedQuery);
    return { intent: 'tool_request', subIntent: 'task_control', action: 'resume', target: m?.[1]?.trim() || null, strippedQuery, carryFocalNuid: null };
  }
  if (/^(?:cancel|stop|abort)\s+(?:the\s+)?task(?:\s+(.+))?[?!.\s]*$/i.test(checkNorm)) {
    const m = /^(?:cancel|stop|abort)\s+(?:the\s+)?task(?:\s+(.+))?[?!.\s]*$/i.exec(strippedQuery);
    return { intent: 'tool_request', subIntent: 'task_control', action: 'cancel', target: m?.[1]?.trim() || null, strippedQuery, carryFocalNuid: null };
  }
  if (/^(?:approve|apply|accept)\s+(?:the\s+)?(?:low[- ]confidence\s+|staged\s+)?task\s+(?:changes?|discoveries?|findings?)[?!.\s]*$/i.test(checkNorm)) {
    return { intent: 'tool_request', subIntent: 'task_control', action: 'approve', target: null, strippedQuery, carryFocalNuid: null };
  }
  if (/^(?:dismiss|reject|discard)\s+(?:the\s+)?(?:low[- ]confidence\s+|staged\s+)?task\s+(?:changes?|discoveries?|findings?)[?!.\s]*$/i.test(checkNorm)) {
    return { intent: 'tool_request', subIntent: 'task_control', action: 'dismiss', target: null, strippedQuery, carryFocalNuid: null };
  }
  const taskCreateMatch =
    /^(?:(?:can|could|would)\s+you\s+(?:please\s+)?|(?:i(?:'d|\s+would)\s+like\s+(?:you\s+)?to\s+)|(?:please\s+)|(?:help\s+me\s+))?(?:your\s+task\s+is(?:\s+to)?|i\s+have\s+a\s+task\s+for\s+you\s*[:,-]\s*(?:to\s+)?|new\s+task\s*[:,-]\s*|task\s*:\s*|work\s+on\s+solving\s+|investigate\s+)(.+)$/i.exec(strippedQuery);
  if (taskCreateMatch && taskCreateMatch[1]) {
    const cleanGoal = taskCreateMatch[1].trim().replace(/[?.!\s]+$/, '');
    if (cleanGoal.length >= 4) {
      return {
        intent: 'tool_request',
        subIntent: 'task_create',
        goal: cleanGoal,
        mode: null,
        strippedQuery,
        carryFocalNuid: null,
      };
    }
  }
  const naturalTaskMatch =
    !/^(?:create|add|make)\s+(?:a\s+)?(?:new\s+)?card\b/i.test(strippedQuery) &&
    /^(?:(?:can|could|would)\s+you\s+(?:please\s+)?|(?:i(?:'d|\s+would)\s+like\s+(?:you\s+)?to\s+)|(?:please\s+)|(?:help\s+me\s+))?(learn(?:\s+about|\s+the)?|study|research|make\s+up|invent|worldbuild|build|design|create|solve)\s+(.+)$/i.exec(strippedQuery);
  if (naturalTaskMatch && naturalTaskMatch[1] && naturalTaskMatch[2]) {
    const verb = naturalTaskMatch[1].trim().toLowerCase();
    const cleanRest = naturalTaskMatch[2].trim().replace(/[?.!\s]+$/, '');
    const fullGoal = `${verb} ${cleanRest}`.trim();
    if (cleanRest.length >= 3 && !/^(?:a|the)\s+card\b/i.test(cleanRest)) {
      const mode = /^(?:learn|study|research)/i.test(verb)
        ? 'learn'
        : /^(?:make\s+up|invent|worldbuild|build|design|create)/i.test(verb)
          ? 'create'
          : 'investigate';
      return {
        intent: 'tool_request',
        subIntent: 'task_create',
        goal: fullGoal,
        mode,
        strippedQuery,
        carryFocalNuid: null,
      };
    }
  }

  // Tool request detection before vault grounding
  if (
    /\b(?:what\s+(?:(?:do\s+)?you\s+want\s+to|would\s+you\s+like\s+to|are\s+you\s+curious\s+to)\s+learn|what\s+are\s+you\s+curious\s+about|what(?:'s|\s+is)\s+in\s+(?:your\s+)?whispers?|show\s+(?:me\s+)?(?:your\s+)?whispers?|list\s+(?:pending\s+)?whispers?|pending\s+whispers?|learning\s+agenda)\b/i.test(checkNorm)
  ) {
    return { intent: 'tool_request', subIntent: 'learning_agenda', strippedQuery, carryFocalNuid: null };
  }
  if (
    /\b(?:scan\s+(?:for\s+)?(?:whispers?|gaps?)|find\s+(?:knowledge\s+)?gaps\s+in\s+(?:the\s+)?vault)\b/i.test(checkNorm)
  ) {
    return { intent: 'tool_request', subIntent: 'whisper_scan', strippedQuery, carryFocalNuid: null };
  }
  const pathMatch =
    /^(?:find\s+(?:the\s+)?)?(?:shortest\s+)?path\s+(?:from|between)\s+["']?(.+?)["']?\s+(?:to|and)\s+["']?(.+?)["']?[?!.\s]*$/i.exec(strippedQuery) ??
    /^how\s+(?:is|are)\s+["']?(.+?)["']?\s+(?:connected|linked|related)\s+to\s+["']?(.+?)["']?[?!.\s]*$/i.exec(strippedQuery);
  if (pathMatch && pathMatch[1] && pathMatch[2]) {
    return {
      intent: 'tool_request',
      subIntent: 'huginn_path',
      from: pathMatch[1].trim(),
      to: pathMatch[2].trim(),
      strippedQuery,
      carryFocalNuid: null,
    };
  }
  const parentsMatch =
    /^(?:show\s+|list\s+|find\s+|what\s+are\s+(?:the\s+)?)?(?:parents|neighbors|links|connections)\s+(?:of|for|to)\s+["']?(.+?)["']?[?!.\s]*$/i.exec(strippedQuery);
  if (parentsMatch && parentsMatch[1]) {
    return {
      intent: 'tool_request',
      subIntent: 'huginn_parents',
      target: parentsMatch[1].trim(),
      strippedQuery,
      carryFocalNuid: null,
    };
  }
  const createCardMatch =
    /^(?:create|add|make)\s+(?:a\s+)?(?:new\s+)?card\s+(?:for|called|named)\s+["']?([^"':]+?)["']?(?:\s*[:\-]\s*(.+))?$/i.exec(strippedQuery) ??
    /^remember\s+that\s+([A-Z][a-zA-Z0-9 _-]{1,36}?)\s+(?:is|are|was|were)\s+(.+)$/.exec(strippedQuery);
  if (createCardMatch && createCardMatch[1]) {
    return {
      intent: 'tool_request',
      subIntent: 'mimir_create_card',
      title: createCardMatch[1].trim(),
      content: (createCardMatch[2] ?? '').trim(),
      strippedQuery,
      carryFocalNuid: null,
    };
  }
  const linkMatch =
    /^(?:link|connect)\s+["']?(.+?)["']?\s+(?:to|with)\s+["']?(.+?)["']?(?:\s+(?:as|via|with|rel)\s+([a-z0-9_ -]{2,28}))?[?!.\s]*$/i.exec(strippedQuery);
  if (linkMatch && linkMatch[1] && linkMatch[2]) {
    return {
      intent: 'tool_request',
      subIntent: 'mimir_create_link',
      from: linkMatch[1].trim(),
      to: linkMatch[2].trim(),
      rel: (linkMatch[3] ?? 'related_to').trim().toLowerCase().replace(/\s+/g, '_'),
      strippedQuery,
      carryFocalNuid: null,
    };
  }
  if (/^(?:undo\s+(?:last\s+(?:change|edit|action|batch)|that)|revert\s+last\s+(?:change|edit))[?!.\s]*$/i.test(checkNorm)) {
    return { intent: 'tool_request', subIntent: 'mimir_undo', strippedQuery, carryFocalNuid: null };
  }
  if (/^(?:(?:show|run|get|what\s+is)\s+(?:your\s+)?)?(?:norn\s+plan|your\s+plan|show\s+(?:your\s+)?goals?|plan\s+next\s+steps)[?!.\s]*$/i.test(checkNorm)) {
    return { intent: 'tool_request', subIntent: 'norn_plan', strippedQuery, carryFocalNuid: null };
  }
  const conceptTargetOf = (raw) => {
    const t = String(raw ?? '')
      .replace(/\b(?:the|staged|proposals?)\b/gi, ' ')
      .replace(/[?!.\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return t || null;
  };
  if (
    /^(?:what|which)\s+concepts?\s+(?:have\s+you\s+|did\s+you\s+)?(?:noticed?|spotted|found|staged|learned?)\b/i.test(checkNorm) ||
    /^(?:show|list|scan\s+for|find)\s+(?:(?:the|new|staged)\s+)*concepts?(?:\s+proposals?)?[?!.\s]*$/i.test(checkNorm) ||
    /^concept\s+proposals?[?!.\s]*$/i.test(checkNorm)
  ) {
    return { intent: 'tool_request', subIntent: 'concept_proposals', strippedQuery, carryFocalNuid: null };
  }
  const conceptApplyMatch = /^(?:apply|accept|commit)\s+(?:the\s+)?(?:staged\s+)?concepts?(?:\s+proposals?)?(?:\s+(.+))?$/i.exec(strippedQuery);
  if (conceptApplyMatch) {
    return {
      intent: 'tool_request',
      subIntent: 'concept_apply',
      target: conceptTargetOf(conceptApplyMatch[1]),
      strippedQuery,
      carryFocalNuid: null,
    };
  }
  const conceptDismissMatch = /^(?:dismiss|reject|ignore|discard)\s+(?:the\s+)?(?:staged\s+)?concepts?(?:\s+proposals?)?(?:\s+(.+))?$/i.exec(strippedQuery);
  if (conceptDismissMatch) {
    return {
      intent: 'tool_request',
      subIntent: 'concept_dismiss',
      target: conceptTargetOf(conceptDismissMatch[1]),
      strippedQuery,
      carryFocalNuid: null,
    };
  }
  const valkMatch =
    /^(?:run\s+(?:a\s+)?)?valkyrie\s+(?:check|fork|audit)(?:\s+on)?(?:\s+["']?(.+?)["']?)?[?!.\s]*$/i.exec(strippedQuery) ??
    /^test\s+hypothesis(?:\s+on)?\s+["']?(.+?)["']?[?!.\s]*$/i.exec(strippedQuery);
  if (valkMatch) {
    const commit = /\b(?:apply|commit|promote)\b/i.test(strippedQuery);
    const rawTarget = (valkMatch[1] ?? '')
      .replace(/\b(?:and\s+)?(?:apply|commit|promote)\b/gi, '')
      .trim();
    return {
      intent: 'tool_request',
      subIntent: 'valkyrie_fork',
      target: rawTarget || null,
      commit,
      strippedQuery,
      carryFocalNuid: null,
    };
  }
  if (/^(?:run\s+(?:a\s+)?sleep\s+(?:step|cycle)|step\s+sleep\s+cycle|consolidate\s+memory)[?!.\s]*$/i.test(checkNorm)) {
    return { intent: 'tool_request', subIntent: 'sleep_step', strippedQuery, carryFocalNuid: null };
  }

  const WEEKDAY_PROPER_IGNORE = new Set([
    'odin', 'i', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  ]);
  const hasExternalProperOrCodeTerm = (rawText) => {
    if (/\b[a-zA-Z]+-\d+[a-zA-Z0-9]*\b|\b\w*\d+\w*\b/.test(rawText)) return true;
    const sents = String(rawText ?? '').split(/(?<=[.!?])\s+/);
    for (const s of sents) {
      const words = s.trim().split(/\s+/).filter(Boolean);
      for (let i = 1; i < words.length; i += 1) {
        const w = words[i].replace(/^[^a-zA-Z0-9-]+|[^a-zA-Z0-9-]+$/g, '');
        if (/^[A-Z][a-zA-Z-]{2,}$/.test(w) && !WEEKDAY_PROPER_IGNORE.has(w.toLowerCase())) {
          return true;
        }
      }
    }
    return false;
  };

  // User introduction / profile statement (e.g. "hello, Odin my name is Damean.", "damean is a male if that helps. pronouns are he/him")
  const startsWithWhQuery = /^(?:what|who|where|when|why|which|how\s+(?:many|much|old|long|far|tall))\b/i.test(strippedQuery);
  const profilePatch = extractUserProfileUpdates(sanitized.cleanText);
  if (profilePatch && !startsWithWhQuery && !/\b[a-zA-Z]+-\d+[a-zA-Z0-9]*\b/.test(strippedQuery)) {
    return {
      intent: 'conversational',
      subIntent: 'introduction',
      profilePatch,
      strippedQuery,
      carryFocalNuid: null,
    };
  }

  // Natural corrections / clarifications / slang notes
  if (!startsWithWhQuery && !hasExternalProperOrCodeTerm(strippedQuery)) {
    const isCorrection =
      /^(?:kinda|kind\s+of|sorta|sort\s+of|actually|no,?\s+|not\s+["']|just\s+[a-z]+\s+not\b|ah[!,.]|oh[!,.]|well,?\s+)/i.test(strippedQuery) ||
      /\b(?:is\s+also\s+slang\s+for|means\s+the\s+same\s+as|together\s+(?:it's|its)|(?:your|you're|you\s+are)\s+learning)\b/i.test(checkNorm);
    if (isCorrection) {
      return {
        intent: 'conversational',
        subIntent: 'correction',
        strippedQuery: strippedQuery || sanitized.cleanText,
        carryFocalNuid: null,
      };
    }
  }

  // Conceptual / lexical understanding question: "do you know what a murder mystery is now?", "what does taco tuesday mean?"
  const conceptMatch =
    /^(?:do\s+you\s+(?:know|understand)\s+)?what\s+(?:a|an|the)?\s*([a-zA-Z][a-zA-Z\s_-]{1,48}?)\s+(?:is|are)(?:\s+now)?[?!.\s]*$/i.exec(strippedQuery) ??
    /^(?:what\s+(?:is|are)\s+(?:(?:a|an|the)\s+)?|what\s+does\s+(?:(?:a|an|the)\s+)?)([a-zA-Z][a-zA-Z\s_-]{1,48}?)(?:\s+mean)?[?!.\s]*$/i.exec(strippedQuery) ??
    /^do\s+you\s+(?:know|understand)\s+(?:what\s+)?(?:a|an|the)?\s*([a-zA-Z][a-zA-Z\s_-]{1,48}?)(?:\s+is|\s+means)?(?:\s+now)?[?!.\s]*$/i.exec(strippedQuery);
  if (conceptMatch && conceptMatch[1]) {
    const targetPhrase = conceptMatch[1].trim().replace(/\s+/g, ' ');
    const targetWords = targetPhrase.split(' ').filter(Boolean);
    if (
      targetWords.length >= 1 &&
      targetWords.length <= 4 &&
      !/\bof\b/i.test(targetPhrase) &&
      !hasExternalProperOrCodeTerm(strippedQuery)
    ) {
      return {
        intent: 'concept_query',
        subIntent: 'concept_definition',
        targetPhrase: targetPhrase.toLowerCase(),
        strippedQuery: targetPhrase,
        carryFocalNuid: null,
      };
    }
  }

  // Collaborative user-to-Odin dialogue / planning turn (e.g. "so im going to upload a very difficult murder mystery. think you can solve it?")
  if (!startsWithWhQuery && !hasExternalProperOrCodeTerm(strippedQuery)) {
    const isUserPlanningDialogue =
      /\b(?:i|im|i'm|ive|i've|we|we're)\b[\s\S]*\b(?:going\s+to|gonna|want\s+to|wanna|need\s+to|about\s+to|plan\s+to|upload|uploading|test|give\s+you|send\s+you)\b/i.test(checkNorm) ||
      /\b(?:think\s+you\s+can|can\s+you|are\s+you\s+ready|could\s+you)\b[\s\S]*\b(?:solve|handle|help|ready|try|do\s+it)\b/i.test(checkNorm);
    if (isUserPlanningDialogue) {
      return {
        intent: 'conversational',
        subIntent: 'dialogue',
        strippedQuery: strippedQuery || sanitized.cleanText,
        carryFocalNuid: null,
      };
    }
  }

  // Referential follow-up detection when there is an active grounded topic
  if (Array.isArray(history) && history.length > 0 && lastFocalNuid) {
    if (EXPLICIT_FOLLOWUP_RE.test(checkNorm) || EXPLICIT_FOLLOWUP_RE.test(rawNorm)) {
      return {
        intent: 'followup',
        subIntent: 'explicit_followup',
        strippedQuery: strippedQuery || sanitized.cleanText,
        carryFocalNuid: lastFocalNuid,
      };
    }

    const words = strippedQuery.split(/\s+/).filter(Boolean);
    if (words.length > 0 && words.length <= 9 && REFERENTIAL_PRONOUN_RE.test(strippedQuery)) {
      let hasNewProperNoun = false;
      for (let i = 1; i < words.length; i += 1) {
        const rawTok = words[i].replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
        if (!rawTok) continue;
        if (
          /^[A-Z][a-zA-Z0-9-]{2,}$/.test(rawTok) &&
          rawTok.toLowerCase() !== 'odin' &&
          !(lastFocalTitle && lastFocalTitle.toLowerCase().includes(rawTok.toLowerCase()))
        ) {
          hasNewProperNoun = true;
          break;
        }
      }
      if (!hasNewProperNoun) {
        return {
          intent: 'followup',
          subIntent: 'pronoun_followup',
          strippedQuery: strippedQuery || sanitized.cleanText,
          carryFocalNuid: lastFocalNuid,
        };
      }
    }
  }

  return {
    intent: 'vault_query',
    subIntent: null,
    strippedQuery: strippedQuery || sanitized.cleanText,
    carryFocalNuid: null,
  };
}

function isEditDistanceOne(a, b) {
  if (a === b) return false;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (la === lb) {
    let diffs = 0;
    for (let i = 0; i < la; i += 1) {
      if (a[i] !== b[i]) {
        if (i + 1 < la && a[i] === b[i + 1] && a[i + 1] === b[i]) {
          // Adjacent transposition counts as 1 typo; skip past swapped pair
          diffs += 1;
          i += 1;
        } else {
          diffs += 1;
        }
        if (diffs > 1) return false;
      }
    }
    return diffs === 1;
  }
  const shorter = la < lb ? a : b;
  const longer = la < lb ? b : a;
  if (longer === `${shorter}s`) return false;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i += 1;
      j += 1;
    } else if (!skipped) {
      skipped = true;
      j += 1;
    } else {
      return false;
    }
  }
  return true;
}

export function isLikelyTypoOfKnownWord(word, lexicon = null) {
  const low = String(word ?? '').trim().toLowerCase();
  if (low.length < 6 || !/^[a-z]+$/.test(low)) return false;
  if (COMMON_LONG_WORDS.has(low)) return false;
  for (const known of COMMON_LONG_WORDS) {
    if (isEditDistanceOne(low, known)) return true;
  }
  if (lexicon && typeof lexicon.listSynsets === 'function') {
    for (const syn of lexicon.listSynsets()) {
      const lem = syn?.lemma;
      if (!lem || lem.length < 6 || lem.includes('_') || syn.id.endsWith('.part')) continue;
      if (isEditDistanceOne(low, lem)) return true;
    }
  }
  return false;
}

export function stripContractionsForScan(text) {
  let out = String(text ?? '');
  out = out.replace(
    /\b(?:don't|doesn't|didn't|can't|cannot|won't|wouldn't|couldn't|shouldn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|i'm|you're|we're|they're|it's|that's|what's|who's|where's|when's|why's|how's|here's|there's|let's|im|ive|youre|dont|cant|wont|didnt|doesnt|isnt|arent|wasnt|werent|havent|hasnt|hadnt|wouldnt|couldnt|shouldnt|thats|whats|gonna|wanna)\b/gi,
    (m) => IRREGULAR_CONTRACTION_MAP[m.toLowerCase().replace(/’/g, "'")] ?? m,
  );
  out = out.replace(CONTRACTED_SUFFIX_RE, '$1');
  return out;
}

export function extractAutoLearnCandidates(
  rawText,
  { lexicon, findCardByRef, stopwords, isReservedRef, excludedPhrases = null, maxCandidates = 2 } = {},
) {
  if (!lexicon) return [];
  let text = String(rawText ?? '');
  // Strip URLs, emails, file paths, @directives, #tags, and LoreScript operators before tokenization
  text = text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, ' ')
    .replace(/(?:[A-Za-z]:\\|\/(?:[\w.-]+\/)+)[\w.-]*/g, ' ')
    .replace(/@[a-z_]+(?::[a-z0-9_.-]+)?/gi, ' ')
    .replace(/#[a-z0-9_-]+/gi, ' ')
    .replace(/\[\[[^\]]+\]\]/g, ' ')
    .replace(/>>[a-z0-9_:]+>>|<<[a-z0-9_:]+<<|<<[a-z0-9_:]+>>/gi, ' ');

  const excludedPhraseSet = new Set();
  const excludedWordSet = new Set();
  if (excludedPhrases) {
    for (const rawPhrase of excludedPhrases) {
      const cleanP = String(rawPhrase ?? '').trim();
      if (cleanP.length < 3) continue;
      excludedPhraseSet.add(cleanP.toLowerCase());
      excludedPhraseSet.add(cleanP.toLowerCase().replace(/[’']/g, ''));
      for (const pw of cleanP.toLowerCase().replace(/[’']s\b/gi, '').split(/[^a-z]+/)) {
        if (pw.length >= 3) {
          excludedWordSet.add(pw);
          excludedWordSet.add(`${pw}s`);
        }
      }
      // Blank out known source-box / proper entity multi-word titles from prose before single-word scanning
      if (cleanP.includes(' ')) {
        const esc = cleanP.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]?");
        text = text.replace(new RegExp(`\\b${esc}\\b`, 'gi'), ' ');
      }
    }
  }

  text = stripContractionsForScan(text);

  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);

  // Track words that appear explicitly lowercase anywhere in the message
  const lowercasedWords = new Set();
  for (const m of text.matchAll(/\b([a-z]{3,26})\b/g)) {
    lowercasedWords.add(m[1]);
  }

  const out = [];
  const seen = new Set();

  for (const sent of sentences) {
    if (out.length >= maxCandidates) break;
    const rawParts = sent.split(/\s+/).filter(Boolean);
    for (let idx = 0; idx < rawParts.length; idx += 1) {
      if (out.length >= maxCandidates) break;
      const cleaned = rawParts[idx].replace(/^[^a-zA-Z0-9_-]+|[^a-zA-Z0-9_-]+$/g, '');
      if (!cleaned) continue;
      // Skip tokens with digits, underscores, slashes, or hyphens (codes, NUIDs, IDs)
      if (!/^[a-zA-Z]{3,26}$/.test(cleaned)) continue;
      // Skip ALL-CAPS acronyms/sigils (e.g. HTTP, NASA, CPT)
      if (/^[A-Z]{2,}$/.test(cleaned)) continue;
      // Skip mid-sentence Proper Nouns (capitalized word not at sentence start, unless lowercase elsewhere)
      const isCapitalized = /^[A-Z]/.test(cleaned);
      const low = cleaned.toLowerCase();
      if (idx > 0 && isCapitalized && !lowercasedWords.has(low)) continue;

      // Skip elongated repetition or vowel-less gibberish
      if (/(.)\1{2,}/i.test(low)) continue;
      if (!/[aeiouy]/i.test(low) || /[^aeiouy]{5,}/i.test(low)) continue;

      if (stopwords?.has(low) || EXTRA_NON_CONTENT_WORDS.has(low) || excludedWordSet.has(low)) continue;
      if (isReservedRef?.(low)) continue;
      if (seen.has(low)) continue;
      if (findCardByRef?.(low)) continue;
      if (lexicon.lookupWordProfile(low, { contextText: sent })) continue;
      if (isLikelyTypoOfKnownWord(low, lexicon)) continue;

      const gap = lexicon.detectLexicalKnowledgeGap(low, { contextText: sent });
      if (!gap?.isGap) continue;

      seen.add(low);
      out.push(low);
    }
  }

  return out;
}

export function buildDeterministicConversationalReply({
  subIntent = 'greeting',
  message = '',
  vaultStats = {},
  history = [],
  autoLearnedConcepts = [],
  lastFocalTitle = null,
  userProfile = null,
}) {
  const cards = Number(vaultStats.cards ?? 0);
  const links = Number(vaultStats.links ?? 0);
  const synsets = Number(vaultStats.synsets ?? 0);
  const whispers = Number(vaultStats.whispers ?? 0);
  const wsName = vaultStats.workspaceName || 'Default Canon Vault';

  const learnedNote =
    Array.isArray(autoLearnedConcepts) && autoLearnedConcepts.length > 0
      ? `\n\n(Learned ${autoLearnedConcepts.map((c) => `"${c.term}" [${c.pos}]`).join(', ')} into Yggdrasil.)`
      : '';

  if (subIntent === 'noise') {
    return `I couldn't parse a clear question or word from "${String(message).slice(0, 60)}". Ask me about your "${wsName}" vault, teach me a concept, or say "help" to see what I can do.`;
  }
  if (subIntent === 'introduction') {
    const nameStr = userProfile?.name ? `, ${userProfile.name}` : '';
    const pronStr = userProfile?.pronouns ? ` (noted pronouns: ${userProfile.pronouns})` : '';
    return `Nice to meet you${nameStr}${pronStr}! I'm Odin — your local grounded knowledge engine (${cards} cards, ${synsets} Yggdrasil concepts in "${wsName}").`;
  }
  if (subIntent === 'correction') {
    return `Got it — thanks for clarifying that! Let me know if you want me to save a concept definition with \`teach <word> is a <category>: <definition>\` or inspect a node.`;
  }
  if (subIntent === 'task_prompt') {
    return `Ready for your task! Tell me what you want Odin to investigate (for example: "your task is to discover ..." or "investigate ..."), and I'll plan it as a persistent Task Card and start working on it.`;
  }
  if (subIntent === 'greeting') {
    const nameStr = userProfile?.name ? `, ${userProfile.name}` : '';
    const topicHint = lastFocalTitle ? ` Our last topic was "${lastFocalTitle}".` : '';
    return `Hello${nameStr}! I'm Odin — your grounded knowledge engine (${cards} cards, ${links} links, ${synsets} Yggdrasil concepts in "${wsName}").${topicHint} Ask me anything about your vault, or talk naturally and I'll learn unknown words along the way.${learnedNote}`;
  }
  if (subIntent === 'farewell') {
    return `Goodbye! Your "${wsName}" vault (${cards} cards, ${synsets} Yggdrasil concepts) stays saved locally whenever you're ready to continue.`;
  }
  if (subIntent === 'thanks') {
    return `You're welcome! Let me know if you want to explore more cards in "${wsName}", run a follow-up question, or teach me new terms.${learnedNote}`;
  }
  if (subIntent === 'ack') {
    return lastFocalTitle
      ? `Got it. Ready whenever you want to continue with "${lastFocalTitle}" or ask something new.`
      : `Got it. Ask a question about "${wsName}" or tell me what to explore next.`;
  }
  if (subIntent === 'identity') {
    return `I'm Odin — a Neuro-Cognitive Contextual LM combining Odin's deterministic core (Yggdrasil lexicon, Huginn graph memory, Heimdall boundaries, and Norn planning) with your local loopback LM so answers stay grounded in canon instead of guessing.`;
  }
  if (subIntent === 'help') {
    return [
      `Here's how to talk with Odin:`,
      `- Ask questions naturally: I search "${wsName}" (${cards} cards, ${links} links) and ground replies in @LORE_CONTEXT 1.`,
      `- Follow up in context: Ask "tell me more" or "why?" to stay on the current topic.`,
      `- Learn new words automatically: In Odin (Core + LM) mode, unknown words are learned into Yggdrasil, or teach explicitly with \`teach <word> is a <category>: <definition>\`.`,
      `- Query memory directly: Use \`@QUERY:lid <title>\` or \`@QUERY:recall <topic>\`.`,
    ].join('\n');
  }
  if (subIntent === 'status') {
    return `Workspace "${wsName}": ${cards} cards, ${links} links, ${synsets} Yggdrasil synsets, and ${whispers} pending lexical whisper(s).${lastFocalTitle ? ` Active focal topic: "${lastFocalTitle}".` : ''}`;
  }
  if (subIntent === 'recap') {
    const turns = Array.isArray(history) ? history.slice(-6) : [];
    if (turns.length === 0) {
      return `We haven't exchanged any messages in this "${wsName}" session yet.`;
    }
    const lines = turns.map((t) => `- ${t.role === 'user' ? 'You' : 'Odin'}: ${String(t.text ?? '').replace(/\s+/g, ' ').slice(0, 120)}`);
    return `Recent conversation in "${wsName}":\n${lines.join('\n')}`;
  }
  if (subIntent === 'dialogue') {
    return `I'm ready! Upload or paste your files into "${wsName}" (${cards} cards, ${synsets} Yggdrasil concepts) and we can analyze the entities, links, and clues together.${learnedNote}`;
  }

  return `Ready in "${wsName}" (${cards} cards, ${synsets} Yggdrasil concepts).${learnedNote}`;
}

export function createChatSessionStore({ maxTurns = 24 } = {}) {
  const turns = [];
  let userProfile = { name: null, pronouns: null, gender: null };
  let seq = 0;

  function trimToCap() {
    if (turns.length > maxTurns) {
      turns.splice(0, turns.length - maxTurns);
    }
  }

  return {
    getUserProfile() {
      return userProfile.name || userProfile.pronouns || userProfile.gender ? { ...userProfile } : null;
    },

    updateUserProfile(patch) {
      if (!patch || typeof patch !== 'object') return this.getUserProfile();
      if (typeof patch.name === 'string' && patch.name.trim()) userProfile.name = patch.name.trim();
      if (typeof patch.pronouns === 'string' && patch.pronouns.trim()) userProfile.pronouns = patch.pronouns.trim();
      if (typeof patch.gender === 'string' && patch.gender.trim()) userProfile.gender = patch.gender.trim();
      return this.getUserProfile();
    },

    append(turn) {
      if (!turn || !turn.role || typeof turn.text !== 'string') return null;
      seq += 1;
      const entry = {
        id: turn.id || `chat-${Date.now().toString(36)}-${seq}`,
        role: turn.role === 'user' ? 'user' : 'assistant',
        text: String(turn.text).slice(0, 4000),
        timestamp: turn.timestamp || new Date().toISOString(),
        ...(turn.mode ? { mode: turn.mode } : {}),
        ...(turn.intent ? { intent: turn.intent } : {}),
        ...(turn.focalNuid ? { focalNuid: turn.focalNuid } : {}),
        ...(turn.focalTitle ? { focalTitle: turn.focalTitle } : {}),
        ...(typeof turn.abstained === 'boolean' ? { abstained: turn.abstained } : {}),
        ...(Array.isArray(turn.autoLearned) && turn.autoLearned.length > 0 ? { autoLearned: turn.autoLearned } : {}),
      };
      turns.push(entry);
      trimToCap();
      return entry;
    },

    list() {
      return turns.slice();
    },

    getLmHistory(limit = 6) {
      const slice = turns.slice(-Math.max(1, limit));
      const out = [];
      let totalChars = 0;
      for (let i = slice.length - 1; i >= 0; i -= 1) {
        const t = slice[i];
        if (!t || !t.text) continue;
        const content = guardPromptText(t.text, 300);
        if (!content) continue;
        if (totalChars + content.length > 1200 && out.length > 0) break;
        totalChars += content.length;
        out.unshift({
          role: t.role === 'user' ? 'user' : 'assistant',
          content,
        });
      }
      return out;
    },

    getLastGroundedContext() {
      for (let i = turns.length - 1; i >= 0; i -= 1) {
        const t = turns[i];
        if (t?.role === 'assistant' && !t.abstained && t.focalNuid) {
          return {
            focalNuid: t.focalNuid,
            focalTitle: t.focalTitle ?? null,
          };
        }
      }
      return { focalNuid: null, focalTitle: null };
    },

    clear(filePath = null) {
      turns.length = 0;
      if (filePath) {
        try {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        } catch {
          // non-fatal
        }
      }
    },

    clearMemoryOnly() {
      turns.length = 0;
      userProfile = { name: null, pronouns: null, gender: null };
    },

    loadFromFile(filePath) {
      turns.length = 0;
      userProfile = { name: null, pronouns: null, gender: null };
      if (!filePath) return [];
      try {
        if (!fs.existsSync(filePath)) return [];
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (raw?.userProfile && typeof raw.userProfile === 'object') {
          this.updateUserProfile(raw.userProfile);
        }
        const list = Array.isArray(raw?.turns) ? raw.turns : Array.isArray(raw) ? raw : [];
        for (const item of list.slice(-maxTurns)) {
          if (item && (item.role === 'user' || item.role === 'assistant') && typeof item.text === 'string') {
            this.append(item);
          }
        }
      } catch {
        // ignore corrupt chat history file
      }
      return turns.slice();
    },

    saveToFile(filePath) {
      if (!filePath) return;
      try {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(
          filePath,
          JSON.stringify(
            {
              version: 1,
              savedAt: new Date().toISOString(),
              ...(this.getUserProfile() ? { userProfile: this.getUserProfile() } : {}),
              turns,
            },
            null,
            2,
          ),
          'utf8',
        );
      } catch {
        // non-fatal
      }
    },
  };
}
