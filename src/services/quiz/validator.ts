import { z } from 'zod';
import type {
  CognitiveCategory,
  ConcreteDifficulty,
  QuestionType,
  QuizQuestion,
} from '../../types';
import { generateId } from '../../utils/cn';

const questionTypeSchema = z.enum([
  'multiple_choice',
  'true_false',
  'short_answer',
  'fill_blank',
  'numerical',
  'essay',
  'matching',
  'ordering',
]);

const difficultySchema = z.enum(['easy', 'medium', 'hard']);

const cognitiveSchema = z.enum([
  'memorization',
  'understanding',
  'application',
  'analysis',
  'evaluation',
  'problem_solving',
]);

const rawQuestionSchema = z.object({
  type: questionTypeSchema,
  prompt: z.string().min(6),
  options: z.array(z.string()).optional(),
  correctAnswer: z.any(),
  explanation: z.string().min(4).default(''),
  difficulty: difficultySchema.optional(),
  cognitiveCategory: cognitiveSchema.optional(),
  sourcePages: z.array(z.number().int().positive()).optional(),
  sourceExcerpt: z.string().optional(),
  topic: z.string().min(1).optional(),
  unit: z.string().optional(),
  tolerance: z.number().nonnegative().optional(),
  rubric: z.array(z.string()).optional(),
  matchingPairs: z
    .array(
      z.object({
        id: z.string().optional(),
        left: z.string().min(1),
        right: z.string().min(1),
      })
    )
    .optional(),
  orderingItems: z.array(z.string().min(1)).optional(),
});

export interface ValidationResult {
  validQuestions: QuizQuestion[];
  rejectedCount: number;
  reasons: string[];
}

function normalizePromptKey(prompt: string): string {
  return prompt.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').trim();
}

