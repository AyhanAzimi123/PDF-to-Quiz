import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import type { QuizQuestion, UserAnswerValue } from '../../types';
import { useI18n } from '../../i18n';
import { deterministicShuffle } from '../../services/quiz/grader';
import { cn } from '../../utils/cn';
import { BidiText, Input, Select, Textarea } from '../ui/Primitives';

interface QuestionRendererProps {
  question: QuizQuestion;
  value: UserAnswerValue;
  unitInput?: string;
  disabled?: boolean;
  onChange: (value: UserAnswerValue, unitInput?: string) => void;
}

export const QuestionRenderer: React.FC<QuestionRendererProps> = ({
  question,
  value,
  unitInput,
  disabled = false,
  onChange,
}) => {
  const { t, fmtNum } = useI18n();
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Shuffled options for matching & ordering so answers are never leaked by order
  const rightOptions = useMemo(() => {
    if (question.type !== 'matching' || !question.matchingPairs) return [];
    return deterministicShuffle(
      question.matchingPairs.map((p) => p.right),
      question.id + '_match'
    );
  }, [question.id, question.type, question.matchingPairs]);

  const initialOrder = useMemo(() => {
    if (question.type !== 'ordering' || !question.orderingItems) return [];
    return deterministicShuffle(question.orderingItems, question.id + '_order');
  }, [question.id, question.type, question.orderingItems]);

  switch (question.type) {
    case 'multiple_choice': {
      const selected = typeof value === 'string' ? value : '';
      return (
        <div className="space-y-2.5" role="radiogroup" aria-label={question.prompt}>
          {(question.options || []).map((opt, idx) => {
            const isSelected = selected === opt;
            const shortcut = String(idx + 1);
            return (
              <button
                key={`${question.id}-opt-${idx}`}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={disabled}
                onClick={() => onChange(opt)}
                className={cn(
                  'flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-start text-sm transition-colors cursor-pointer disabled:cursor-not-allowed',
                  isSelected
                    ? 'border-[#1D4ED8] bg-[#EBF1FE]/60 text-[#0F172A] dark:border-[#3B82F6] dark:bg-[#1D4ED8]/15 dark:text-[#F1F5F9]'
                    : 'border-[#E3E7EE] bg-white text-[#334155] hover:bg-[#F8FAFC] dark:border-[#232836] dark:bg-[#0F1218] dark:text-[#CBD5E1] dark:hover:bg-[#1A1E28]'
                )}
              >
                <span
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-semibold tabular-nums',
                    isSelected
                      ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white dark:border-[#3B82F6] dark:bg-[#3B82F6] dark:text-[#0B0D12]'
                      : 'border-[#CBD5E1] text-[#64748B] dark:border-[#334155] dark:text-[#94A3B8]'
                  )}
                >
                  {fmtNum(Number(shortcut))}
                </span>
                <span className="pt-0.5 leading-relaxed">
                  <BidiText text={opt} />
                </span>
              </button>
            );
          })}
        </div>
      );
    }

    case 'true_false': {
      return (
        <div className="grid grid-cols-2 gap-3 max-w-md" role="radiogroup" aria-label={question.prompt}>
          {[
            { val: true, label: t.quiz.trueLabel },
            { val: false, label: t.quiz.falseLabel },
          ].map((item) => {
            const isSelected = value === item.val;
            return (
              <button
                key={String(item.val)}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={disabled}
                onClick={() => onChange(item.val)}
                className={cn(
                  'rounded-xl border px-4 py-4 text-sm font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed',
                  isSelected
                    ? 'border-[#1D4ED8] bg-[#EBF1FE]/60 text-[#1D4ED8] dark:border-[#3B82F6] dark:bg-[#1D4ED8]/15 dark:text-[#60A5FA]'
                    : 'border-[#E3E7EE] bg-white text-[#334155] hover:bg-[#F8FAFC] dark:border-[#232836] dark:bg-[#0F1218] dark:text-[#CBD5E1]'
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      );
    }

    case 'short_answer': {
      return (
        <Input
          dir="auto"
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t.quiz.shortAnswerPlaceholder}
          aria-label={t.quiz.shortAnswerPlaceholder}
        />
      );
    }

    case 'fill_blank': {
      const count =
        question.blanksCount ||
        (Array.isArray(question.correctAnswer) ? question.correctAnswer.length : 1);
      const current = Array.isArray(value) ? [...value] : Array(count).fill('');
      return (
        <div className="space-y-3 max-w-lg">
          {Array.from({ length: count }).map((_, idx) => (
            <label key={idx} className="block">
              <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                {t.quiz.blankLabel} {fmtNum(idx + 1)}
              </span>
              <Input
                dir="auto"
                className="mt-1"
                disabled={disabled}
                value={current[idx] || ''}
                onChange={(e) => {
                  const next = [...current];
                  next[idx] = e.target.value;
                  onChange(next);
                }}
              />
            </label>
          ))}
        </div>
      );
    }

    case 'numerical': {
      return (
        <div className="space-y-2 max-w-md">
          <div className="flex gap-2.5">
            <Input
              type="text"
              inputMode="decimal"
              dir="ltr"
              disabled={disabled}
              className="flex-1 font-mono-tabular"
              value={value === null || value === undefined ? '' : String(value)}
              onChange={(e) => onChange(e.target.value, unitInput)}
              placeholder={t.quiz.numberPlaceholder}
              aria-label={t.quiz.numberPlaceholder}
            />
            <Input
              type="text"
              dir="ltr"
              disabled={disabled}
              className="w-32"
              value={unitInput || ''}
              onChange={(e) => onChange(value, e.target.value)}
              placeholder={t.quiz.unitPlaceholder}
              aria-label={t.quiz.unitPlaceholder}
            />
          </div>
          {question.unit && (
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              {t.quiz.expectedUnitHint} <bdi dir="ltr" className="font-mono-tabular">{question.unit}</bdi>
            </p>
          )}
        </div>
      );
    }

    case 'essay': {
      return (
        <Textarea
          dir="auto"
          rows={6}
          disabled={disabled}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t.quiz.essayPlaceholder}
          aria-label={t.quiz.essayPlaceholder}
        />
      );
    }

    case 'matching': {
      const pairs = question.matchingPairs || [];
      const currentMap =
        value && typeof value === 'object' && !Array.isArray(value)
          ? (value as Record<string, string>)
          : {};
      return (
        <div className="space-y-3">
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.quiz.matchingHint}</p>
          <div className="space-y-2.5">
            {pairs.map((pair) => (
              <div
                key={pair.id}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center rounded-xl border border-[#E3E7EE] dark:border-[#232836] bg-[#F8FAFC] dark:bg-[#0F1218] p-3"
              >
                <div className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  <BidiText text={pair.left} />
                </div>
                <Select
                  disabled={disabled}
                  value={currentMap[pair.left] || ''}
                  aria-label={pair.left}
                  onChange={(e) => {
                    onChange({
                      ...currentMap,
                      [pair.left]: e.target.value,
                    });
                  }}
                >
                  <option value="">{t.quiz.selectMatch}</option>
                  {rightOptions.map((opt, idx) => (
                    <option key={idx} value={opt}>
                      {opt}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'ordering': {
      const items = Array.isArray(value) && value.length > 0 ? value : initialOrder;

      const moveItem = (fromIdx: number, toIdx: number) => {
        if (disabled || toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return;
        const next = [...items];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        onChange(next);
      };

      return (
        <div className="space-y-3">
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.quiz.orderingHint}</p>
          <ol className="space-y-2">
            {items.map((item, idx) => (
              <li
                key={`${item}-${idx}`}
                draggable={!disabled}
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null) {
                    moveItem(dragIndex, idx);
                    setDragIndex(null);
                  }
                }}
                className="flex items-center gap-3 rounded-xl border border-[#E3E7EE] dark:border-[#232836] bg-white dark:bg-[#0F1218] px-3.5 py-2.5"
              >
                <GripVertical className="h-4 w-4 text-[#94A3B8] shrink-0 cursor-grab" aria-hidden="true" />
                <span className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] tabular-nums w-5">
                  {fmtNum(idx + 1)}.
                </span>
                <span className="flex-1 text-sm text-[#0F172A] dark:text-[#F1F5F9]">
                  <BidiText text={item} />
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={disabled || idx === 0}
                    aria-label={t.quiz.moveUp}
                    onClick={() => moveItem(idx, idx - 1)}
                    className="rounded p-1.5 text-[#64748B] hover:bg-[#F1F3F6] disabled:opacity-30 dark:hover:bg-[#1A1E28] cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || idx === items.length - 1}
                    aria-label={t.quiz.moveDown}
                    onClick={() => moveItem(idx, idx + 1)}
                    className="rounded p-1.5 text-[#64748B] hover:bg-[#F1F3F6] disabled:opacity-30 dark:hover:bg-[#1A1E28] cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </div>
      );
    }
  }
};
