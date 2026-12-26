import type {
  CognitiveCategory,
  ConcreteDifficulty,
  Language,
  MatchingPair,
  QuestionType,
  QuizQuestion,
} from '../../types';
import { generateId } from '../../utils/cn';

interface SourceSentence {
  text: string;
  pageNumber: number;
}

interface DefinitionFact {
  term: string;
  definition: string;
  sentence: string;
  pageNumber: number;
}

interface NumericFact {
  value: number;
  rawValue: string;
  unit: string;
  sentence: string;
  pageNumber: number;
}

const EN_STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'can', 'will', 'into', 'than', 'then', 'when', 'where', 'which', 'what', 'who',
  'their', 'there', 'these', 'those', 'about', 'other', 'such', 'more', 'most', 'some', 'many',
  'also', 'very', 'only', 'over', 'both', 'each', 'between', 'during', 'through', 'before', 'after',
  'under', 'while', 'using', 'used', 'based', 'been', 'being', 'does', 'done', 'make', 'makes',
  'made', 'may', 'might', 'must', 'should', 'could', 'would', 'well', 'thus', 'therefore', 'however',
  'because', 'within', 'without', 'since', 'often', 'called', 'known', 'refers', 'defined', 'means',
  'chapter', 'section', 'page', 'figure', 'table', 'study', 'guide',
  'free', 'high', 'low', 'total', 'main', 'first', 'second', 'third', 'next', 'final', 'large',
  'small', 'major', 'minor', 'core', 'true', 'false', 'same', 'like', 'good', 'long', 'short',
  'fast', 'slow', 'full', 'part', 'form', 'rate', 'role', 'step', 'type', 'case', 'less', 'much',
  'even', 'every', 'four', 'five', 'three', 'zero', 'half', 'real', 'basic', 'common', 'simple',
]);

const FA_STOPWORDS = new Set([
  'است', 'هست', 'نیست', 'بود', 'شد', 'شود', 'می‌شود', 'میشود', 'می‌کند', 'میکند', 'دارد', 'دارند',
  'این', 'آن', 'که', 'را', 'در', 'به', 'از', 'با', 'برای', 'تا', 'بر', 'یا', 'اما', 'اگر', 'هم',
  'یک', 'دو', 'سه', 'چهار', 'پنج', 'هر', 'همه', 'اینها', 'آنها', 'خود', 'شما', 'ما', 'ایشان', 'وی', 'او',
  'چون', 'زیرا', 'ولی', 'نیز', 'پس', 'بسیار', 'فقط', 'بیشتر', 'کمتر', 'بین', 'روی', 'زیر',
  'قبل', 'بعد', 'دارای', 'مانند', 'مثل', 'عبارت', 'نامیده', 'گفته', 'فصل', 'بخش', 'صفحه',
  'اصلی', 'مهم', 'اول', 'دوم', 'سوم', 'کلی', 'مجموع', 'بخش', 'حالت', 'نوع', 'زیاد', 'کاملا',
]);

const KNOWN_UNITS = [
  '%', 'ATP', 'NADH', 'FADH2', 'kJ/mol', 'kJ', 'kcal', 'cal', '°C', 'nm', 'μm', 'mm', 'cm',
  'km', 'mg', 'kg', 'mol', 'mM', 'M', 'Hz', 'kHz', 'MHz', 'Pa', 'kPa', 'bar', 'atm', 'eV',
  'ms', 'min', 'hr', 'h', 's', 'm', 'g', 'J', 'W', 'V', 'A', 'N', 'K', 'L', 'mL',
  'درصد', 'درجه', 'کیلومتر', 'متر', 'سانتی‌متر', 'میلی‌متر', 'کیلوگرم', 'گرم', 'ثانیه', 'دقیقه',
  'ساعت', 'سال', 'مول', 'ژول', 'وات', 'ولت', 'آمپر', 'نیوتن', 'لیتر',
];

