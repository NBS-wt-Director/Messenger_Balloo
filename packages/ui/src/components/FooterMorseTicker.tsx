// FooterMorseTicker — морзе-тикер подвала (тикет 1795677854).
//
// Требование владельца (26.11.2026): точки в подвале бежат ОТ КРАЁВ К ЦЕНТРУ
// и кодируют азбукой Морзе текст: точка = короткий импульс, тире = длинный,
// пауза между буквами, большая пауза между словами.
//
// Направление: `ltr` — левый тикер (движение вправо, к центру),
// `rtl` — правый тикер (движение влево, к центру).
// `prefers-reduced-motion` — статичный паттерн без анимации (CSS).

import React, { useEffect, useMemo, useState } from 'react';
import { toMorse } from '../lib/morse';

export interface FooterMorseTickerProps {
  /** Текст, который проигрывается морзе-паттерном */
  text: string;
  /** 'ltr' — от левого края к центру; 'rtl' — от правого края к центру */
  direction: 'ltr' | 'rtl';
  /** 'emergency' — красный (ЧС, MVP2) */
  variant?: 'default' | 'emergency';
  /**
   * 'letters' — показывать текст БУКВАМИ, а не азбукой Морзе (тикет
   * 1796646000 S15: «приходящее уведомление показывать буквами 15 секунд,
   * затем возврат к стандартному состоянию»). Морзе — это узор, который
   * нельзя прочесть с ходу; уведомление должно читаться сразу.
   */
  mode?: 'morse' | 'letters';
}

type Cell = 'dot' | 'dash' | 'gap' | 'wordgap';

/** Морзе-строка → последовательность ячеек для рендера. */
function buildCells(morse: string): Cell[] {
  const cells: Cell[] = [];
  for (const char of morse) {
    if (char === '.') cells.push('dot');
    else if (char === '-') cells.push('dash');
    else if (char === '/') cells.push('wordgap');
    else if (char === ' ') cells.push('gap');
  }
  return cells;
}

/** Секунды на один прогон паттерна: масштабируется от длины. */
function durationFor(cells: Cell[]): number {
  const units = cells.reduce(
    (acc, c) => acc + (c === 'dot' ? 1 : c === 'dash' ? 3 : c === 'gap' ? 1 : 4),
    0
  );
  // ~0.09 с на «тик» — читаемый темп без слишком длинного цикла
  return Math.min(24, Math.max(6, units * 0.09));
}

/**
 * Длительность одного прогона для текста (секунды). Экспортировано для
 * FooterMorseSequence (тик. 1796322339), который должен переключить
 * направление ровно тогда, когда текущий паттерн прогнан целиком.
 */
export function morseRunDuration(text: string): number {
  return durationFor(buildCells(toMorse(text)));
}

/**
 * Длительность одного прогона текста буквами.
 * Экспортировано для тестов; внутренняя логика — 0,18 с на символ,
 * в диапазоне [6; 24] секунд.
 */
export function lettersDuration(text: string): number {
  const chars = Array.from(text).length;
  return Math.min(24, Math.max(6, chars * 0.18));
}

