// Course categories: one section per main category (Government Exam Preparation, Skill Development) with a
// compact grid of its sub-categories that have courses, course counts and a search across both levels.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  EmptyState, ErrorState, Icon, PageHeader, Reveal, Skeleton, useApi, categoryPath, useRouteSeo,
} from '../js/components.jsx';

const courses = (n) => `${n} ${n === 1 ? 'course' : 'courses'}`;
const DEFAULT_COLOR = '#0B63F6';
const has = (term, ...texts) => texts.some((t) => String(t || '').toLowerCase().includes(term));

export default function Categories() {
  useRouteSeo();
  const { data, loading, error, reload } = useApi('courses.php', { action: 'categories' });
  const [q, setQ] = useState('');

  // Flat, tree-ordered list (main, then its subs). Every main is kept (a main without courses shows "Coming soon");
  // only sub-categories with published courses are listed, like the menus.
  const mains = useMemo(() => {
    const all = Array.isArray(data) ? data : [];
    return all.filter((c) => c.parent_id == null).map((m) => ({
      ...m,
      count: Number(m.course_count || 0),
      children: all.filter((s) => s.parent_id === m.id && Number(s.course_count) > 0),
    }));
  }, [data]);

  // Search: a matching main keeps all its subs; otherwise only its matching subs are shown.
  const term = q.trim().toLowerCase();
  const shown = term
    ? mains.map((m) => (has(term, m.name, m.short_name, m.description)
      ? m
      : { ...m, children: m.children.filter((s) => has(term, s.name, s.short_name, s.description)) }))
      .filter((m) => has(term, m.name, m.short_name, m.description) || m.children.length)
    : mains;
  const total = mains.reduce((n, m) => n + m.count, 0);
  const subCount = mains.reduce((n, m) => n + m.children.length, 0);

  return (
    <>
      <PageHeader eyebrow={<><Icon name="layers" className="size-3.5" />Categories</>} title="Course" highlight="categories"
        subtitle="Two tracks: Government Exam Preparation and Skill Development. Pick a category to see its courses."
        crumbs={[{ to: '/', label: 'Home' }, { label: 'Categories' }]}>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full max-w-md min-w-0">
            <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
            <label htmlFor="cat-filter" className="sr-only">Filter course categories</label>
            <input id="cat-filter" type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} autoComplete="off"
              placeholder="Filter, e.g. SSC, Banking, English…" className="input h-12 pl-11 shadow-card" />
          </div>
          {!loading && !error && mains.length > 0 && (
            <p className="text-sm font-medium text-muted">{subCount} {subCount === 1 ? 'category' : 'categories'} · {courses(total)}</p>
          )}
        </div>
      </PageHeader>

      <section className="container-x space-y-6 py-10 sm:space-y-8 sm:py-14">
        {error ? <ErrorState error={error} onRetry={reload} /> : loading ? (
          Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="card p-4 sm:p-5" aria-hidden="true">
              <div className="flex items-center gap-3"><Skeleton className="size-12" rounded="rounded-xl" /><div className="flex-1 space-y-2"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-3 w-2/3" /></div></div>
              <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {Array.from({ length: 4 }, (_, j) => <Skeleton key={j} className="h-[62px]" rounded="rounded-xl" />)}
              </div>
            </div>
          ))
        ) : !shown.length ? (
          <EmptyState icon="search" title={term ? `No category matches “${q.trim()}”` : 'No course categories yet'}
            text={term ? 'Try a shorter word or browse all courses.' : 'Categories appear here as soon as courses are published.'}
            action={term ? <button type="button" onClick={() => setQ('')} className="btn-light">Clear filter</button> : <Link to="/courses" className="btn-primary">Browse courses</Link>} />
        ) : (
          shown.map((m, i) => <MainSection key={m.slug} main={m} delay={i * 70} />)
        )}
      </section>
    </>
  );
}

/** One main category: header (icon tile, name, description, course count, "View all") and its sub-categories. */
function MainSection({ main, delay }) {
  const color = main.color || DEFAULT_COLOR;
  const id = `main-${main.slug}`;
  return (
    <Reveal as="section" delay={delay} aria-labelledby={id} className="card overflow-hidden p-0">
      <header className="relative flex flex-wrap items-center gap-3 border-b border-line p-4 sm:gap-4 sm:p-5">
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${color}, color-mix(in srgb, ${color} 40%, #6D4AFF))` }} />
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-xl text-white shadow-md"
          style={{ background: `linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 55%, #08264D))` }}>
          <Icon name={main.icon} className="size-6" />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 id={id} className="font-display text-lg font-extrabold text-navy sm:text-xl">{main.name}</h2>
            <span className={'inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ' + (main.count ? '' : 'bg-surface text-muted')}
              style={main.count ? { backgroundColor: color + '1A', color } : undefined}>
              {main.count ? courses(main.count) : 'Coming soon'}
            </span>
          </div>
          {main.description && <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">{main.description}</p>}
        </div>
        {main.count > 0 && (
          <Link to={categoryPath(main.slug)} className="btn-light w-full shrink-0 sm:w-auto" aria-label={`View all ${main.name} courses`}>
            View all<Icon name="arrowRight" className="size-4" />
          </Link>
        )}
      </header>

      {main.children.length > 0 ? (
        <ul className="grid gap-2.5 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3 xl:grid-cols-4" aria-label={`${main.name} categories`}>
          {main.children.map((s) => <SubCard key={s.slug} s={s} />)}
        </ul>
      ) : main.count === 0 ? (
        <div className="flex flex-col gap-3 p-4 text-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <p className="flex items-center gap-2.5 text-muted">
            <Icon name="sparkles" className="size-5 shrink-0" style={{ color }} />
            New {main.name} courses are coming soon. Ask us about the next batch.
          </p>
          <Link to="/contact" className="inline-flex shrink-0 items-center gap-1.5 font-bold text-primary hover:underline">
            Send an enquiry<Icon name="arrowRight" className="size-4" />
          </Link>
        </div>
      ) : null}
    </Reveal>
  );
}

/** Compact icon-left sub-category row: icon tile, name, course count. */
function SubCard({ s }) {
  const color = s.color || DEFAULT_COLOR;
  const n = Number(s.course_count || 0);
  return (
    <li className="min-w-0">
      <Link to={categoryPath(s.slug)}
        className="group flex h-full items-center gap-3 rounded-xl border border-line bg-white p-3 transition-all hover:border-primary/40 hover:shadow-card">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg transition-transform group-hover:scale-105"
          style={{ backgroundColor: color + '1A', color }}>
          <Icon name={s.icon} className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-navy transition-colors group-hover:text-primary">{s.name}</span>
          <span className="mt-0.5 block text-xs text-muted">{courses(n)}</span>
        </span>
        <Icon name="chevronRight" className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
      </Link>
    </li>
  );
}
