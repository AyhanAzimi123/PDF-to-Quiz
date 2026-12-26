import type { QuizQuestion, UserAnswerValue } from '../../types';
import { toEnglishDigits } from '../../utils/numerals';

export interface DeterministicGradeResult {
  graded: boolean;
  isCorrect: boolean;
  score: number; // 0..1
  gradingSource: 'deterministic' | 'pending';
}

function normalizeText(value: string): string {
  return toEnglishDigits(value)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Strip Persian/Arabic diacritics
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[.,;:!?،؛؟"'()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeUnit(unit?: string): string {
  if (!unit) return '';
  return toEnglishDigits(unit).toLowerCase().replace(/\s+/g, '').trim();
}

export function gradeAnswerDeterministically(
  question: QuizQuestion,
  userValue: UserAnswerValue,
  unitInput?: string
): DeterministicGradeResult {
  if (userValue === null || userValue === undefined) {
    return { graded: true, isCorrect: false, score: 0, gradingSource: 'deterministic' };
  }

  switch (question.type) {
    case 'multiple_choice': {
      const correct = normalizeText(String(question.correctAnswer));
      const given = normalizeText(String(userValue));
      const ok = correct.length > 0 && correct === given;
      return { graded: true, isCorrect: ok, score: ok ? 1 : 0, gradingSource: 'deterministic' };
    }

    case 'true_false': {
      const expected = Boolean(question.correctAnswer);
      const given =
        typeof userValue === 'boolean'
          ? userValue
          : String(userValue).toLowerCase() === 'true';
      const ok = expected === given;
      return { graded: true, isCorrect: ok, score: ok ? 1 : 0, gradingSource: 'deterministic' };
    }

    case 'numerical': {
      const expected = Number(question.correctAnswer);
      const rawStr = toEnglishDigits(String(userValue)).replace(/,/g, '').trim();
      const given = Number(rawStr);
      if (!Number.isFinite(expected) || !Number.isFinite(given) || rawStr === '') {
        return { graded: true, isCorrect: false, score: 0, gradingSource: 'deterministic' };
      }
      const absDiff = Math.abs(given - expected);
      const tolerance =
        typeof question.tolerance === 'number' && question.tolerance > 0
          ? question.tolerance
          : Math.max(Math.abs(expected) * 0.02, 0.01);
      const withinTolerance = absDiff <= tolerance;

      // Unit-aware check: if expected unit is defined and user typed a conflicting unit, give partial credit
      const expectedUnit = normalizeUnit(question.unit);
      const providedUnit = normalizeUnit(unitInput);
      if (withinTolerance && expectedUnit && providedUnit && expectedUnit !== providedUnit) {
        return { graded: true, isCorrect: false, score: 0.75, gradingSource: 'deterministic' };
      }

      return {
        graded: true,
        isCorrect: withinTolerance,
        score: withinTolerance ? 1 : 0,
        gradingSource: 'deterministic',
      };
    }

    case 'fill_blank': {
      const expectedList = Array.isArray(question.correctAnswer)
        ? question.correctAnswer.map((v) => String(v))
        : [String(question.correctAnswer)];
      const givenList = Array.isArray(userValue)
        ? userValue.map((v) => String(v))
        : [String(userValue)];

      if (expectedList.length === 0) {
        return { graded: true, isCorrect: false, score: 0, gradingSource: 'deterministic' };
      }

      let matched = 0;
      for (let i = 0; i < expectedList.length; i++) {
        if (normalizeText(expectedList[i]) === normalizeText(givenList[i] || '')) {
          matched++;
        }
      }
      const score = matched / expectedList.length;
      return {
        graded: true,
        isCorrect: score === 1,
        score,
        gradingSource: 'deterministic',
      };
    }

    case 'matching': {
      const expectedMap =
        question.correctAnswer && typeof question.correctAnswer === 'object' && !Array.isArray(question.correctAnswer)
          ? (question.correctAnswer as Record<string, string>)
          : {};
      const givenMap =
        userValue && typeof userValue === 'object' && !Array.isArray(userValue)
          ? (userValue as Record<string, string>)
          : {};

      const keys = Object.keys(expectedMap);
      if (keys.length === 0) {
        return { graded: true, isCorrect: false, score: 0, gradingSource: 'deterministic' };
      }

      let matched = 0;
      for (const k of keys) {
        if (normalizeText(expectedMap[k] || '') === normalizeText(givenMap[k] || '')) {
          matched++;
        }
      }
      const score = matched / keys.length;
      return {
        graded: true,
        isCorrect: score === 1,
        score,
        gradingSource: 'deterministic',
      };
    }

    case 'ordering': {
      const expectedArr = Array.isArray(question.correctAnswer)
        ? question.correctAnswer.map((v) => normalizeText(String(v)))
        : [];
      const givenArr = Array.isArray(userValue)
        ? userValue.map((v) => normalizeText(String(v)))
        : [];

      if (expectedArr.length === 0) {
        return { graded: true, isCorrect: false, score: 0, gradingSource: 'deterministic' };
      }

      let exactPositions = 0;
      for (let i = 0; i < expectedArr.length; i++) {
        if (expectedArr[i] === givenArr[i]) exactPositions++;
      }
      const score = exactPositions / expectedArr.length;
      return {
        graded: true,
        isCorrect: score === 1,
        score,
        gradingSource: 'deterministic',
      };
    }

    case 'short_answer':
    case 'essay': {
      // Short answer / essay require AI-assisted or manual rubric evaluation
      return {
        graded: false,
        isCorrect: false,
        score: 0,
        gradingSource: 'pending',
      };
    }
  }
}

export function deterministicShuffle<T>(items: T[], seed: string): T[] {
  const arr = [...items];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let i = arr.length - 1; i > 0; i--) {
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
    const j = Math.abs(hash) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
