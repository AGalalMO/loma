import type { ListQuery, Paginated } from '@hrms/shared';

export const offsetOf = ({ page, pageSize }: Pick<ListQuery, 'page' | 'pageSize'>) => (page - 1) * pageSize;

export const paginated = <T>(items: T[], total: number, { page, pageSize }: ListQuery): Paginated<T> => ({
  items,
  total,
  page,
  pageSize,
});

/** Dates go out as ISO strings, as the shared DTOs declare them. */
export const iso = (date: Date | null | undefined) => (date ? date.toISOString() : null);
