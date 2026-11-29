import type { Card, Suit } from '../../src/cards';

export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RANK_LABEL: Record<number, string> = { 11: 'V', 12: 'K', 13: 'P', 14: 'A' };

export function isRed(s: Suit) {
  return s === 'H' || s === 'D';
}

export function CardView({
  card,
  onClick,
  disabled,
  selected,
  small,
}: {
  card: Card;
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  small?: boolean;
}) {
  const cls = ['card', isRed(card.suit) ? 'red' : 'black'];
  if (disabled) cls.push('disabled');
  if (selected) cls.push('selected');
  if (onClick && !disabled) cls.push('clickable');
  if (small) cls.push('small');
  return (
    <button className={cls.join(' ')} onClick={onClick} disabled={disabled || !onClick} type="button">
      <span className="rank">{RANK_LABEL[card.rank] ?? card.rank}</span>
      <span className="suit">{SUIT_SYMBOL[card.suit]}</span>
    </button>
  );
}

export function CardBack({ count }: { count: number }) {
  return (
    <div className="backs" title={`${count} kart`}>
      <div className="card back small" />
      <span className="count">{count}</span>
    </div>
  );
}
