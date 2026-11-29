import type { CSSProperties } from 'react';
import type { Card, Suit } from '../../src/cards';

export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RANK_LABEL: Record<number, string> = { 11: 'V', 12: 'K', 13: 'P', 14: 'A' };
const FACE_GLYPH: Record<number, string> = { 11: '⚜', 12: '♛', 13: '♚' };

export function isRed(s: Suit) {
  return s === 'H' || s === 'D';
}

export function CardView({
  card,
  onClick,
  disabled,
  selected,
  small,
  style,
}: {
  card: Card;
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  small?: boolean;
  style?: CSSProperties;
}) {
  const label = RANK_LABEL[card.rank] ?? String(card.rank);
  const suit = SUIT_SYMBOL[card.suit];
  const face = card.rank >= 11 && card.rank <= 13;
  const ace = card.rank === 14;
  const cls = ['card', isRed(card.suit) ? 'red' : 'black'];
  if (face) cls.push('face');
  if (ace) cls.push('ace');
  if (disabled) cls.push('disabled');
  if (selected) cls.push('selected');
  if (onClick && !disabled) cls.push('clickable');
  if (small) cls.push('small');

  const corner = (pos: string) => (
    <span className={`corner ${pos}`}>
      <span className="c-rank">{label}</span>
      <span className="c-suit">{suit}</span>
    </span>
  );

  return (
    <button className={cls.join(' ')} onClick={onClick} disabled={disabled || !onClick} type="button" style={style}>
      {corner('tl')}
      <span className="card-center">
        {face ? (
          <span className="face-art">
            <span className="glyph">{FACE_GLYPH[card.rank]}</span>
            <span className="letter">{label}</span>
            <span className="mini">{suit}</span>
          </span>
        ) : ace ? (
          <span className="ace-pip">{suit}</span>
        ) : (
          <span className="pip">{suit}</span>
        )}
      </span>
      {corner('br')}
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
