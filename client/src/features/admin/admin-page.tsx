import { ChevronLeft } from 'lucide-react';
import { type JSX, type ReactNode } from 'react';
import { Link } from 'react-router';

interface AdminPageProps {
  title: string;
  /** A link back to the page this one belongs to, such as the product list. */
  back?: { to: string; label: string };
  /** Page-level actions shown beside the title, such as "Add product". */
  actions?: ReactNode;
  children?: ReactNode;
}

/**
 * The frame every admin page uses: the page container, an optional back link,
 * the page title and its actions. Admin pages are tools, so the title is a
 * Section title (`text-4xl`) rather than the storefront's Display size.
 */
export function AdminPage({ title, back, actions, children }: AdminPageProps): JSX.Element {
  return (
    <section className="mx-auto flex max-w-7xl flex-col gap-8 px-5 py-10 md:px-8 lg:py-12">
      <div className="flex flex-col gap-4">
        {back ? (
          <Link
            to={back.to}
            className="inline-flex w-fit items-center gap-1 rounded text-base font-medium text-ink underline underline-offset-4 focus-ring hover:no-underline"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            {back.label}
          </Link>
        ) : null}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-4xl leading-none text-ink">{title}</h1>
          {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
        </div>
      </div>
      {children}
    </section>
  );
}