export function validateAndNormalizeQuestions(
  rawPayload: unknown,
  context: {
    quizId: string;
    documentId?: string;
    allowedPages: number[];
    fallbackDifficulty: ConcreteDifficulty;
    fallbackCognitive: CognitiveCategory;
    defaultTopic?: string;
  }
): ValidationResult {
  const list = Array.isArray(rawPayload)
    ? rawPayload
    : rawPayload && typeof rawPayload === 'object' && Array.isArray((rawPayload as { questions?: unknown }).questions)
      ? (rawPayload as { questions: unknown[] }).questions
      : [];

  const validQuestions: QuizQuestion[] = [];
  const seenPrompts = new Set<string>();
  const reasons: string[] = [];
  let rejectedCount = 0;

  const allowedSet = new Set(context.allowedPages);

  for (const item of list) {
    const parsed = rawQuestionSchema.safeParse(item);
    if (!parsed.success) {
      rejectedCount++;
      reasons.push('schema_mismatch');
      continue;
    }

    const q = parsed.data;
    const promptKey = normalizePromptKey(q.prompt);
    if (seenPrompts.has(promptKey)) {
      rejectedCount++;
      reasons.push('duplicate_prompt');
      continue;
    }

    const type: QuestionType = q.type;
    let normalizedAnswer: QuizQuestion['correctAnswer'] = q.correctAnswer;
    let options = q.options;
    let matchingPairs = q.matchingPairs?.map((p, idx) => ({
      id: p.id || `pair_${idx + 1}`,
      left: p.left.trim(),
      right: p.right.trim(),
    }));
    let orderingItems = q.orderingItems?.map((i) => i.trim());
    let blanksCount: number | undefined;

    if (type === 'multiple_choice') {
      const cleanOpts = (options || []).map((o) => String(o).trim()).filter(Boolean);
      const uniqueOpts = Array.from(new Set(cleanOpts));
      if (uniqueOpts.length < 2) {
        rejectedCount++;
        reasons.push('mcq_insufficient_options');
        continue;
      }
      options = uniqueOpts;
      const ansStr = String(q.correctAnswer ?? '').trim();
      const matchedOpt =
        uniqueOpts.find((o) => o === ansStr) ||
        uniqueOpts.find((o) => o.toLowerCase() === ansStr.toLowerCase());
      if (!matchedOpt) {
        rejectedCount++;
        reasons.push('mcq_invalid_answer');
        continue;
      }
      normalizedAnswer = matchedOpt;
    } else if (type === 'true_false') {
      if (typeof q.correctAnswer === 'boolean') {
        normalizedAnswer = q.correctAnswer;
      } else {
        const str = String(q.correctAnswer ?? '').toLowerCase().trim();
        if (['true', 't', 'yes', 'صحیح', 'درست'].includes(str)) {
          normalizedAnswer = true;
        } else if (['false', 'f', 'no', 'غلط', 'نادرست'].includes(str)) {
          normalizedAnswer = false;
        } else {
          rejectedCount++;
          reasons.push('tf_ambiguous');
          continue;
        }
      }
    } else if (type === 'numerical') {
      const numVal =
        typeof q.correctAnswer === 'number'
          ? q.correctAnswer
          : Number(String(q.correctAnswer ?? '').replace(/[^\d.-]/g, ''));
      if (!Number.isFinite(numVal)) {
        rejectedCount++;
        reasons.push('numerical_invalid');
        continue;
      }
      normalizedAnswer = numVal;
    } else if (type === 'fill_blank') {
      const arr = Array.isArray(q.correctAnswer)
        ? q.correctAnswer.map((x) => String(x).trim()).filter(Boolean)
        : typeof q.correctAnswer === 'string' && q.correctAnswer.trim()
          ? [q.correctAnswer.trim()]
          : [];
      if (arr.length === 0) {
        rejectedCount++;
        reasons.push('fill_blank_empty');
        continue;
      }
      normalizedAnswer = arr;
      blanksCount = arr.length;
    } else if (type === 'matching') {
      if (!matchingPairs || matchingPairs.length < 2) {
        rejectedCount++;
        reasons.push('matching_incomplete');
        continue;
      }
      const map: Record<string, string> = {};
      for (const pair of matchingPairs) {
        map[pair.left] = pair.right;
      }
      normalizedAnswer = map;
    } else if (type === 'ordering') {
      const arr = Array.isArray(q.correctAnswer)
        ? q.correctAnswer.map((x) => String(x).trim()).filter(Boolean)
        : orderingItems || [];
      if (arr.length < 2) {
        rejectedCount++;
        reasons.push('ordering_incomplete');
        continue;
      }
      orderingItems = [...arr];
      normalizedAnswer = [...arr];
    } else {
      // short_answer / essay
      const ans = String(q.correctAnswer ?? '').trim();
      if (!ans) {
        rejectedCount++;
        reasons.push('open_answer_missing');
        continue;
      }
      normalizedAnswer = ans;
    }

    // Ensure source pages stay strictly grounded inside selected document pages
    const cited = (q.sourcePages || []).filter((p) =>
      allowedSet.size === 0 ? p >= 1 : allowedSet.has(p)
    );
    const sourcePages =
      cited.length > 0
        ? Array.from(new Set(cited)).sort((a, b) => a - b)
        : context.allowedPages.length > 0
          ? [context.allowedPages[0]]
          : [];

    seenPrompts.add(promptKey);
    validQuestions.push({
      id: generateId('q'),
      quizId: context.quizId,
      documentId: context.documentId,
      type,
      prompt: q.prompt.trim(),
      options,
      correctAnswer: normalizedAnswer,
      explanation: q.explanation.trim(),
      difficulty: q.difficulty || context.fallbackDifficulty,
      cognitiveCategory: q.cognitiveCategory || context.fallbackCognitive,
      sourcePages,
      sourceExcerpt: q.sourceExcerpt?.trim(),
      topic: q.topic?.trim() || context.defaultTopic || 'General',
      rubric: q.rubric?.filter((r) => r.trim().length > 0),
      unit: q.unit?.trim(),
      tolerance: q.tolerance,
      blanksCount,
      matchingPairs,
      orderingItems,
    });
  }

  return { validQuestions, rejectedCount, reasons };
}
