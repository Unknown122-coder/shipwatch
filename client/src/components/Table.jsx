import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Field.jsx';

/**
 * Table shell.
 *
 * The horizontal scroll container is deliberate: these tables have more
 * columns than fit on a narrow screen, and scrolling the table is better than
 * either hiding columns or making the whole page scroll sideways.
 */
export function Table({ headers, children, caption }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[40rem] border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-line bg-raised/60">
            {headers.map((header) => (
              <th
                key={header.key ?? header.label}
                scope="col"
                className={`px-4 py-2.5 text-left text-xs font-semibold tracking-wide text-muted uppercase ${
                  header.align === 'right' ? 'text-right' : ''
                }`}
              >
                {header.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/70">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, align = 'left', className = '' }) {
  return (
    <td className={`px-4 py-3 align-middle ${align === 'right' ? 'text-right' : ''} ${className}`}>
      {children}
    </td>
  );
}

/**
 * Page controls for a list endpoint.
 *
 * @param {{ meta?: { page: number, pages: number, total: number }, onPageChange: (page: number) => void }} props
 */
export function Pagination({ meta, onPageChange }) {
  if (!meta || meta.pages <= 1) return null;

  return (
    <div className="mt-3 flex items-center justify-between gap-4 text-sm text-ink-2">
      <p className="tabular">
        Page {meta.page} of {meta.pages} · {meta.total} total
      </p>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          onClick={() => onPageChange(meta.page - 1)}
          disabled={meta.page <= 1}
        >
          <ChevronLeft className="size-4" aria-hidden />
          Previous
        </Button>
        <Button
          variant="secondary"
          onClick={() => onPageChange(meta.page + 1)}
          disabled={meta.page >= meta.pages}
        >
          Next
          <ChevronRight className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
