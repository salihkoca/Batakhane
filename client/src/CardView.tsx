import * as deck from '@letele/playing-cards';
import type { ComponentType, CSSProperties, SVGProps } from 'react';
import type { Card, Suit } from '../../src/cards';
import { cardName } from '../../src/cards';

export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };

export function isRed(s: Suit) {
  return s === 'H' || s === 'D';
}

// Standart kart yüzleri: Adrian Kennard'ın klasik kart çizimleri (CC0, @letele/playing-cards).
// Köşelerde A, K, Q, J, 10 ... 2 yazar; papaz, kız ve vale resimlidir.
const FACE_KEY: Record<number, string> = { 14: 'a', 13: 'k', 12: 'q', 11: 'j' };
const SUIT_KEY: Record<Suit, string> = { S: 'S', H: 'H', D: 'D', C: 'C' };
const DECK = deck as unknown as Record<string, ComponentType<SVGProps<SVGSVGElement>>>;

export function CardView({
  card,
  onClick,
  disabled,
  selected,
  small,
  highlight,
  style,
}: {
  card: Card;
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  small?: boolean;
  highlight?: boolean;
  style?: CSSProperties;
}) {
  const Face = DECK[SUIT_KEY[card.suit] + (FACE_KEY[card.rank] ?? String(card.rank))];
  const cls = ['card', 'std', isRed(card.suit) ? 'red' : 'black'];
  if (disabled) cls.push('disabled');
  if (selected) cls.push('selected');
  if (onClick && !disabled) cls.push('clickable');
  if (small) cls.push('small');
  if (highlight) cls.push('fresh');

  return (
    <button
      className={cls.join(' ')}
      onClick={onClick}
      disabled={disabled || !onClick}
      type="button"
      style={style}
      aria-label={cardName(card)}
    >
      <Face className="card-svg" preserveAspectRatio="xMidYMid meet" aria-hidden="true" />
    </button>
  );
}

export function CardBackView({ small, style }: { small?: boolean; style?: CSSProperties }) {
  return (
    <div className={`card back${small ? ' small' : ''}`} style={style}>
      <span className="medallion">B</span>
    </div>
  );
}

/** Rakibin kapalı eli: küçük yelpaze ve kart sayısı. */
export function CardBack({ count }: { count: number }) {
  if (count === 0) return null;
  const shown = Math.min(count, 5);
  return (
    <div className="backs" title={`${count} kart`}>
      <div className="back-fan">
        {Array.from({ length: shown }, (_, i) => {
          const mid = (shown - 1) / 2;
          return (
            <CardBackView
              key={i}
              small
              style={{ transform: `translateX(${(i - mid) * 12}px) rotate(${(i - mid) * 7}deg)`, zIndex: i }}
            />
          );
        })}
      </div>
      <span className="count">{count}</span>
    </div>
  );
}
