import type { CardRecord } from './cardTypes';

export interface CatalogSearchEntry {
  card: CardRecord;
  searchText: string;
}

/** Builds the normalized search text once, rather than rebuilding it on every keystroke. */
export function buildCatalogSearchIndex(cards: readonly CardRecord[]): CatalogSearchEntry[] {
  return cards.map(card => ({
    card,
    searchText: `${card.nameRu} ${card.expansion} ${card.aliasesRu.join(' ')}`.toLocaleLowerCase('ru')
  }));
}

export function filterCatalogIndex(
  index: readonly CatalogSearchEntry[],
  classFilter: string,
  query: string
): CardRecord[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('ru');
  return index
    .filter(({ card, searchText }) =>
      (classFilter === 'Все классы' || card.cardClass === classFilter) &&
      (!normalizedQuery || searchText.includes(normalizedQuery))
    )
    .map(({ card }) => card);
}

export function paginateCatalog<T>(items: readonly T[], page: number, pageSize: number): T[] {
  if (!Number.isInteger(page) || page < 0) throw new RangeError('Номер страницы должен быть неотрицательным целым числом.');
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new RangeError('Размер страницы должен быть положительным целым числом.');
  return items.slice(page * pageSize, (page + 1) * pageSize);
}