export function FooterMorseTicker({
  text,
  direction,
  variant = 'default',
  mode = 'morse',
}: FooterMorseTickerProps) {
  // Хуки — до любого early return (правило hooks): пустой текст тоже их зовёт.
  const cells = useMemo(() => buildCells(toMorse(text)), [text]);
  const duration = useMemo(() => durationFor(cells), [cells]);

  if (text.length === 0) return null;

  const className = [
    'balloo-footer__ticker',
    `balloo-footer__ticker--${direction}`,
    mode === 'letters' ? 'balloo-footer__ticker--letters' : '',
    variant === 'emergency' ? 'balloo-footer__ticker--emergency' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (mode === 'letters') {
    return (
      <span className="balloo-footer__ticker-wrap">
        <span className={className} aria-hidden="true" title={text}>
          <span
            className="balloo-footer__ticker-track"
            style={{ animationDuration: `${lettersDuration(text).toFixed(2)}s` }}
          >
            {[0, 1].map((copy) => (
              <span className="balloo-footer__ticker-run" key={copy}>
                {Array.from(text).map((ch, i) => (
                  <span
                    key={i}
                    className={`balloo-footer__letter${ch === ' ' ? ' balloo-footer__letter--space' : ''}`}
                  >
                    {ch}
                  </span>
                ))}
              </span>
            ))}
          </span>
        </span>
        <span className="balloo-footer__morse-tip" role="tooltip">
          {text}
        </span>
      </span>
    );
  }

  if (cells.length === 0) return null;

  return (
    // Обёртка держит подсказку расшифровки (тик. 1795721513): сам тикер имеет
    // overflow: hidden, поэтому тултип живёт рядом с ним, а не внутри.
    <span className="balloo-footer__ticker-wrap">
      <span className={className} aria-hidden="true" title={text}>
        {/* Два одинаковых прогона — бесшовная петля (translateX на 50%) */}
        <span
          className="balloo-footer__ticker-track"
          style={{ animationDuration: `${duration.toFixed(2)}s` }}
        >
          {[0, 1].map((copy) => (
            <span className="balloo-footer__ticker-run" key={copy}>
              {cells.map((cell, i) => (
                <i key={i} className={`balloo-footer__morse balloo-footer__morse--${cell}`} />
              ))}
            </span>
          ))}
        </span>
      </span>
      <span className="balloo-footer__morse-tip" role="tooltip">
        {text}
      </span>
    </span>
  );
}

export interface FooterMorseSequenceProps {
  /** Текст, прогоняемый первым (слева направо) */
  leftText: string;
  /** Текст, прогоняемый вторым (справа налево) */
  rightText: string;
  /** 'emergency' — красный (ЧС, MVP2) */
  variant?: 'default' | 'emergency';
  /** 'letters' — буквы вместо морзе (тикет 1796646000 S15). */
  mode?: 'morse' | 'letters';
}

/**
 * FooterMorseSequence — ОДИН тикер на оба текста (тик. 1796322339, требование
 * владельца 03.12.2026: «морзе тикер в мобильном подвале — один, сначала
 * прогоняем тот, что слева направо, затем, когда его прогнали, тот что справа
 * налево — на том же месте»).
 *
 * Фаза меняется ровно через один прогон текущего паттерна (morseRunDuration),
 * поэтому зритель видит досрочный конец цикла, а не обрыв на середине.
 * `key={phase}` перемонтирует трек — анимация каждого прогона стартует с нуля.
 * На десктопе не используется: там два тикера по краям (тик. 1795677854).
 */
export function FooterMorseSequence({
  leftText,
  rightText,
  variant = 'default',
  mode = 'morse',
}: FooterMorseSequenceProps) {
  const [phase, setPhase] = useState<0 | 1>(0);
  const text = phase === 0 ? leftText : rightText;
  const direction = phase === 0 ? 'ltr' : 'rtl';

  useEffect(() => {
    // Пустой текст этого направления показывать нечего — сразу следующее.
    // Если пусты оба — не переключаемся вовсе (иначе бесконечный цикл setState).
    const current = phase === 0 ? leftText : rightText;
    const other = phase === 0 ? rightText : leftText;
    if (!current) {
      if (other) setPhase((p) => (p === 0 ? 1 : 0));
      return;
    }
    const ms =
      (mode === 'letters' ? lettersDuration(current) : morseRunDuration(current)) * 1000;
    const id = setTimeout(() => setPhase((p) => (p === 0 ? 1 : 0)), ms);
    return () => clearTimeout(id);
  }, [phase, leftText, rightText, mode]);

  return (
    <FooterMorseTicker
      key={phase}
      text={text}
      direction={direction}
      variant={variant}
      mode={mode}
    />
  );
}
