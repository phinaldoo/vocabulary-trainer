import type { Deck } from '../types';

export function isSpecialVerbDeck(deck: Deck): boolean {
  return deck.front_matcher === 'latin-principal-parts-v1';
}

export function learnPath(specialVerbs: boolean): string {
  return specialVerbs ? '/verben/lernen' : '/lernen';
}

export function decksPath(specialVerbs: boolean): string {
  return specialVerbs ? '/decks?kind=special_verbs' : '/decks';
}

export function resolveDeck(decks: Deck[], requested: string | null, remembered?: string | null) {
  return decks.find(deck => deck.id === requested)
    ?? decks.find(deck => deck.id === remembered)
    ?? decks[0];
}

const cardCounts = [5, 10, 12, 20, 30, 50, 100, 150, 200, 250, 500];

export function cardCountOptions(current: number) {
  return cardCounts.includes(current) ? cardCounts : [...cardCounts, current].sort((a, b) => a - b);
}
