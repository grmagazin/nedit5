/**
 * smartSpellFilter.ts
 * Intelligent pre-filtering, protected-context masking, exact character offset mapping,
 * chunking, Greeklish detection, and entity/technical-vocabulary false-positive suppression
 * for the Spell Check engine.
 */

export interface TextSegment {
  textStart: number;
  textEnd: number;
  pmStart: number;
}

export interface RangeSpan {
  start: number;
  end: number;
  reason?: string;
}

export interface FilteredDocumentPayload {
  rawText: string;
  filteredText: string;
  /** offsetMap[filteredIdx] = exact index in rawText */
  offsetMap: number[];
  /** Ranges in rawText that were masked/skipped */
  skippedRanges: RangeSpan[];
  /** Number of non-linguistic tokens/contexts filtered locally */
  filteredCount: number;
}

export interface TextChunk {
  text: string;
  /** Starting index inside filteredText */
  filteredOffset: number;
}

export interface GreeklishAnalysis {
  isGreeklish: boolean;
  confidence: 'low' | 'medium' | 'high';
  sampleTokens: string[];
}

// Valid single-character standalone words across supported languages
const VALID_SINGLE_CHAR_WORDS = new Set([
  'a',
  'i',
  // Greek single-char articles/particles
  'ο',
  'η',
  // Spanish/Italian/French/Portuguese single-letter words
  'y',
  'e',
  'o',
  'u',
  'à',
  'é',
  // Russian single-letter prepositions/pronouns
  'в',
  'и',
  'к',
  'о',
  'с',
  'у',
  'я',
  'а',
]);

// Known TLDs & technical extensions for domain/filename recognition without swallowing prose
const KNOWN_TLDS_AND_EXTS = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'int', 'info', 'biz', 'name', 'pro',
  'io', 'ai', 'app', 'dev', 'co', 'me', 'tv', 'cc', 'so', 'xyz', 'tech', 'site',
  'online', 'store', 'shop', 'blog', 'news', 'cloud', 'studio', 'design', 'agency',
  'digital', 'media', 'systems', 'solutions', 'network', 'page', 'link', 'click',
  'eu', 'uk', 'us', 'ca', 'de', 'fr', 'gr', 'cy', 'es', 'it', 'pt', 'nl', 'ru',
  'ch', 'at', 'be', 'se', 'no', 'dk', 'fi', 'pl', 'jp', 'cn', 'au', 'nz', 'in',
  'br', 'mx', 'tr', 'il', 'ae', 'sg', 'kr', 'tw',
  // Technical file extensions
  'html', 'htm', 'xhtml', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'json', 'css',
  'scss', 'sass', 'less', 'webp', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'ico', 'bmp',
  'avif', 'zip', 'tar', 'gz', 'rar', '7z', 'pdf', 'doc', 'docx', 'odt', 'odf',
  'ods', 'odp', 'rtf', 'txt', 'md', 'markdown', 'csv', 'tsv', 'xml', 'yaml', 'yml',
  'toml', 'ini', 'env', 'sql', 'php', 'py', 'rb', 'go', 'rs', 'java', 'kt', 'swift',
  'cpp', 'hpp', 'sh', 'bash', 'zsh', 'bat', 'ps1', 'wasm', 'map', 'lock', 'log',
  'exe', 'dmg', 'apk', 'ipa', 'deb', 'rpm', 'msi', 'dll', 'so', 'dylib', 'bak',
  'netlify', 'vercel', 'github', 'gitlab', 'herokuapp', 'appspot', 'base44', 'zite',
]);

// Protected HTML vocabulary (word-bounded)
const HTML_KEYWORDS = [
  'html', 'head', 'title', 'link', 'doctype', 'script', 'style', 'body', 'div', 'span',
  'ul', 'ol', 'li', 'img', 'image', 'form', 'input', 'button', 'textarea', 'select',
  'option', 'iframe', 'header', 'footer', 'section', 'article', 'nav', 'aside', 'main',
  'table', 'tr', 'td', 'th', 'thead', 'tbody', 'tfoot', 'h1', 'h2', 'h3', 'h4', 'h5',
  'h6', 'br', 'hr', 'href', 'src', 'alt', 'rel', 'target', 'blank', 'action', 'method',
  'name', 'value', 'type', 'text', 'number', 'email', 'password', 'checkbox', 'radio',
  'placeholder', 'submit', 'class', 'id', 'data', 'charset', 'viewport', 'content',
  'lang', 'nbsp', 'amp', 'quot', 'copy',
];

// Protected CSS vocabulary
const CSS_KEYWORDS = [
  'css', 'hover', 'focus', 'active', 'color', 'background', 'font', 'family', 'size',
  'weight', 'padding', 'margin', 'border', 'display', 'position', 'opacity', 'gap',
  'center', 'middle', 'left', 'right', 'top', 'bottom', 'none', 'block', 'inline',
  'flex', 'grid', 'row', 'column', 'solid', 'bold', 'normal', 'italic', 'underline',
  'hidden', 'visible', 'scroll', 'static', 'relative', 'absolute', 'fixed', 'sticky',
  'repeat', 'box', 'sizing', 'sans', 'serif', 'important', 'root', 'calc', 'rgba',
  'rgb', 'width', 'height', 'media', 'screen', 'max', 'min', 'deg', 'justify', 'align',
  'items', 'direction', 'template', 'columns', 'container', 'flexbox', 'wrapper',
  'stylesheet', 'responsive', 'bgcolor', 'hreflang', 'colspan', 'rowspan',
  'cellpadding', 'cellspacing', 'frameborder', 'srcset', 'novalidate', 'autoplay',
  'controls', 'disabled',
];

// Protected JS / Framework vocabulary
const JS_KEYWORDS = [
  'js', 'json', 'const', 'let', 'var', 'function', 'return', 'if', 'else', 'switch',
  'case', 'break', 'default', 'for', 'while', 'foreach', 'map', 'filter', 'push',
  'pop', 'slice', 'document', 'window', 'queryselector', 'queryselectorall',
  'getelementbyid', 'textcontent', 'innerhtml', 'classlist', 'addeventlistener',
  'toggle', 'remove', 'add', 'localstorage', 'setitem', 'getitem', 'fetch', 'then',
  'catch', 'async', 'await', 'stringify', 'parse', 'true', 'false', 'null',
  'undefined', 'element', 'selector', 'array', 'string', 'object', 'scope', 'arrow',
  'loop', 'item', 'key', 'node', 'mailto', 'arg', 'args', 'fn', 'url', 'obj', 'val',
  'javascript', 'bootstrap', 'typescript', 'webpack', 'vite', 'react', 'tiptap',
  'docx', 'odt', 'odf', 'katex', 'latex', 'indexeddb',
];