function cleanWhitespace(text: string): string {
  return text.replace(/\u200f|\u200e/g, '').replace(/\s+/g, ' ').trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    seed ^= seedStr.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function extractSentences(
  pages: Array<{ pageNumber: number; text: string }>
): SourceSentence[] {
  const results: SourceSentence[] = [];
  for (const page of pages) {
    const rawLines = page.text
      .split(/\r?\n/)
      .map((l) => cleanWhitespace(l))
      .filter((l) => l.length > 0);

    // Join wrapped lines gently, keeping blank/bullet/numbered boundaries distinct
    const blocks: string[] = [];
    let current = '';
    for (const line of rawLines) {
      const isHeadingLike =
        /^(chapter|section|unit|part|فصل|بخش|درس)\s+/i.test(line) && line.length < 90;
      const isListLine = /^([0-9۰-۹]+[.)]|[-•*])\s+/.test(line);
      if (isHeadingLike || isListLine) {
        if (current) {
          blocks.push(current);
          current = '';
        }
        blocks.push(line);
      } else {
        current = current ? `${current} ${line}` : line;
      }
    }
    if (current) blocks.push(current);

    for (const block of blocks) {
      const pieces = block
        .split(/(?<=[.!?؟؛])\s+/)
        .map((s) => cleanWhitespace(s))
        .filter((s) => s.length >= 28 && s.length <= 360);

      for (const s of pieces) {
        if (/^(chapter|section|unit|part|فصل|بخش|درس)\s+/i.test(s) && s.length < 100 && !/[.!?؟]$/.test(s)) {
          continue;
        }
        if (/^(chapter|section|page)\s+\d+$/i.test(s)) continue;
        // Skip sentences that are mostly digits/symbols
        const letterCount = (s.match(/[A-Za-z\u0600-\u06FF]/g) || []).length;
        if (letterCount < 18) continue;
        results.push({ text: s, pageNumber: page.pageNumber });
      }
    }
  }
  return results;
}

function extractDefinitions(sentences: SourceSentence[]): DefinitionFact[] {
  const defs: DefinitionFact[] = [];
  const seen = new Set<string>();

  const addDef = (term: string, definition: string, sentence: string, pageNumber: number) => {
    const t = cleanWhitespace(term).replace(/^[-•*\d.)]+\s*/, '').replace(/[.:،؛]+$/, '');
    const d = cleanWhitespace(definition).replace(/^[.:،؛]+\s*/, '');
    if (t.length < 2 || t.length > 52) return;
    if (t.split(/\s+/).length > 6) return;
    if (d.length < 18 || d.length > 260) return;
    const key = t.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    defs.push({ term: t, definition: d, sentence, pageNumber });
  };

  for (const s of sentences) {
    // Pattern 1: "Term: definition"
    const colonMatch = s.text.match(/^([^:]{2,48}):\s+(.{20,})$/);
    if (colonMatch && !/^(chapter|section|note|example|figure|table|فصل|بخش|نکته|مثال)/i.test(colonMatch[1])) {
      addDef(colonMatch[1], colonMatch[2], s.text, s.pageNumber);
      continue;
    }

    // Pattern 2: English definitional verbs
    const enMatch = s.text.match(
      /^([A-Z][A-Za-z0-9\s\-()]{1,42}?)\s+(?:is defined as|refers to|is the process (?:by which|of)|consists of|converts|produces|catalyzes|drives|stores|breaks down|is a|is an|are)\s+(.{18,})$/
    );
    if (enMatch) {
      addDef(enMatch[1], enMatch[2], s.text, s.pageNumber);
      continue;
    }

    // Pattern 3: Persian definitional patterns
    const faMatch = s.text.match(
      /^(.{2,42}?)\s+(?:عبارت است از|به معنای|شامل|نوعی|فرآیندی است که|واکنشی است که|مسئول|باعث)\s+(.{16,})$/
    );
    if (faMatch) {
      addDef(faMatch[1], faMatch[2], s.text, s.pageNumber);
      continue;
    }

    // Pattern 4: "... is called Term" / "... نامیده می‌شود"
    const faCalled = s.text.match(/^(.{18,}?)\s+را\s+([^.،]{2,36}?)\s+(?:می‌نامند|نامیده می‌شود|می‌گویند)/);
    if (faCalled) {
      addDef(faCalled[2], faCalled[1], s.text, s.pageNumber);
    }
  }

  return defs;
}

