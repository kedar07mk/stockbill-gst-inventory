import { listQuerySchema, type ListQuery } from 'stockbill-shared';

export function parseListQuery(raw: unknown): ListQuery {
  return listQuerySchema.parse(raw ?? {});
}

export function buildOrderBy(
  sort: string | undefined,
  allowedColumns: Record<string, string>,
  defaultOrder: string
): string {
  if (!sort) return defaultOrder;

  let col = sort.trim();
  let dir: 'ASC' | 'DESC' = 'ASC';

  if (col.startsWith('-')) {
    dir = 'DESC';
    col = col.slice(1);
  } else if (col.includes(':')) {
    const [name, d] = col.split(':');
    col = name;
    dir = d?.toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  }

  const sqlCol = allowedColumns[col];
  if (!sqlCol) return defaultOrder;

  return `${sqlCol} ${dir}`;
}

export function getPagination(page: number, pageSize: number): { limit: number; offset: number } {
  return {
    limit: pageSize,
    offset: (page - 1) * pageSize,
  };
}