// Protected SQL / PHP / Shell vocabulary
const SQL_PHP_SHELL_KEYWORDS = [
  'select', 'where', 'npm', 'git', 'npx', 'pnpm', 'yarn', 'php', 'sql', 'grep', 'curl', 'bash',
];

export const PROTECTED_CODE_ALLOWLIST = new Set<string>([
  ...HTML_KEYWORDS,
  ...CSS_KEYWORDS,
  ...JS_KEYWORDS,
  ...SQL_PHP_SHELL_KEYWORDS,
]);

// Sub-set of strictly technical/code keywords (useful for detecting CSS kebab-case & never flagging standalone)
const STRICT_TECH_KEYWORDS = new Set<string>([
  'html', 'head', 'doctype', 'div', 'span', 'ul', 'ol', 'li', 'img', 'textarea',
  'iframe', 'nav', 'tr', 'td', 'th', 'thead', 'tbody', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'br', 'hr', 'href', 'src', 'alt', 'rel', 'checkbox', 'charset', 'viewport', 'lang',
  'nbsp', 'amp', 'quot', 'css', 'rgba', 'rgb', 'calc', 'deg', 'flexbox', 'stylesheet',
  'bgcolor', 'hreflang', 'colspan', 'rowspan', 'cellpadding', 'cellspacing', 'frameborder',
  'srcset', 'novalidate', 'autoplay', 'js', 'json', 'const', 'let', 'var', 'foreach',
  'queryselector', 'queryselectorall', 'getelementbyid', 'textcontent', 'innerhtml',
  'classlist', 'addeventlistener', 'localstorage', 'setitem', 'getitem', 'async',
  'await', 'stringify', 'undefined', 'mailto', 'arg', 'args', 'fn', 'url', 'obj', 'val',
  'javascript', 'bootstrap', 'typescript', 'tiptap', 'docx', 'odt', 'odf', 'katex',
  'latex', 'indexeddb', 'npm', 'git', 'npx', 'pnpm', 'yarn', 'php', 'sql', 'padding',
  'margin', 'opacity', 'justify', 'align', 'flex', 'grid', 'columns', 'wrapper',
  'sticky', 'inline', 'serif', 'sans', 'hover', 'focus', 'sizing',
]);

// Named Entities: Greek & international first names, surnames, places, brands, scientific/engineering terms
const FIRST_NAMES = new Set<string>([
  // Greek Latinized
  'nikos', 'giorgos', 'georgios', 'kostas', 'konstantinos', 'dimitris', 'dimitrios',
  'yiannis', 'giannis', 'ioannis', 'eleni', 'maria', 'katerina', 'aikaterini', 'sofia',
  'anna', 'andreas', 'christos', 'vasilis', 'vasileios', 'panagiotis', 'michalis',
  'spiros', 'spyridon', 'petros', 'alexandros', 'stavros', 'takis', 'makis', 'manolis',
  'stratos', 'fotis', 'thanasis', 'theodoros', 'despoina', 'ioanna', 'dimitra',
  'chrysa', 'vasiliki', 'evangelia', 'georgia', 'panagiota', 'niki', 'stamatis',
  'lefteris', 'vaggelis', 'evangelos', 'antonis', 'aris', 'pavlos', 'sotiris',
  'charalampos', 'charis', 'thanos', 'angelos', 'aggelos', 'alexandra', 'alexia',
  'christina', 'athina', 'eirini', 'zoe', 'nefeli', 'kalliopi', 'miltos', 'leonidas',
  'odysseas', 'periklis', 'sokratis', 'aristotelis', 'platon', 'yannis', 'elias',
  'ilias', 'loukas', 'markos', 'matthaios', 'nikolaos', 'christoforos', 'anastasios',
  'anastasia', 'kyriakos', 'kyriaki', 'paraskevi', 'eleftheria', 'eleftherios',
  'stylianos', 'stelios', 'kleanthis', 'grigoris', 'christiana', 'melina', 'ifigeneia',
  'afroditi', 'dionysis', 'dionysios', 'mixanikos',
  // Greek script
  'νίκος', 'γιώργος', 'γεώργιος', 'κώστας', 'κωνσταντίνος', 'δημήτρης', 'δημήτριος',
  'γιάννης', 'ιωάννης', 'ελένη', 'μαρία', 'κατερίνα', 'αικατερίνη', 'σοφία', 'άννα',
  'ανδρέας', 'χρήστος', 'βασίλης', 'βασίλειος', 'παναγιώτης', 'μιχάλης', 'σπύρος',
  'πέτρος', 'αλέξανδρος', 'σταύρος', 'μανώλης', 'φώτης', 'θανάσης', 'θεόδωρος',
  'δέσποινα', 'ιωάννα', 'δήμητρα', 'βασιλική', 'ευαγγελία', 'γεωργία', 'παναγιώτα',
  'νίκη', 'λευτέρης', 'βαγγέλης', 'αντώνης', 'άρης', 'παύλος', 'σωτήρης', 'χάρης',
  'άγγελος', 'αλεξάνδρα', 'χριστίνα', 'αθηνά', 'ειρήνη', 'ζωή', 'νεφέλη', 'καλλιόπη',
  'ηλίας', 'λουκάς', 'αναστασία', 'κυριάκος', 'ελευθερία', 'στέλιος', 'γρηγόρης',
  'μελίνα', 'αφροδίτη', 'διονύσης',
  // International first names
  'alex', 'alexander', 'michael', 'david', 'john', 'james', 'robert', 'william',
  'daniel', 'matthew', 'joseph', 'thomas', 'christopher', 'sarah', 'emma', 'olivia',
  'emily', 'jessica', 'ashley', 'sophia', 'liam', 'noah', 'oliver', 'lucas', 'ethan',
  'mason', 'logan', 'maya', 'elena', 'marco', 'luca', 'matteo', 'hans', 'klaus',
  'pierre', 'jean', 'carlos', 'jose', 'luis', 'miguel', 'pedro', 'ivan', 'dmitry',
  'olga', 'svetlana', 'yuki', 'kenji', 'hiroshi', 'wei', 'ming', 'priya', 'arjun',
  'ahmed', 'omar', 'fatima', 'layla',
]);