function extractNumericFacts(sentences: SourceSentence[]): NumericFact[] {
  const facts: NumericFact[] = [];
  const unitAlt = KNOWN_UNITS.map(escapeRegExp).sort((a, b) => b.length - a.length).join('|');
  const regex = new RegExp(`(?<![A-Za-z\\d])(\\d+(?:\\.\\d+)?)\\s*(${unitAlt})?(?![A-Za-z])`, 'g');

  for (const s of sentences) {
    let match: RegExpExecArray | null;
    regex.lastIndex = 0;
    while ((match = regex.exec(s.text)) !== null) {
      const rawValue = match[1];
      const num = Number(rawValue);
      const unit = (match[2] || '').trim();
      if (!Number.isFinite(num)) continue;
      // Ignore chapter/page citations or lone small list numbers
      const before = s.text.slice(Math.max(0, match.index - 14), match.index);
      if (/(chapter|section|page|fig|table|فصل|بخش|صفحه)\s*$/i.test(before)) continue;
      if (!unit && num <= 4 && rawValue.indexOf('.') === -1) continue;
      if (num > 1900 && num < 2100 && !unit) continue; // likely a year without unit
      // Prefer facts with explicit units or meaningful quantities
      facts.push({ value: num, rawValue, unit, sentence: s.text, pageNumber: s.pageNumber });
      break;
    }
  }
  return facts;
}

function extractSalientTerms(sentences: SourceSentence[]): string[] {
  const freq = new Map<string, number>();
  const display = new Map<string, string>();

  for (const s of sentences) {
    const tokens = s.text.match(/[A-Za-z][A-Za-z0-9\-]{2,}|[\u0600-\u06FF\u200c]{3,}/g) || [];
    for (const tok of tokens) {
      const clean = tok.replace(/^[\-]+|[\-]+$/g, '');
      const lower = clean.toLowerCase();
      if (clean.length < 4 && !/^[A-Z]{2,5}$/.test(clean)) continue;
      if (EN_STOPWORDS.has(lower) || FA_STOPWORDS.has(lower)) continue;
      freq.set(lower, (freq.get(lower) || 0) + 1);
      if (!display.has(lower) || /^[A-Z]/.test(clean)) {
        display.set(lower, clean);
      }
    }
  }

  return Array.from(freq.entries())
    .sort((a, b) => {
      // Favor acronyms / capitalized terms slightly and moderate frequency
      const termA = display.get(a[0]) || a[0];
      const termB = display.get(b[0]) || b[0];
      const boostA = /^[A-Z]{2,6}$/.test(termA) ? 1.5 : 0;
      const boostB = /^[A-Z]{2,6}$/.test(termB) ? 1.5 : 0;
      return b[1] + boostB + termB.length * 0.04 - (a[1] + boostA + termA.length * 0.04);
    })
    .map(([k]) => display.get(k) || k)
    .slice(0, 60);
}

function extractSequenceSteps(pages: Array<{ pageNumber: number; text: string }>): {
  items: string[];
  pageNumber: number;
} | null {
  for (const page of pages) {
    const lines = page.text
      .split(/\r?\n/)
      .map((l) => cleanWhitespace(l))
      .filter((l) => l.length > 0);

    // Look for consecutive numbered lines: 1. ... 2. ... 3. ...
    const numbered: string[] = [];
    for (const line of lines) {
      const m = line.match(/^([0-9۰-۹]+)[.)]\s+(.{8,140})$/);
      if (m) {
        numbered.push(cleanWhitespace(m[2]));
      } else if (numbered.length >= 3) {
        break;
      } else if (numbered.length > 0 && line.length < 90) {
        numbered.length = 0;
      }
    }
    if (numbered.length >= 3) {
      return { items: numbered.slice(0, 5), pageNumber: page.pageNumber };
    }
  }

  // Fallback: sentences expressing stages using transition words
  const allSentences = extractSentences(pages);
  const stageRegex = /\b(first|second|third|next|then|finally|stage\s+\d|step\s+\d|glycolysis|krebs|citric acid|electron transport)\b|(اولین|دومین|سومین|سپس|پس از آن|در نهایت|مرحله)/i;
  const stageSentences = allSentences.filter((s) => stageRegex.test(s.text));
  if (stageSentences.length >= 3) {
    return {
      items: stageSentences.slice(0, 4).map((s) =>
        s.text.length > 96 ? `${s.text.slice(0, 93).trim()}...` : s.text
      ),
      pageNumber: stageSentences[0].pageNumber,
    };
  }

  return null;
}

