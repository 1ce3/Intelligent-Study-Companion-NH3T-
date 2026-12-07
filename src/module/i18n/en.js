/**
 * English Language Pack (Default)
 * Path: src/module/i18n/en.js
 */

export const EN_PACK = Object.freeze({
  code: 'en',
  label: 'English',

  stopWords: new Set([
    'a', 'about', 'above', 'after', 'again', 'against', 'all', 'also', 'always', 'am', 'an', 'and',
    'another', 'any', 'are', 'as', 'at', 'back', 'basically', 'be', 'because', 'been', 'before',
    'being', 'below', 'between', 'both', 'but', 'by', 'called', 'can', 'cannot', 'come', 'common',
    'could', 'course', 'creates', 'did', 'different', 'do', 'document', 'does', 'doing', 'done',
    'down', 'during', 'each', 'even', 'every', 'example', 'few', 'file', 'files', 'find', 'first',
    'for', 'from', 'further', 'get', 'gets', 'given', 'gives', 'go', 'good', 'great', 'had', 'has',
    'have', 'having', 'he', 'help', 'helps', 'her', 'here', 'hers', 'him', 'his', 'how', 'however',
    'i', 'if', 'important', 'in', 'including', 'into', 'is', 'it', 'its', 'just', 'keep', 'key',
    'know', 'known', 'lecture', 'lesson', 'lessons', 'let', 'like', 'likely', 'look', 'made', 'main',
    'make', 'makes', 'many', 'may', 'me', 'means', 'might', 'more', 'most', 'much', 'must', 'my',
    'need', 'needs', 'new', 'next', 'no', 'nor', 'not', 'note', 'notes', 'now', 'of', 'off', 'often',
    'on', 'once', 'one', 'only', 'onto', 'or', 'other', 'our', 'out', 'over', 'own', 'page', 'pages',
    'part', 'particular', 'people', 'please', 'point', 'question', 'questions', 'quite', 'rather',
    'really', 'right', 'same', 'say', 'second', 'section', 'see', 'she', 'should', 'show', 'shows',
    'similar', 'simple', 'simply', 'since', 'so', 'some', 'something', 'source', 'sources', 'start',
    'step', 'steps', 'still', 'study', 'such', 'sure', 'take', 'takes', 'tell', 'text', 'than',
    'that', 'the', 'their', 'them', 'then', 'there', 'therefore', 'these', 'they', 'thing', 'things',
    'think', 'this', 'those', 'through', 'time', 'to', 'today', 'together', 'too', 'topic', 'topics',
    'try', 'two', 'under', 'understand', 'until', 'up', 'uploaded', 'us', 'use', 'used', 'useful',
    'uses', 'using', 'usually', 'very', 'want', 'was', 'way', 'we', 'week', 'well', 'were', 'what',
    'when', 'where', 'whether', 'which', 'while', 'who', 'why', 'will', 'with', 'within', 'without',
    'word', 'words', 'work', 'works', 'would', 'yes', 'yet', 'you', 'your', 'yours',
  ]),

  leadingVerbs: [
    'applying', 'understanding', 'learning', 'introducing', 'exploring', 'reviewing',
    'practicing', 'studying', 'building', 'using', 'working with', 'introduction to', 'overview of',
  ],

  definitionPatterns: [
    /(?:^|[^\p{L}\p{N}])(?:called|known as|termed|named)\s+(?:the\s+|an?\s+)?([\p{Lu}][\p{L}\p{N}-]+(?:\s+[\p{Lu}][\p{L}\p{N}-]+){0,3})/gu,
    /(?:^|[^\p{L}\p{N}])([\p{Lu}][\p{L}\p{N}-]+(?:\s+[\p{L}\p{N}-]+){0,3})\s+(?:is defined as|refers to|is a technique|is an algorithm|is a theorem|is a method|is a concept|is the process)/gu,
  ],

  definitionSignalRe: /(?:^|[^\p{L}\p{N}])(?:is|are|refers to|means|defined as|represents|computes|measures|converts|transforms)(?=$|[^\p{L}\p{N}])/iu,

  routerRules: [
    ['quiz', /(?:^|[^\p{L}\p{N}])(quiz(?:zes)?|flash ?cards?|practice (?:questions?|test|quiz)|test me|mcqs?|multiple[- ]choice)(?=$|[^\p{L}\p{N}])/iu],
    ['planning', /(?:^|[^\p{L}\p{N}])(study plan|schedule|timetable|plan (?:my|the|a|for)|deadline|calendar|revision plan|roadmap)(?=$|[^\p{L}\p{N}])/iu],
    ['code', /```|(?:^|[^\p{L}\p{N}])(code|coding|debug|bug|stack ?trace|compile|python|javascript|typescript|java|c\+\+|sql|regex|algorithm|function\s*\(|implement|pseudocode|class\s+[A-Z])(?=$|[^\p{L}\p{N}])/iu],
    ['reasoning', /[∫∑√π≤≥≠]|\\(frac|int|sum|sqrt)|(?:^|[^\p{L}\p{N}])(prove|proof|derivative|differentiate|integral|integrate|equation|solve (?:for|this|the)|theorem|matrix|eigen|probability|limit of|lemma|calculate the|projectile|kinematics|acceleration)(?=$|[^\p{L}\p{N}])/iu],
    ['research', /(?:^|[^\p{L}\p{N}])(research|literature review|find (?:papers|studies|sources)|latest (?:news|studies|research))(?=$|[^\p{L}\p{N}])/iu],
  ],

  plannerBusyDays: {
    verbs: '(?:away|busy|off|no study|skip)',
    days: [
      ['monday', 'mon'], ['tuesday', 'tue'], ['wednesday', 'wed'], ['thursday', 'thu'],
      ['friday', 'fri'], ['saturday', 'sat'], ['sunday', 'sun'],
    ],
  },

  reviewStems: {
    mcq: (title) => `Which statement best describes "${title}"?`,
    trueFalse: (title, theory) => `True or False: ${title} — ${theory}`,
    trueFalseWrong: (altTitle, title, theory) => `False — that statement describes "${altTitle}". "${title}" actually means: ${theory}`,
    shortFormula: (title) => `Write the formula or value for "${title}".`,
    shortConcept: (title) => `Briefly explain "${title}" in your own words.`,
    shortExpected: (formula) => `Expected: ${formula}`,
    connect: () => 'Match each concept to its correct definition.',
  },
});