const SURNAMES = new Set<string>([
  'papadopoulos', 'papadopoulou', 'pappas', 'nikolaidis', 'nikolaidou', 'georgiou',
  'vasileiou', 'dimitriou', 'ioannou', 'karagiannis', 'konstantinou', 'oikonomou',
  'makris', 'alexiou', 'athanasiou', 'christodoulou', 'stavrou', 'petrou',
  'panagiotopoulos', 'katsaros', 'vlachos', 'tsoukalas', 'samaras', 'venizelos',
  'kazantzakis', 'elytis', 'seferis', 'cavafy', 'kavafis', 'papadiamantis',
  'παπαδόπουλος', 'παπαδοπούλου', 'παππάς', 'νικολαΐδης', 'γεωργίου', 'βασιλείου',
  'δημητρίου', 'ιωάννου', 'καραγιάννης', 'οικονόμου', 'χριστοδούλου', 'παναγιωτόπουλος',
  'αθανασίου', 'καζαντζάκης', 'ελύτης', 'σεφέρης', 'καβάφης',
  'smith', 'johnson', 'williams', 'brown', 'jones', 'garcia', 'miller', 'davis',
  'rodriguez', 'martinez', 'hernandez', 'lopez', 'gonzalez', 'wilson', 'anderson',
  'taylor', 'moore', 'jackson', 'martin', 'lee', 'perez', 'thompson', 'white', 'harris',
  'sanchez', 'clark', 'ramirez', 'lewis', 'robinson', 'walker', 'young', 'allen',
  'king', 'wright', 'scott', 'torres', 'nguyen', 'hill', 'flores', 'green', 'adams',
  'nelson', 'baker', 'hall', 'rivera', 'campbell', 'mitchell', 'carter', 'roberts',
  'morgan', 'jenkins', 'patel', 'chen', 'müller', 'mueller', 'schmidt', 'schneider',
  'fischer', 'weber', 'meyer', 'dubois', 'laurent', 'rossi', 'ferrari', 'esposito',
  'bianchi', 'romano', 'sato', 'suzuki', 'takahashi', 'tanaka', 'kowalski', 'nowak',
]);

const PLACES = new Set<string>([
  'athens', 'thessaloniki', 'patras', 'heraklion', 'iraklio', 'larissa', 'volos',
  'ioannina', 'trikala', 'chania', 'rethymno', 'rhodes', 'rodos', 'corfu', 'kerkyra',
  'kavala', 'serres', 'alexandroupoli', 'kalamata', 'chalkida', 'katerini', 'xanthi',
  'komotini', 'lamia', 'agrinio', 'kozani', 'veria', 'mykonos', 'santorini', 'crete',
  'kriti', 'peloponnese', 'macedonia', 'thrace', 'epirus', 'thessaly', 'attica',
  'attiki', 'cyclades', 'dodecanese', 'greece', 'hellas', 'cyprus', 'kypros',
  'nicosia', 'lefkosia', 'limassol', 'lemesos', 'larnaca', 'paphos',
  'αθήνα', 'θεσσαλονίκη', 'πάτρα', 'ηράκλειο', 'λάρισα', 'βόλος', 'ιωάννινα',
  'χανιά', 'ρόδος', 'κέρκυρα', 'καβάλα', 'καλαμάτα', 'κρήτη', 'αττική', 'ελλάδα',
  'κύπρος', 'λευκωσία', 'λεμεσός',
  'london', 'paris', 'berlin', 'madrid', 'rome', 'roma', 'vienna', 'zurich',
  'geneva', 'amsterdam', 'brussels', 'munich', 'frankfurt', 'milan', 'barcelona',
  'lisbon', 'dublin', 'prague', 'warsaw', 'stockholm', 'oslo', 'copenhagen',
  'helsinki', 'istanbul', 'tokyo', 'kyoto', 'seoul', 'beijing', 'shanghai',
  'singapore', 'dubai', 'sydney', 'melbourne', 'toronto', 'montreal', 'vancouver',
  'chicago', 'boston', 'seattle', 'austin', 'california', 'texas', 'florida',
  'europe', 'asia', 'africa', 'america', 'germany', 'france', 'italy', 'spain',
  'portugal', 'netherlands', 'belgium', 'switzerland', 'austria', 'sweden', 'norway',
  'denmark', 'finland', 'poland', 'britain', 'england', 'scotland', 'ireland',
  'canada', 'australia', 'japan', 'china', 'india', 'brazil', 'mexico',
]);

const BRANDS_AND_ORGS = new Set<string>([
  'google', 'microsoft', 'apple', 'amazon', 'meta', 'facebook', 'instagram',
  'whatsapp', 'youtube', 'netflix', 'spotify', 'tesla', 'spacex', 'openai',
  'anthropic', 'gemini', 'deepmind', 'nvidia', 'amd', 'intel', 'qualcomm', 'ibm',
  'oracle', 'sap', 'salesforce', 'adobe', 'figma', 'canva', 'notion', 'slack',
  'discord', 'zoom', 'github', 'gitlab', 'bitbucket', 'vercel', 'netlify',
  'cloudflare', 'digitalocean', 'heroku', 'docker', 'kubernetes', 'stripe', 'paypal',
  'shopify', 'wordpress', 'wikipedia', 'libreoffice', 'mozilla', 'firefox', 'chrome',
  'chromium', 'safari', 'edge', 'linux', 'ubuntu', 'debian', 'fedora', 'android',
  'ios', 'macos', 'windows', 'nedit', 'wordpad', 'calcfx', 'ncalc', 'npaint',
  'omniai', 'pixfind', 'unesco', 'nato', 'cern', 'nasa', 'esa', 'iso', 'ecma',
  'oasis', 'cosmote', 'vodafone', 'nova', 'skroutz', 'eurobank', 'aegean',
  'languagetool', 'obsidian', 'docusaurus', 'vitepress', 'hugo', 'astro', 'nextjs',
]);