function shortenClause(text: string, maxLen = 92): string {
  const cleaned = cleanWhitespace(text).replace(/[.;،]+$/, '');
  if (cleaned.length <= maxLen) return cleaned;
  const cut = cleaned.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}...`;
}

function extractTopic(text: string, fallback: string): string {
  const words = text
    .replace(/[^\w\s\u0600-\u06FF]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !EN_STOPWORDS.has(w.toLowerCase()) && !FA_STOPWORDS.has(w));
  if (words.length >= 2) return `${words[0]} ${words[1]}`.slice(0, 32);
  if (words.length === 1) return words[0].slice(0, 32);
  return fallback;
}

function pickDistractors(target: string, pool: string[], count: number, seed: string): string[] {
  const targetLower = target.toLowerCase();
  const candidates = seededShuffle(
    pool.filter((p) => {
      const lower = p.toLowerCase();
      return (
        lower !== targetLower &&
        !lower.includes(targetLower) &&
        !targetLower.includes(lower) &&
        p.trim().length >= 2
      );
    }),
    seed
  );
  return candidates.slice(0, count);
}

export interface LocalGenerationParams {
  pages: Array<{ pageNumber: number; text: string }>;
  quizId: string;
  documentId?: string;
  questionCount: number;
  questionTypes: QuestionType[];
  difficulty: ConcreteDifficulty;
  language: Language;
  cognitiveCategories: CognitiveCategory[];
  defaultTopic: string;
}

export function generateLocalQuestionsFromPages(params: LocalGenerationParams): QuizQuestion[] {
  const nonEmptyPages = params.pages.filter((p) => cleanWhitespace(p.text).length > 0);
  if (nonEmptyPages.length === 0) return [];

  const sentences = extractSentences(nonEmptyPages);
  if (sentences.length === 0) return [];

  const definitions = extractDefinitions(sentences);
  const numericFacts = extractNumericFacts(sentences);
  const salientTerms = extractSalientTerms(sentences);
  const sequence = extractSequenceSteps(nonEmptyPages);
  const isFa = params.language === 'fa';

  const fallbackCognitive: CognitiveCategory = params.cognitiveCategories[0] || 'understanding';
  const requestedTypes: QuestionType[] =
    params.questionTypes.length > 0 ? params.questionTypes : ['multiple_choice', 'true_false'];

  const questions: QuizQuestion[] = [];
  const usedSentences = new Set<string>();
  const usedDefs = new Set<string>();
  const usedNumeric = new Set<string>();
  let usedMatching = false;
  let usedOrdering = false;

  const pickUnusedSentence = (): SourceSentence | null => {
    for (const s of sentences) {
      if (!usedSentences.has(s.text)) return s;
    }
    return null;
  };

  const makeMcq = (idx: number): QuizQuestion | null => {
    // Prefer definition-based MCQ first
    const def = definitions.find((d) => !usedDefs.has(d.term.toLowerCase()));
    if (def && definitions.length >= 2) {
      const defTermDistractors = pickDistractors(
        def.term,
        definitions.map((d) => d.term),
        3,
        `${params.quizId}-mcq-def-${idx}`
      );
      const padNeeded = 3 - defTermDistractors.length;
      const padded =
        padNeeded > 0
          ? pickDistractors(
              def.term,
              salientTerms.filter(
                (t) => !defTermDistractors.some((d) => d.toLowerCase() === t.toLowerCase())
              ),
              padNeeded,
              `${params.quizId}-mcq-pad-${idx}`
            )
          : [];
      const termDistractors = [...defTermDistractors, ...padded];
      if (termDistractors.length === 3) {
        usedDefs.add(def.term.toLowerCase());
        usedSentences.add(def.sentence);
        const options = seededShuffle([def.term, ...termDistractors], `${params.quizId}-opt-${idx}`);
        const defShort = shortenClause(def.definition, 160);
        return {
          id: generateId('q'),
          quizId: params.quizId,
          documentId: params.documentId,
          type: 'multiple_choice',
          prompt: isFa
            ? `بر اساس متن سند، کدام مفهوم با این توصیف مطابقت دارد؟ «${defShort}»`
            : `According to the source text, which concept matches this description: "${defShort}"?`,
          options,
          correctAnswer: def.term,
          explanation: isFa
            ? `در صفحه ${def.pageNumber} بیان شده است: ${def.sentence}`
            : `Page ${def.pageNumber} states: "${def.sentence}"`,
          difficulty: params.difficulty,
          cognitiveCategory: fallbackCognitive,
          sourcePages: [def.pageNumber],
          sourceExcerpt: def.sentence,
          topic: def.term.slice(0, 32),
        };
      }
    }

    // Fallback: key-term cloze MCQ from an informative sentence
    const sentence = pickUnusedSentence();
    if (!sentence) return null;
    const matchedTerm = salientTerms.find((term) => {
      const re = new RegExp(`(?<![A-Za-z\\d])${escapeRegExp(term)}(?![A-Za-z\\d])`, 'i');
      return re.test(sentence.text);
    });
    if (!matchedTerm) return null;
    const distractors = pickDistractors(matchedTerm, salientTerms, 3, `${params.quizId}-cmcq-${idx}`);
    if (distractors.length < 3) return null;

    usedSentences.add(sentence.text);
    const re = new RegExp(`(?<![A-Za-z\\d])${escapeRegExp(matchedTerm)}(?![A-Za-z\\d])`, 'i');
    const blanked = sentence.text.replace(re, '___');
    const options = seededShuffle([matchedTerm, ...distractors], `${params.quizId}-copt-${idx}`);
    return {
      id: generateId('q'),
      quizId: params.quizId,
      documentId: params.documentId,
      type: 'multiple_choice',
      prompt: isFa
        ? `کدام گزینه جای خالی را بر اساس صفحه ${sentence.pageNumber} به‌درستی تکمیل می‌کند؟\n«${blanked}»`
        : `Which term best completes this statement from page ${sentence.pageNumber}?\n"${blanked}"`,
      options,
      correctAnswer: matchedTerm,
      explanation: isFa
        ? `عبارت کامل در صفحه ${sentence.pageNumber}: ${sentence.text}`
        : `Exact statement on page ${sentence.pageNumber}: "${sentence.text}"`,
      difficulty: params.difficulty,
      cognitiveCategory: fallbackCognitive,
      sourcePages: [sentence.pageNumber],
      sourceExcerpt: sentence.text,
      topic: extractTopic(sentence.text, params.defaultTopic),
    };
  };

  const makeTrueFalse = (idx: number): QuizQuestion | null => {
    const shouldBeTrue = idx % 2 === 0;
    const sentence = pickUnusedSentence();
    if (!sentence) return null;

    if (shouldBeTrue) {
      usedSentences.add(sentence.text);
      return {
        id: generateId('q'),
        quizId: params.quizId,
        documentId: params.documentId,
        type: 'true_false',
        prompt: isFa
          ? `آیا این گزاره بر اساس متن سند صحیح است؟ «${sentence.text}»`
          : `True or False according to the document: "${sentence.text}"`,
        correctAnswer: true,
        explanation: isFa
          ? `صحیح — این مطلب مستقیماً در صفحه ${sentence.pageNumber} آمده است.`
          : `True — this statement appears directly on page ${sentence.pageNumber}.`,
        difficulty: params.difficulty,
        cognitiveCategory: 'memorization',
        sourcePages: [sentence.pageNumber],
        sourceExcerpt: sentence.text,
        topic: extractTopic(sentence.text, params.defaultTopic),
      };
    }

    // False variant: swap a numeric value OR swap a salient term with another document term
    const numMatch = sentence.text.match(/\b(\d+(?:\.\d+)?)\b/);
    if (numMatch) {
      const origNum = Number(numMatch[1]);
      if (Number.isFinite(origNum) && origNum > 0) {
        const fakeNum = origNum >= 10 ? origNum * 2 : origNum + 3;
        const mutated = sentence.text.replace(numMatch[1], String(fakeNum));
        if (mutated !== sentence.text) {
          usedSentences.add(sentence.text);
          return {
            id: generateId('q'),
            quizId: params.quizId,
            documentId: params.documentId,
            type: 'true_false',
            prompt: isFa
              ? `آیا این گزاره بر اساس متن سند صحیح است؟ «${mutated}»`
              : `True or False according to the document: "${mutated}"`,
            correctAnswer: false,
            explanation: isFa
              ? `غلط — متن اصلی در صفحه ${sentence.pageNumber} عدد «${origNum}» را ذکر کرده است: ${sentence.text}`
              : `False — page ${sentence.pageNumber} states ${origNum}: "${sentence.text}"`,
            difficulty: params.difficulty,
            cognitiveCategory: 'understanding',
            sourcePages: [sentence.pageNumber],
            sourceExcerpt: sentence.text,
            topic: extractTopic(sentence.text, params.defaultTopic),
          };
        }
      }
    }

    const origTerm = salientTerms.find((term) => {
      const re = new RegExp(`(?<![A-Za-z\\d])${escapeRegExp(term)}(?![A-Za-z\\d])`, 'i');
      return re.test(sentence.text);
    });
    if (origTerm) {
      const replacement = pickDistractors(origTerm, salientTerms, 1, `${params.quizId}-tf-${idx}`)[0];
      if (replacement) {
        const re = new RegExp(`(?<![A-Za-z\\d])${escapeRegExp(origTerm)}(?![A-Za-z\\d])`, 'i');
        const mutated = sentence.text.replace(re, replacement);
        usedSentences.add(sentence.text);
        return {
          id: generateId('q'),
          quizId: params.quizId,
          documentId: params.documentId,
          type: 'true_false',
          prompt: isFa
            ? `آیا این گزاره بر اساس متن سند صحیح است؟ «${mutated}»`
            : `True or False according to the document: "${mutated}"`,
          correctAnswer: false,
          explanation: isFa
            ? `غلط — متن اصلی در صفحه ${sentence.pageNumber} به «${origTerm}» اشاره دارد نه «${replacement}».`
            : `False — page ${sentence.pageNumber} refers to "${origTerm}", not "${replacement}": "${sentence.text}"`,
          difficulty: params.difficulty,
          cognitiveCategory: 'understanding',
          sourcePages: [sentence.pageNumber],
          sourceExcerpt: sentence.text,
          topic: extractTopic(sentence.text, params.defaultTopic),
        };
      }
    }

    // Fallback to a true statement if no clean swap exists
    usedSentences.add(sentence.text);
    return {
      id: generateId('q'),
      quizId: params.quizId,
      documentId: params.documentId,
      type: 'true_false',
      prompt: isFa
        ? `آیا این گزاره بر اساس متن سند صحیح است؟ «${sentence.text}»`
        : `True or False according to the document: "${sentence.text}"`,
      correctAnswer: true,
      explanation: isFa
        ? `صحیح — مستقیماً از صفحه ${sentence.pageNumber}.`
        : `True — directly supported by page ${sentence.pageNumber}.`,
      difficulty: params.difficulty,
      cognitiveCategory: 'memorization',
      sourcePages: [sentence.pageNumber],
      sourceExcerpt: sentence.text,
      topic: extractTopic(sentence.text, params.defaultTopic),
    };
  };

  const makeFillBlank = (): QuizQuestion | null => {
    const sentence = pickUnusedSentence();
    if (!sentence) return null;
    const def = definitions.find((d) => d.sentence === sentence.text && !usedDefs.has(d.term.toLowerCase()));
    const targetTerm =
      def?.term ||
      salientTerms.find((term) => {
        const re = new RegExp(`(?<![A-Za-z\\d])${escapeRegExp(term)}(?![A-Za-z\\d])`, 'i');
        return re.test(sentence.text);
      });
    if (!targetTerm) return null;

    const re = new RegExp(`(?<![A-Za-z\\d])${escapeRegExp(targetTerm)}(?![A-Za-z\\d])`, 'i');
    if (!re.test(sentence.text)) return null;
    usedSentences.add(sentence.text);
    if (def) usedDefs.add(def.term.toLowerCase());
    const blanked = sentence.text.replace(re, '___');
    return {
      id: generateId('q'),
      quizId: params.quizId,
      documentId: params.documentId,
      type: 'fill_blank',
      prompt: isFa
        ? `جای خالی را بر اساس متن سند پر کنید:\n${blanked}`
        : `Fill in the blank based on the document:\n${blanked}`,
      correctAnswer: [targetTerm],
      blanksCount: 1,
      explanation: isFa
        ? `پاسخ صحیح «${targetTerm}» است (صفحه ${sentence.pageNumber}).`
        : `The missing term is "${targetTerm}" (page ${sentence.pageNumber}).`,
      difficulty: params.difficulty,
      cognitiveCategory: 'memorization',
      sourcePages: [sentence.pageNumber],
      sourceExcerpt: sentence.text,
      topic: targetTerm.slice(0, 32),
    };
  };

  const makeNumerical = (): QuizQuestion | null => {
    const fact = numericFacts.find((f) => !usedNumeric.has(f.sentence));
    if (!fact) return null;
    usedNumeric.add(fact.sentence);
    usedSentences.add(fact.sentence);
    const re = new RegExp(`(?<![A-Za-z\\d])${escapeRegExp(fact.rawValue)}(?![A-Za-z\\d])`);
    const blanked = fact.sentence.replace(re, '___');
    return {
      id: generateId('q'),
      quizId: params.quizId,
      documentId: params.documentId,
      type: 'numerical',
      prompt: isFa
        ? `مقدار عددی مناسب برای جای خالی را وارد کنید:\n${blanked}`
        : `Enter the missing numerical value from the document:\n${blanked}`,
      correctAnswer: fact.value,
      unit: fact.unit || undefined,
      tolerance: Math.max(0.05, Math.abs(fact.value) * 0.02),
      explanation: isFa
        ? `مقدار دقیق در صفحه ${fact.pageNumber} برابر با ${fact.rawValue}${fact.unit ? ` ${fact.unit}` : ''} است.`
        : `Page ${fact.pageNumber} gives the value ${fact.rawValue}${fact.unit ? ` ${fact.unit}` : ''}: "${fact.sentence}"`,
      difficulty: params.difficulty,
      cognitiveCategory: 'application',
      sourcePages: [fact.pageNumber],
      sourceExcerpt: fact.sentence,
      topic: extractTopic(fact.sentence, params.defaultTopic),
    };
  };

  const makeMatching = (): QuizQuestion | null => {
    if (usedMatching || definitions.length < 3) return null;
    const chosen = definitions.slice(0, 4);
    usedMatching = true;
    const matchingPairs: MatchingPair[] = chosen.map((d, i) => ({
      id: `p${i + 1}`,
      left: d.term,
      right: shortenClause(d.definition, 84),
    }));
    const answerMap: Record<string, string> = {};
    for (const pair of matchingPairs) {
      answerMap[pair.left] = pair.right;
    }
    const pages = Array.from(new Set(chosen.map((d) => d.pageNumber)));
    return {
      id: generateId('q'),
      quizId: params.quizId,
      documentId: params.documentId,
      type: 'matching',
      prompt: isFa
        ? 'هر مفهوم را با تعریف درست آن بر اساس متن سند جفت کنید.'
        : 'Match each concept with its correct description from the source text.',
      matchingPairs,
      correctAnswer: answerMap,
      explanation: isFa
        ? `تطبیق‌ها مستقیماً از تعاریف موجود در صفحات ${pages.join('، ')} استخراج شده‌اند.`
        : `Pairs are taken directly from definitions on page(s) ${pages.join(', ')}.`,
      difficulty: params.difficulty,
      cognitiveCategory: 'understanding',
      sourcePages: pages,
      sourceExcerpt: chosen.map((d) => d.sentence).join(' '),
      topic: params.defaultTopic.slice(0, 32),
    };
  };

  const makeOrdering = (): QuizQuestion | null => {
    if (usedOrdering || !sequence || sequence.items.length < 3) return null;
    usedOrdering = true;
    return {
      id: generateId('q'),
      quizId: params.quizId,
      documentId: params.documentId,
      type: 'ordering',
      prompt: isFa
        ? 'مراحل زیر را به ترتیب صحیحی که در سند آمده است مرتب کنید.'
        : 'Arrange the following steps in the correct order as described in the document.',
      orderingItems: sequence.items,
      correctAnswer: [...sequence.items],
      explanation: isFa
        ? `ترتیب صحیح بر اساس صفحه ${sequence.pageNumber} سند تنظیم شده است.`
        : `Correct order follows the sequence presented on page ${sequence.pageNumber}.`,
      difficulty: params.difficulty,
      cognitiveCategory: 'analysis',
      sourcePages: [sequence.pageNumber],
      sourceExcerpt: sequence.items.join(' '),
      topic: params.defaultTopic.slice(0, 32),
    };
  };

  const makeShortAnswer = (): QuizQuestion | null => {
    const def = definitions.find((d) => !usedDefs.has(d.term.toLowerCase()));
    if (def) {
      usedDefs.add(def.term.toLowerCase());
      usedSentences.add(def.sentence);
      return {
        id: generateId('q'),
        quizId: params.quizId,
        documentId: params.documentId,
        type: 'short_answer',
        prompt: isFa
          ? `بر اساس صفحه ${def.pageNumber}، «${def.term}» را به‌طور خلاصه توضیح دهید.`
          : `Based on page ${def.pageNumber}, briefly explain "${def.term}".`,
        correctAnswer: def.sentence,
        rubric: isFa
          ? [`اشاره به مفهوم کلیدی «${def.term}»`, 'بیان دقیق نقش یا ویژگی اصلی بر اساس متن']
          : [`Clearly defines "${def.term}"`, 'Includes the key mechanism or property from the source text'],
        explanation: isFa
          ? `پاسخ مرجع از صفحه ${def.pageNumber}: ${def.sentence}`
          : `Reference excerpt from page ${def.pageNumber}: "${def.sentence}"`,
        difficulty: params.difficulty,
        cognitiveCategory: 'understanding',
        sourcePages: [def.pageNumber],
        sourceExcerpt: def.sentence,
        topic: def.term.slice(0, 32),
      };
    }

    const sentence = pickUnusedSentence();
    if (!sentence) return null;
    usedSentences.add(sentence.text);
    const topic = extractTopic(sentence.text, params.defaultTopic);
    return {
      id: generateId('q'),
      quizId: params.quizId,
      documentId: params.documentId,
      type: 'short_answer',
      prompt: isFa
        ? `نکته کلیدی درباره «${topic}» در صفحه ${sentence.pageNumber} را با زبان خودتان خلاصه کنید.`
        : `Summarize the key point about "${topic}" described on page ${sentence.pageNumber}.`,
      correctAnswer: sentence.text,
      rubric: isFa
        ? ['ذکر ایده اصلی متن منبع', 'دقت علمی بدون افزودن اطلاعات نادرست']
        : ['Captures the core claim accurately', 'Grounded in the cited page excerpt'],
      explanation: isFa
        ? `مرجع در صفحه ${sentence.pageNumber}: ${sentence.text}`
        : `Reference from page ${sentence.pageNumber}: "${sentence.text}"`,
      difficulty: params.difficulty,
      cognitiveCategory: 'understanding',
      sourcePages: [sentence.pageNumber],
      sourceExcerpt: sentence.text,
      topic,
    };
  };

  const makeEssay = (): QuizQuestion | null => {
    const pick = nonEmptyPages[questions.length % nonEmptyPages.length];
    const pageSentences = sentences.filter((s) => s.pageNumber === pick.pageNumber).slice(0, 3);
    if (pageSentences.length === 0) return null;
    const topic = extractTopic(pageSentences[0].text, params.defaultTopic);
    return {
      id: generateId('q'),
      quizId: params.quizId,
      documentId: params.documentId,
      type: 'essay',
      prompt: isFa
        ? `مفاهیم اصلی صفحه ${pick.pageNumber} پیرامون «${topic}» را تحلیل کرده و ارتباط میان آن‌ها را توضیح دهید.`
        : `Analyze the key concepts on page ${pick.pageNumber} related to "${topic}" and explain how they connect.`,
      correctAnswer: pageSentences.map((s) => s.text).join(' '),
      rubric: isFa
        ? [
            'معرفی دقیق مفاهیم کلیدی متن',
            'تبیین ارتباط علت و معلولی یا ساختاری میان مفاهیم',
            'استناد صحیح به نکات صفحه منبع',
          ]
        : [
            'Identifies the main concepts from the source page',
            'Explains relationships or mechanisms clearly',
            'Supports claims with evidence from the excerpt',
          ],
      explanation: isFa
        ? `پاسخ خوب باید نکات کلیدی صفحه ${pick.pageNumber} را پوشش دهد.`
        : `A strong response synthesizes the core ideas presented on page ${pick.pageNumber}.`,
      difficulty: params.difficulty,
      cognitiveCategory: 'analysis',
      sourcePages: [pick.pageNumber],
      sourceExcerpt: pageSentences.map((s) => s.text).join(' '),
      topic,
    };
  };

  const buildByType = (type: QuestionType, idx: number): QuizQuestion | null => {
    switch (type) {
      case 'multiple_choice':
        return makeMcq(idx);
      case 'true_false':
        return makeTrueFalse(idx);
      case 'fill_blank':
        return makeFillBlank();
      case 'numerical':
        return makeNumerical();
      case 'matching':
        return makeMatching();
      case 'ordering':
        return makeOrdering();
      case 'short_answer':
        return makeShortAnswer();
      case 'essay':
        return makeEssay();
    }
  };

  const target = Math.max(1, params.questionCount);
  let attempts = 0;
  const maxAttempts = target * 4;

  while (questions.length < target && attempts < maxAttempts) {
    const requestedType = requestedTypes[attempts % requestedTypes.length];
    let q = buildByType(requestedType, attempts);

    // If a specific type ran out of eligible source structures (e.g. only 1 ordering sequence),
    // gracefully fall back to another requested or versatile grounded type.
    if (!q && attempts >= requestedTypes.length) {
      const fallbacks: QuestionType[] = ['multiple_choice', 'true_false', 'fill_blank', 'short_answer'];
      for (const fb of fallbacks) {
        if (requestedTypes.includes(fb) || attempts >= requestedTypes.length * 2) {
          q = buildByType(fb, attempts);
          if (q) break;
        }
      }
    }

    if (q) {
      const norm = q.prompt.toLowerCase().trim();
      if (!questions.some((existing) => existing.prompt.toLowerCase().trim() === norm)) {
        questions.push(q);
      }
    }
    attempts++;
  }

  return questions;
}