const SCIENTIFIC_TECH_TERMS = new Set<string>([
  'algorithm', 'algorithms', 'algorithmic', 'heuristic', 'heuristics', 'asynchronous',
  'synchronous', 'polymorphism', 'encapsulation', 'abstraction', 'serialization',
  'deserialization', 'tokenization', 'tokenizer', 'vectorization', 'telemetry',
  'throughput', 'latency', 'bandwidth', 'concurrency', 'parallelism',
  'multithreading', 'memoization', 'debounce', 'throttle', 'middleware',
  'microservice', 'microservices', 'serverless', 'monorepo', 'bundler', 'transpiler',
  'polyfill', 'hydration', 'cryptography', 'hashing', 'encryption', 'decryption',
  'cybersecurity', 'authentication', 'authorization', 'oauth', 'jwt', 'cors', 'csrf',
  'xss', 'regex', 'unicode', 'ascii', 'boolean', 'integer', 'float', 'bigint',
  'tuple', 'enum', 'struct', 'namespace', 'recursion', 'iteration', 'eigenvalue',
  'eigenvector', 'laplacian', 'fourier', 'calculus', 'derivative', 'integral',
  'polynomial', 'logarithm', 'exponential', 'trigonometry', 'cosine', 'sine',
  'tangent', 'thermodynamics', 'entropy', 'enthalpy', 'kinematics',
  'electromagnetism', 'photonics', 'semiconductor', 'transistor', 'capacitor',
  'resistor', 'inductor', 'microcontroller', 'firmware', 'nanotechnology',
  'biotechnology', 'genomics', 'proteomics', 'neuroscience', 'spectroscopy',
  'chromatography', 'polymer', 'isotope', 'mitochondria', 'ribosome', 'homeostasis',
  'photosynthesis', 'biomechanics', 'aerodynamics', 'hydrodynamics', 'viscosity',
  'piezoelectric', 'superconductor', 'quantum', 'qubit', 'qubits', 'frontmatter',
  'markdown', 'turndown', 'gfm', 'commonmark', 'prosemirror', 'openxml', 'spooler',
  'pagination', 'rasterization', 'greeklish',
]);

export const ENTITY_AND_DOMAIN_ALLOWLIST = new Set<string>([
  ...FIRST_NAMES,
  ...SURNAMES,
  ...PLACES,
  ...BRANDS_AND_ORGS,
  ...SCIENTIFIC_TECH_TERMS,
]);

// Common Greek/European surname suffixes (for capitalized entity detection)
const SURNAME_SUFFIX_REGEX =
  /(?:opoulos|opoulou|akis|aki|idis|idou|iadis|iadou|oglou|atzis|ellis|anos|akos|atos|eas|otis|ίδης|ίδου|άκις|άκης|όπουλος|οπούλου|όγλου)$/i;

// Common Greeklish lexical tokens for pre-dispatch detection
const GREEKLISH_DICTIONARY = new Set<string>([
  'kalimera', 'kalispera', 'kalinichta', 'kalinyxta', 'efxaristo', 'efharisto',
  'euxaristo', 'parakalo', 'kaneis', 'kanis', 'mporei', 'mporo', 'mporw', 'ksero',
  'xero', 'thelo', 'thelw', 'prepei', 'prepi', 'einai', 'ine', 'afto', 'ayto',
  'tipota', 'tpt', 'kati', 'poli', 'poly', 'giati', 'epeidi', 'epidi', 'otan',
  'tora', 'twra', 'xtes', 'avrio', 'simera', 'filos', 'fili', 'spiti', 'douleia',
  'doyleia', 'sxoleio', 'sholeio', 'ellada', 'ellines', 'ellinika', 'elliniko',
  'agapi', 'xara', 'kardia', 'psixi', 'psihi', 'dromos', 'nero', 'fagito', 'kafes',
  'mpira', 'krasi', 'paidia', 'pedia', 'parea', 'geia', 'loipon', 'lipon', 'telos',
  'pantos', 'pantws', 'omos', 'omws', 'pou', 'pame', 'elate', 'koita', 'kita',
  'akou', 'vlepo', 'blepo', 'grafo', 'diavazo', 'paizo', 'doulevo', 'milao',
  'skeftomai', 'pistevo', 'pisteyo', 'nomizo', 'xreiazomai', 'xronia', 'chronia',
  'mesimeri', 'vrady', 'vradi', 'nyxta', 'nihta', 'megalo', 'mikro', 'wraio',
  'oraio', 'teleio', 'telio', 'grigora', 'makria', 'konta', 'pano', 'kato', 'ekso',
  'prota', 'prwta', 'deutero', 'trito', 'kai', 'alla', 'meta', 'oso', 'poso',
]);

/**
 * Check if a token is a single character or pure symbol/punctuation/number
 */
export function isSingleCharOrSymbolToken(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) return true;

  const chars = [...trimmed];
  if (chars.length === 1) {
    return !VALID_SINGLE_CHAR_WORDS.has(trimmed.toLowerCase());
  }

  // Contains no Unicode letters at all (punctuation, symbols, numbers only)
  if (!/\p{L}/u.test(trimmed)) return true;

  // Strip surrounding punctuation to count meaningful letters vs internal non-letters
  const stripped = trimmed.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!stripped) return true;
  if ([...stripped].length === 1) {
    return !VALID_SINGLE_CHAR_WORDS.has(stripped.toLowerCase());
  }

  const letters = (stripped.match(/\p{L}/gu) || []).length;
  const nonLetters = stripped.length - letters;
  if (letters <= 1 || nonLetters >= letters) return true;

  return false;
}

/**
 * Check if a word is written entirely in uppercase (2+ alphabetic characters)
 */
export function isAllUppercaseWord(token: string): boolean {
  const clean = token.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const letters = clean.match(/\p{L}/gu);
  if (!letters || letters.length < 2) return false;
  return letters.every((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase());
}

/**
 * Determine whether a standalone token should be filtered locally BEFORE dispatching to the spelling API.
 */
export function shouldSkipToken(
  rawToken: string,
  options: {
    ignoreSymbols: boolean;
    ignoreUppercase: boolean;
    ignoredWords: Set<string>;
    extraAllowedWords?: Set<string>;
  }
): boolean {
  const token = rawToken.trim();
  if (!token) return true;

  const clean = token.replace(
    /^[.,;:!?()[\]{}"'«»“”‘’*_~=`…—–]+|[.,;:!?()[\]{}"'«»“”‘’*_~=`…—–]+$/g,
    ''
  );
  if (!clean) return true;

  const lowerClean = clean.toLowerCase();

  // 1. User persistent allowlist (ignore.json) & accepted targets (spell.json)
  if (options.ignoredWords.has(lowerClean)) return true;
  if (options.extraAllowedWords?.has(lowerClean)) return true;

  // 2. Single-character tokens (except valid standalone language words) & punctuation/symbols
  if (options.ignoreSymbols && isSingleCharOrSymbolToken(clean)) return true;
  if ([...clean].length === 1 && !VALID_SINGLE_CHAR_WORDS.has(lowerClean)) return true;
  if (!/\p{L}/u.test(clean)) return true;

  // 3. Words written entirely in UPPERCASE (acronyms, constants)
  if (options.ignoreUppercase && isAllUppercaseWord(clean)) return true;

  // 4. SCREAMING_SNAKE_CASE or snake_case
  if (/^[A-Za-z0-9]+(?:_[A-Za-z0-9]+)+$/.test(clean)) return true;

  // 5. PHP / Shell variables ($var, ${var})
  if (/^\$\{?[a-zA-Z_][a-zA-Z0-9_]*\}?$/.test(clean)) return true;

  // 6. Email addresses
  if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(clean)) return true;

  // 7. Password-like / mixed alphanumeric words (both letters AND digits in same token)
  if (/\p{L}/u.test(clean) && /\p{N}/u.test(clean)) return true;

  // 8. URLs, www domains, and IPv4/IPv6
  if (/^(?:https?|ftp|mailto|wss?):\/\//i.test(clean) || /^www\./i.test(clean)) return true;
  if (/^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?$/.test(clean)) return true;

  // 9. Dotted domain / filename / JS property paths (e.g. news.blog, bundle.js, document.body, .html)
  if (/^\.[a-zA-Z0-9_-]{1,12}$/.test(token)) return true;
  if (/^[a-zA-Z_$][a-zA-Z0-9_$-]*(?:\.[a-zA-Z_$][a-zA-Z0-9_$-]*)+$/.test(clean)) {
    const parts = clean.split('.');
    const lastPart = parts[parts.length - 1].toLowerCase();
    // Skip technical extensions, known TLDs, or camelCase/code paths
    if (
      KNOWN_TLDS_AND_EXTS.has(lastPart) ||
      PROTECTED_CODE_ALLOWLIST.has(parts[0].toLowerCase()) ||
      PROTECTED_CODE_ALLOWLIST.has(lastPart) ||
      parts.some((p) => /[a-z][A-Z]/.test(p))
    ) {
      return true;
    }
    // Generic multi-dot technical paths (e.g. a.b.c)
    if (parts.length >= 2) return true;
  }

  // 10. Version numbers, serial numbers, reference IDs, product codes (e.g. v28.9, GRM-2026-01, SKU-AB-12)
  if (/^[vV]?\d+(?:\.\d+)+(?:-[a-zA-Z0-9.]+)?$/.test(clean)) return true;
  if (/^[A-Za-z0-9]{2,}(?:-[A-Za-z0-9]+)+$/.test(clean) && /\d/.test(clean)) return true;

  // 11. camelCase or multi-uppercase PascalCase programming identifiers (myVariable, handleSubmit, ClassList)
  if (/^[a-z_$][a-z0-9_$]*[A-Z][a-zA-Z0-9_$]*$/.test(clean)) return true;
  if (/^[A-Z][a-z0-9]+[A-Z][a-zA-Z0-9]*$/.test(clean)) return true;

  // 12. CSS selectors, hex colors & compact CSS key:value declarations (.menu-wrapper, #myid, #333333, color:red)
  if (/^[.#][a-zA-Z0-9_-]+$/.test(token)) return true;
  if (/^[a-z]+(?:-[a-z]+)*:(?:#[0-9a-fA-F]{3,8}|[a-zA-Z0-9_-]+(?:px|em|rem|vh|vw|%|deg|ms|s)?)$/i.test(clean)) {
    const prop = clean.split(':')[0].toLowerCase();
    if (PROTECTED_CODE_ALLOWLIST.has(prop) || prop.includes('-')) {
      return true;
    }
  }

  // 13. CSS / HTML kebab-case tokens (e.g. justify-content, font-size, menu-wrapper)
  if (/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)+$/.test(clean)) {
    const segs = clean.toLowerCase().split('-');
    if (segs.some((s) => STRICT_TECH_KEYWORDS.has(s) || PROTECTED_CODE_ALLOWLIST.has(s))) {
      return true;
    }
  }

  // 14. Protected Code & Technical Vocabulary (word-bounded)
  if (PROTECTED_CODE_ALLOWLIST.has(lowerClean)) return true;

  // 15. Name, Entity & Domain Awareness
  if (ENTITY_AND_DOMAIN_ALLOWLIST.has(lowerClean)) return true;

  return false;
}

// Pre-compiled protected-context regexes (module-level for zero per-call allocation)
const RE_SCRIPT_BLOCK = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const RE_STYLE_BLOCK = /<style\b[^>]*>[\s\S]*?<\/style>/gi;
const RE_HTML_COMMENT = /<!--[\s\S]*?-->/g;
const RE_HTML_TAG = /<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+[^<>\n]{0,300})?\/?>/g;
const RE_HTML_ENTITY = /&(?:[a-zA-Z]{2,12}|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g;
const RE_FENCED_CODE = /```[\s\S]*?```/g;
const RE_INLINE_CODE = /`[^`\r\n]{1,300}`/g;
const RE_BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
const RE_LINE_COMMENT = /(^|[^:])(\/\/[^\r\n]*)/gm;
const RE_BRACE_BLOCK = /\{[^{}\r\n]{2,350}\}/g;
const RE_CSS_DECL = /\b[a-z]+(?:-[a-z]+)+\s*:\s*[^;\r\n{}]{1,80};?/gi;
const RE_CSS_SIMPLE_DECL =
  /\b(?:color|background|display|position|width|height|margin|padding|border|font|opacity|gap|z-index)\s*:\s*(?:#[0-9a-fA-F]{3,8}|[a-z-]+|\d+(?:\.\d+)?(?:px|em|rem|vh|vw|%|deg|ms|s))\s*;/gi;
const RE_DOUBLE_QUOTE = /"[^"\r\n]{1,240}"/g;
const RE_SMART_DOUBLE_QUOTE = /“[^”\r\n]{1,240}”/g;
const RE_SINGLE_QUOTE = /(^|[\s(\[{])('[^'\r\n]{1,180}')(?=[\s.,;:!?)\]}]|$)/gm;
const RE_SQUARE_BRACKETS = /\[[^\[\]\r\n]{1,240}\](?:\([^()\r\n]{1,240}\))?/g;
const RE_ANGLE_BRACKETS = /<[^<>\r\n]{1,180}>/g;
const RE_URL = /\b(?:https?|ftp|mailto|wss?):\/\/[^\s<>"'`()\[\]{}]+|\bwww\.[^\s<>"'`()\[\]{}]+/gi;
const RE_EMAIL = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
const RE_FN_CALL = /\b[a-zA-Z_$][a-zA-Z0-9_$.]*\([^()\r\n]{0,120}\)/g;

/**
 * Find protected multi-character contexts (HTML/XML blocks, code blocks, quotes, brackets, CSS blocks, comments, URLs, emails, function calls)
 */
export function findProtectedRanges(
  rawText: string,
  options?: { codeOnly?: boolean }
): RangeSpan[] {
  const ranges: RangeSpan[] = [];

  const addMatches = (regex: RegExp, reason: string) => {
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(rawText)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      ranges.push({ start: m.index, end: m.index + m[0].length, reason });
    }
  };

  // 1. HTML/XML <script>, <style>, <!-- comment -->, and <tag ...>
  addMatches(RE_SCRIPT_BLOCK, 'script-block');
  addMatches(RE_STYLE_BLOCK, 'style-block');
  addMatches(RE_HTML_COMMENT, 'html-comment');
  addMatches(RE_HTML_TAG, 'html-tag');
  addMatches(RE_HTML_ENTITY, 'html-entity');

  // 2. Code blocks & comments (```...```, `...`, /* ... */, // ...)
  addMatches(RE_FENCED_CODE, 'fenced-code');
  addMatches(RE_INLINE_CODE, 'inline-code');
  addMatches(RE_BLOCK_COMMENT, 'block-comment');
  {
    RE_LINE_COMMENT.lastIndex = 0;
    let cm: RegExpExecArray | null;
    while ((cm = RE_LINE_COMMENT.exec(rawText)) !== null) {
      ranges.push({
        start: cm.index + cm[1].length,
        end: cm.index + cm[0].length,
        reason: 'line-comment',
      });
    }
  }

  // 3. JSON / CSS brace blocks e.g. {"name":"John"} or { color: red; font-size: 14px; }
  addMatches(RE_BRACE_BLOCK, 'json-or-css-block');

  // 4. Inline CSS property declarations
  addMatches(RE_CSS_DECL, 'css-declaration');
  addMatches(RE_CSS_SIMPLE_DECL, 'css-simple-declaration');

  // 5-6. Quoted & square-bracketed spans: skip stripping when preserving prose context so mid-sentence nouns aren't deleted
  if (!options?.codeOnly) {
    addMatches(RE_DOUBLE_QUOTE, 'double-quote');
    addMatches(RE_SMART_DOUBLE_QUOTE, 'smart-double-quote');
    {
      RE_SINGLE_QUOTE.lastIndex = 0;
      let qm: RegExpExecArray | null;
      while ((qm = RE_SINGLE_QUOTE.exec(rawText)) !== null) {
        ranges.push({
          start: qm.index + qm[1].length,
          end: qm.index + qm[0].length,
          reason: 'single-quote',
        });
      }
    }
    addMatches(RE_SQUARE_BRACKETS, 'square-brackets');
  }
  addMatches(RE_ANGLE_BRACKETS, 'angle-brackets');

  // 7. Full URLs & www links (stop cleanly before trailing sentence punctuation so prose after URL is preserved)
  RE_URL.lastIndex = 0;
  let urlMatch: RegExpExecArray | null;
  while ((urlMatch = RE_URL.exec(rawText)) !== null) {
    let end = urlMatch.index + urlMatch[0].length;
    while (end > urlMatch.index && /[.,;:!?)]/.test(rawText[end - 1])) {
      end--;
    }
    if (end > urlMatch.index) {
      ranges.push({ start: urlMatch.index, end, reason: 'url' });
    }
  }

  // 8. Emails & Function calls
  addMatches(RE_EMAIL, 'email');
  addMatches(RE_FN_CALL, 'function-call');

  // Merge overlapping ranges
  if (ranges.length === 0) return [];
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: RangeSpan[] = [ranges[0]];
  for (let i = 1; i < ranges.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = ranges[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

/**
 * Filter non-linguistic tokens & protected contexts BEFORE dispatching to LanguageTool API,
 * building a 1:1 character offsetMap from filteredText back to rawText.
 */
export function buildFilteredPayload(
  rawText: string,
  options: {
    ignoreSymbols: boolean;
    ignoreUppercase: boolean;
    ignoredWords: Set<string>;
    extraAllowedWords?: Set<string>;
    extraProtectedRanges?: RangeSpan[];
    preserveProseTokens?: boolean;
  }
): FilteredDocumentPayload {
  const protectedRanges = findProtectedRanges(rawText, {
    codeOnly: options.preserveProseTokens,
  });
  const combinedProtected = options.extraProtectedRanges?.length
    ? [...protectedRanges, ...options.extraProtectedRanges].sort((a, b) => a.start - b.start || a.end - b.end)
    : protectedRanges;
  const skippedRanges: RangeSpan[] = [...combinedProtected];

  // Scan unprotected gaps for token-level pre-filtering (skipped when preserving intact sentence context for API)
  const tokenRegex = /[^\s()[\]{}"'«»“”<>]+/g;
  let cursor = 0;

  const scanGap = (gapStart: number, gapEnd: number) => {
    if (gapEnd <= gapStart || options.preserveProseTokens) return;
    const slice = rawText.slice(gapStart, gapEnd);
    tokenRegex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(slice)) !== null) {
      let tokStart = gapStart + m.index;
      let tokEnd = tokStart + m[0].length;

      // Trim outer sentence punctuation & markdown emphasis markers (*, _, ~, `)
      while (tokStart < tokEnd && /^[(\[{'"«“‘*_~`…—–]/.test(rawText[tokStart])) {
        tokStart++;
      }
      while (tokEnd > tokStart && /[.,;:!?)\]}'"»”’*_~`…—–]$/.test(rawText[tokEnd - 1])) {
        tokEnd--;
      }
      if (tokEnd <= tokStart) {
        // Pure punctuation/symbol token
        if (options.ignoreSymbols) {
          skippedRanges.push({
            start: gapStart + m.index,
            end: gapStart + m.index + m[0].length,
            reason: 'punctuation',
          });
        }
        continue;
      }

      const token = rawText.slice(tokStart, tokEnd);
      if (shouldSkipToken(token, options)) {
        skippedRanges.push({ start: tokStart, end: tokEnd, reason: 'token-filter' });
      }
    }
  };

  if (!options.preserveProseTokens) {
    for (const r of combinedProtected) {
      scanGap(cursor, r.start);
      cursor = Math.max(cursor, r.end);
    }
    scanGap(cursor, rawText.length);
  }

  // Sort & merge all skipped ranges
  skippedRanges.sort((a, b) => a.start - b.start || a.end - b.end);
  const mergedSkipped: RangeSpan[] = [];
  for (const r of skippedRanges) {
    if (mergedSkipped.length === 0) {
      mergedSkipped.push({ ...r });
    } else {
      const prev = mergedSkipped[mergedSkipped.length - 1];
      if (r.start <= prev.end) {
        prev.end = Math.max(prev.end, r.end);
      } else {
        mergedSkipped.push({ ...r });
      }
    }
  }

  // Construct filteredText + exact offsetMap
  const outChars: string[] = [];
  const offsetMap: number[] = [];

  const appendChar = (ch: string, origIdx: number) => {
    // Collapse redundant spaces introduced around skipped spans
    if (ch === ' ' && outChars.length > 0 && (outChars[outChars.length - 1] === ' ' || outChars[outChars.length - 1] === '\n')) {
      return;
    }
    outChars.push(ch);
    offsetMap.push(origIdx);
  };

  let pos = 0;
  for (const skip of mergedSkipped) {
    while (pos < skip.start) {
      appendChar(rawText[pos], pos);
      pos++;
    }
    // Preserve word separation across skipped range if surrounding characters are word-like
    const prevIsWord = pos > 0 && /[\p{L}\p{N}]/u.test(rawText[pos - 1]);
    const nextIsWord = skip.end < rawText.length && /[\p{L}\p{N}]/u.test(rawText[skip.end]);
    const hasNewline = rawText.slice(skip.start, skip.end).includes('\n');
    if (hasNewline) {
      appendChar('\n', skip.start);
    } else if (prevIsWord && nextIsWord) {
      appendChar(' ', skip.start);
    }
    pos = skip.end;
  }

  while (pos < rawText.length) {
    appendChar(rawText[pos], pos);
    pos++;
  }

  return {
    rawText,
    filteredText: outChars.join(''),
    offsetMap,
    skippedRanges: mergedSkipped,
    filteredCount: mergedSkipped.length,
  };
}

/**
 * Map a match from filteredText back to exact character indices [start, end) in rawText.
 */
export function mapFilteredSpanToRaw(
  offsetMap: number[],
  rawLength: number,
  filteredOffset: number,
  filteredLength: number
): { start: number; end: number } | null {
  if (
    filteredOffset < 0 ||
    filteredLength <= 0 ||
    filteredOffset >= offsetMap.length
  ) {
    return null;
  }
  const endIdx = Math.min(filteredOffset + filteredLength - 1, offsetMap.length - 1);
  const start = offsetMap[filteredOffset];
  const end = Math.min(rawLength, offsetMap[endIdx] + 1);
  if (end <= start) return null;
  return { start, end };
}

/**
 * Determine if a returned LanguageTool match should be suppressed by post-validation
 * (e.g. grammar ripple from masked spans, proper-noun / surname heuristics, protected vocabulary).
 */
export function shouldSuppressApiMatch(
  rawWord: string,
  rawText: string,
  origStart: number,
  origEnd: number,
  ruleId: string,
  skippedRanges: RangeSpan[],
  options: {
    ignoreSymbols: boolean;
    ignoreUppercase: boolean;
    ignoredWords: Set<string>;
    extraAllowedWords?: Set<string>;
  },
  extraMeta?: {
    categoryId?: string;
    issueType?: string;
    replacements?: string[];
  }
): boolean {
  const trimmed = rawWord.trim();
  if (!trimmed) return true;

  // Suppress whitespace/punctuation/casing artifacts (sentence-start capitalization, bullets, post-colon casing)
  if (
    ruleId === 'WHITESPACE_RULE' ||
    ruleId === 'DOUBLE_PUNCTUATION' ||
    ruleId === 'UNPAIRED_BRACKETS' ||
    ruleId === 'COMMA_PARENTHESIS_WHITESPACE' ||
    ruleId === 'EN_QUOTES' ||
    ruleId === 'UPPERCASE_SENTENCE_START' ||
    extraMeta?.categoryId === 'CASING' ||
    /UPPERCASE|LOWERCASE|CAPS_AFTER|CAPITALIZ|CASE_SENSITIV/i.test(ruleId)
  ) {
    return true;
  }

  // Never flag a correctly spelled word solely because a rule wants to change its capitalization (e.g. "εγκατάσταση" -> "Εγκατάσταση")
  if (extraMeta?.replacements && extraMeta.replacements.length > 0) {
    const nonEmptyReps = extraMeta.replacements.map((r) => r.trim()).filter(Boolean);
    if (
      nonEmptyReps.length > 0 &&
      nonEmptyReps.every((r) => r.toLowerCase() === trimmed.toLowerCase())
    ) {
      return true;
    }
  }

  // If the match span overlaps any skipped range (e.g. URL/HTML/quote/code block), suppress it
  for (const r of skippedRanges) {
    if (origStart < r.end && origEnd > r.start) {
      return true;
    }
  }

  // Re-run token-level allowlist & technical rules
  if (shouldSkipToken(trimmed, options)) {
    return true;
  }

  // Name & Entity heuristic for spelling rules on capitalized proper nouns
  const isSpellingRule =
    /MORFOLOGIK|HUNSPELL|SPELLING|TYPO/i.test(ruleId) ||
    !ruleId;
  if (isSpellingRule && /^\p{Lu}\p{Ll}{2,}$/u.test(trimmed)) {
    // Check if capitalized word appears mid-sentence (not right after start or . ! ? \n)
    const before = rawText.slice(Math.max(0, origStart - 3), origStart);
    const isSentenceStart = origStart === 0 || /(?:^|[.!?\n]\s*)$/.test(before);
    if (!isSentenceStart) {
      return true;
    }
    if (SURNAME_SUFFIX_REGEX.test(trimmed)) {
      return true;
    }
  }

  return false;
}

/**
 * Split long filtered texts exceeding 4,500 chars into natural-boundary chunks
 * (up to 6 chunks x 2,500 chars).
 */
export function chunkFilteredText(
  text: string,
  threshold = 4500,
  chunkSize = 2500,
  maxChunks = 6
): { chunks: TextChunk[]; truncated: boolean } {
  if (text.length <= threshold) {
    return {
      chunks: text.trim() ? [{ text, filteredOffset: 0 }] : [],
      truncated: false,
    };
  }

  const chunks: TextChunk[] = [];
  let cursor = 0;

  while (cursor < text.length && chunks.length < maxChunks) {
    let end = Math.min(text.length, cursor + chunkSize);
    if (end < text.length) {
      // Prefer paragraph, sentence, or whitespace boundary within the trailing 400 chars
      const windowStart = Math.max(cursor + Math.floor(chunkSize * 0.6), end - 400);
      const slice = text.slice(windowStart, end);
      const nlIdx = slice.lastIndexOf('\n');
      const sentIdx = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
      const spaceIdx = slice.lastIndexOf(' ');
      if (nlIdx > 0) {
        end = windowStart + nlIdx + 1;
      } else if (sentIdx > 0) {
        end = windowStart + sentIdx + 2;
      } else if (spaceIdx > 0) {
        end = windowStart + spaceIdx + 1;
      }
    }

    const chunkStr = text.slice(cursor, end);
    if (chunkStr.trim()) {
      chunks.push({ text: chunkStr, filteredOffset: cursor });
    }
    cursor = end;
  }

  return {
    chunks,
    truncated: cursor < text.length,
  };
}

/**
 * Detect Greeklish (Latin-transliterated Greek) before dispatching to the spell check API.
 */
export function detectGreeklish(filteredText: string): GreeklishAnalysis {
  const words = filteredText.match(/[a-zA-Z]{2,}/g) || [];
  if (words.length < 2) {
    return { isGreeklish: false, confidence: 'low', sampleTokens: [] };
  }

  const sampleList: string[] = [];
  let dictHits = 0;
  let patternHits = 0;

  for (const w of words) {
    const lower = w.toLowerCase();
    if (GREEKLISH_DICTIONARY.has(lower)) {
      dictHits++;
      if (sampleList.length < 6) sampleList.push(w);
    } else if (
      /^(?:mp|nt|gk|tz|ks|ps)[a-z]{2,}|[a-z]{3,}(?:oume|eis|ete|oun|ane|ikos|iki|iko|ws|w)$/.test(lower) &&
      !ENTITY_AND_DOMAIN_ALLOWLIST.has(lower) &&
      !PROTECTED_CODE_ALLOWLIST.has(lower)
    ) {
      patternHits++;
      if (sampleList.length < 6) sampleList.push(w);
    }
  }

  const uniqueSamples = Array.from(new Set(sampleList)).slice(0, 4);
  const isGreeklish = dictHits >= 2 || (dictHits >= 1 && patternHits >= 2) || patternHits >= 4;

  return {
    isGreeklish,
    confidence: dictHits >= 3 ? 'high' : isGreeklish ? 'medium' : 'low',
    sampleTokens: uniqueSamples,
  };
}

/**
 * Extract document text directly from ProseMirror along with exact PM position segments
 * and ProseMirror codeBlock / inline code / link mark protected ranges.
 */
export function extractProseMirrorTextWithMap(
  doc: { descendants: (cb: (node: any, pos: number) => boolean | void) => void }
): { rawText: string; segments: TextSegment[]; markProtectedRanges: RangeSpan[] } {
  let rawText = '';
  const segments: TextSegment[] = [];
  const markProtectedRanges: RangeSpan[] = [];
  let isFirstTextBlock = true;
  let inCodeBlock = false;

  doc.descendants((node, pos) => {
    if (node.isTextblock) {
      if (!isFirstTextBlock) {
        rawText += '\n\n';
      }
      isFirstTextBlock = false;
      inCodeBlock = node.type?.name === 'codeBlock';
    } else if (node.type?.name === 'hardBreak') {
      rawText += '\n';
    } else if (node.isText && node.text) {
      const textStart = rawText.length;
      rawText += node.text;
      const textEnd = rawText.length;
      segments.push({
        textStart,
        textEnd,
        pmStart: pos,
      });

      const hasCodeOrLinkMark =
        Array.isArray(node.marks) &&
        node.marks.some((m: any) => m.type?.name === 'code' || m.type?.name === 'link');
      if (inCodeBlock || hasCodeOrLinkMark) {
        markProtectedRanges.push({
          start: textStart,
          end: textEnd,
          reason: inCodeBlock ? 'pm-codeblock' : 'pm-mark',
        });
      }
    }
  });

  return { rawText, segments, markProtectedRanges };
}

/**
 * Resolve exact [origStart, origEnd) in rawText to ProseMirror document [from, to].
 */
export function mapRawRangeToPmRange(
  segments: TextSegment[],
  origStart: number,
  origEnd: number
): { from: number; to: number } | null {
  let pmFrom = -1;
  let pmTo = -1;

  for (const seg of segments) {
    if (pmFrom === -1 && origStart >= seg.textStart && origStart <= seg.textEnd) {
      pmFrom = seg.pmStart + (origStart - seg.textStart);
    }
    if (origEnd >= seg.textStart && origEnd <= seg.textEnd) {
      pmTo = seg.pmStart + (origEnd - seg.textStart);
    }
  }

  if (pmFrom !== -1 && pmTo !== -1 && pmTo > pmFrom) {
    return { from: pmFrom, to: pmTo };
  }
  return null;
}

/**
 * Fast 32-bit FNV-1a hash for paragraph & document delta caching.
 */
export function hashTextFNV1a(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export interface ParagraphSlice {
  start: number;
  end: number;
  text: string;
  hash: string;
}

/**
 * Split filtered text into non-empty paragraph slices preserving exact filtered offsets.
 */
export function splitParagraphBlocks(filteredText: string): ParagraphSlice[] {
  const blocks: ParagraphSlice[] = [];
  const sepRegex = /\n{2,}/g;
  let lastStart = 0;
  let m: RegExpExecArray | null;

  const pushSlice = (start: number, end: number) => {
    if (end <= start) return;
    const text = filteredText.slice(start, end);
    if (!text.trim()) return;
    blocks.push({ start, end, text, hash: hashTextFNV1a(text) });
  };

  while ((m = sepRegex.exec(filteredText)) !== null) {
    pushSlice(lastStart, m.index);
    lastStart = m.index + m[0].length;
  }
  pushSlice(lastStart, filteredText.length);
  return blocks;
}

