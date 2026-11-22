import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { formatPrice } from '../js/api.js';
import {
  CourseCard, CourseCardSkeleton, EmptyState, EnquiryForm, ErrorState, Icon, MicButton, PageHeader, Pagination, Reveal, Skeleton, courseTypeLabel, languageLabel, levelLabel, useApi, useRouteSeo, categoryPath,
} from '../js/components.jsx';
import { CourseRow, CourseVideos, PromoBanners, useBodyLock, useEscape } from '../js/course/ui.jsx';

const SORTS = [
  ['popular', 'Most popular'],
  ['newest', 'Newest first'],
  ['rating', 'Highest rated'],
  ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'],
];
const FORMATS = ['offline', 'live', 'recorded', 'hybrid'];
const LEVELS = ['beginner', 'intermediate', 'advanced', 'all'];
const LANGS = ['hindi', 'english', 'bilingual'];
const RATINGS = [4.5, 4, 3.5, 3];
// URL keys that count as filters (q is the search; sort/page/view are not filters)
const FILTER_KEYS = ['q', 'category', 'pricing', 'type', 'level', 'language', 'price_max', 'rating_min'];

const list = (v) => (v ? v.split(',').filter(Boolean) : []);
const VIEW_KEY = 'lx-course-view';
const coursesLabel = (n) => `${n} ${n === 1 ? 'course' : 'courses'}`;
const tint = (color) => ({ backgroundColor: (color || '#0B63F6') + '1A', color: color || '#0B63F6' });

/** The URL for a params object: one selected category lives at its clean /categories/<slug> URL, anything else on /courses. */
function pathFor(params) {
  const p = new URLSearchParams(params);
  const cats = list(p.get('category'));
  if (cats.length === 1) p.delete('category');
  const qs = p.toString();
  return (cats.length === 1 ? categoryPath(cats[0]) : '/courses') + (qs ? `?${qs}` : '');
}

/**
 * URL params → courses.php?action=list query. pricing=free|paid maps onto the price filters and is passed on as
 * well, so the API can keep "fee on request" courses (price 0, Apply Now only) out of the free ones.
 */
function toQuery(params, extra = {}) {
  const pricing = params.get('pricing');
  return {
    action: 'list',
    q: params.get('q') || '',
    category: params.get('category') || '',
    pricing: pricing === 'free' || pricing === 'paid' ? pricing : '',
    type: params.get('type') || '',
    language: params.get('language') || '',
    level: params.get('level') || '',
    price_min: pricing === 'paid' ? 1 : '',
    price_max: pricing === 'free' ? 0 : params.get('price_max') || '',
    rating_min: params.get('rating_min') || '',
    sort: params.get('sort') || 'popular',
    page: params.get('page') || 1,
    per_page: 12,
    ...extra,
  };
}

/** Returns a copy of params with `changes` applied (empty values delete the key; page resets). */
function applyChanges(params, changes) {
  const next = new URLSearchParams(params);
  for (const [k, v] of Object.entries(changes)) {
    if (v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length)) next.delete(k);
    else next.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  if (!('page' in changes)) next.delete('page');
  return next;
}

export default function Courses() {
  // /categories/<slug> is the landing page of one category; it behaves like /courses?category=<slug>.
  const { slug: catSlug } = useParams();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const params = useMemo(() => {
    const p = new URLSearchParams(search);
    if (catSlug) p.set('category', catSlug);
    return p;
  }, [search, catSlug]);
  // One selected category lives at its clean URL, anything else on /courses (kept in the browser history).
  const setParams = useCallback((next, opts) => navigate(pathFor(next), opts), [navigate]);
  // Old links (/courses?category=x) move to the category page.
  useEffect(() => {
    if (!catSlug && list(search.get('category')).length === 1) setParams(search, { replace: true });
  }, [catSlug, search, setParams]);
  const [q, setQ] = useState(params.get('q') || '');
  const [drawer, setDrawer] = useState(false);
  const [view, setView] = useState(() => {
    try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'; } catch { return 'grid'; }
  });

  const { data, loading, error, reload } = useApi('courses.php', toQuery(params));
  const facets = data?.facets;
  const pag = data?.pagination;
  const category = data?.category;

  // SEO (title, description, canonical, robots) comes from the server for this exact URL
  useRouteSeo();

  useEffect(() => setQ(params.get('q') || ''), [params]);
  useEffect(() => { try { localStorage.setItem(VIEW_KEY, view); } catch { /* ignore */ } }, [view]);

  const update = (changes) => setParams(applyChanges(params, changes));
  const changePage = (p) => {
    update({ page: p });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const clearAll = () => {
    const next = new URLSearchParams();
    if (params.get('sort')) next.set('sort', params.get('sort'));
    setParams(next);
  };

  // Two-level catalogue: main categories (parent_id null: Government Exam Preparation, Skill Development) → sub-categories → courses.
  const cats = facets?.categories || [];
  const mains = cats.filter((c) => c.parent_id == null);
  const liveMains = mains.filter((m) => m.course_count > 0);
  const selected = list(params.get('category'));
  const mainOf = (slug) => {
    const c = cats.find((x) => x.slug === slug);
    return c ? (c.parent_id == null ? c : cats.find((m) => m.id === c.parent_id)) : null;
  };
  // The main tab is active when every selected category belongs to the same main (/categories/ssc → Government Exam Preparation).
  const selectedMains = [...new Set(selected.map((s) => mainOf(s)?.slug).filter(Boolean))];
  const activeMain = selectedMains.length === 1 ? mains.find((m) => m.slug === selectedMains[0]) : null;
  const hrefFor = (slug) => pathFor(applyChanges(params, { category: slug }));
  const chips = activeChips(params, cats, facets);
  const filterCount = chips.filter((c) => c.key !== 'q').length;
  // Only a category is selected (no search or other filter): an empty result means the category has no courses yet.
  const comingSoon = !!category && selected.length === 1 && chips.every((c) => c.key === 'category');
  const page = Number(params.get('page') || 1);

  const crumbs = [{ to: '/', label: 'Home' }, { to: '/courses', label: 'Courses' }];
  if (category?.parent) crumbs.push({ to: categoryPath(category.parent.slug), label: category.parent.name });
  if (category) crumbs.push({ label: category.name });

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        eyebrow={<><Icon name={category?.icon || 'graduationCap'} className="size-3.5" />{category ? (category.parent?.name || 'Course category') : 'Course catalogue'}</>}
        title={category ? category.name : 'Our'}
        highlight='courses'
        subtitle={category?.description || 'Classroom courses in two tracks: Government Exam Preparation - SSC, Banking, Railway, Police, State exams and foundation courses with regular mock tests - and Skill Development - English speaking, communication, interview preparation, personality development and public speaking.'}
      >
        <form
          role="search"
          onSubmit={(e) => { e.preventDefault(); update({ q: q.trim() }); }}
          className="mt-7 flex w-full max-w-3xl min-w-0 items-center gap-1.5 rounded-2xl border border-line bg-white p-1.5 shadow-card-hover sm:gap-2 sm:p-2"
        >
          <label htmlFor="course-q" className="sr-only">Search courses</label>
          <Icon name="search" className="ml-2 size-5 shrink-0 text-muted sm:ml-3" />
          <input
            id="course-q" type="search" size={1} value={q} onChange={(e) => setQ(e.target.value)} maxLength={100}
            placeholder="Search courses, exams or skills…"
            className="w-0 min-w-0 flex-1 bg-transparent px-1.5 py-2.5 text-[15px] text-ink placeholder:text-muted/70 focus:outline-none sm:px-2"
          />
          {/* EN/हिं toggle only from sm up, so the bar fits 360px phones */}
          <span className="shrink-0 sm:hidden"><MicButton compact onText={(text, final) => { setQ(text); if (final) update({ q: text }); }} /></span>
          <span className="hidden shrink-0 sm:block"><MicButton onText={(text, final) => { setQ(text); if (final) update({ q: text }); }} /></span>
          <button className="btn-primary shrink-0 px-4 sm:px-6"><span className="hidden sm:inline">Search</span><Icon name="arrowRight" className="size-4 sm:hidden" /><span className="sr-only sm:hidden">Search</span></button>
        </form>
        {data?.stats && (
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-navy">
            {[['grid', data.stats.courses, 'courses'], ['playCircle', data.stats.lessons, 'lessons'], ['layers', data.stats.categories, 'categories']].filter(([, n]) => n > 0).map(([icon, n, label]) => (
              <li key={label} className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg bg-white text-primary shadow-card"><Icon name={icon} className="size-4" /></span>{n} {label}</li>
            ))}
          </ul>
        )}
      </PageHeader>

      {/* Admin → Banners, placement "Courses page" - all switched off, so nothing (and no gap) shows above the grid */}
      <PromoBanners placement="courses" className="container-x pt-6" />

      <section className="container-x grid gap-8 py-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:py-10">
        <aside className="hidden min-w-0 lg:block" aria-label="Course filters">
          <div className="card scrollbar-thin sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold"><Icon name="sliders" className="size-5 text-primary" />Filters</h2>
              {filterCount > 0 && <button type="button" onClick={clearAll} className="text-sm font-semibold text-primary hover:underline">Clear all</button>}
            </div>
            {facets ? <Filters params={params} onChange={update} facets={facets} /> : <FilterSkeleton />}
          </div>
        </aside>

        <div className="min-w-0">
          {/* Main categories (tabs) and the selected main's sub-categories (chips) */}
          {facets ? (
            <CatalogueNav mains={mains} cats={cats} activeMain={activeMain} selected={selected} hrefFor={hrefFor} />
          ) : !error && <Skeleton className="mb-4 h-[50px]" rounded="rounded-2xl" />}

          {/* Toolbar */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-xl font-extrabold text-navy sm:text-2xl">
                {params.get('q') ? <>Results for <span className="text-primary">“{params.get('q')}”</span></> : category ? `${category.name} courses` : 'All courses'}
              </h2>
              <p className="text-sm text-muted" aria-live="polite">
                {pag ? (pag.total ? `Showing ${(pag.page - 1) * pag.per_page + 1}–${Math.min(pag.total, pag.page * pag.per_page)} of ${pag.total} ${pag.total === 1 ? 'course' : 'courses'}` : comingSoon ? 'Courses coming soon' : 'No courses found') : 'Loading courses…'}
              </p>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <button type="button" onClick={() => setDrawer(true)} className="btn-light lg:hidden" aria-haspopup="dialog">
                <Icon name="sliders" className="size-4" />Filters{filterCount > 0 && <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] text-white">{filterCount}</span>}
              </button>
              <label htmlFor="sort" className="sr-only">Sort courses</label>
              <select id="sort" value={params.get('sort') || 'popular'} onChange={(e) => update({ sort: e.target.value === 'popular' ? '' : e.target.value })} className="input w-auto py-2 pr-8">
                {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <div className="hidden rounded-xl border border-line bg-white p-1 sm:flex" role="group" aria-label="Layout">
                {[['grid', 'grid', 'Grid view'], ['list', 'menu', 'List view']].map(([v, icon, label]) => (
                  <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v} aria-label={label} title={label}
                    className={'grid size-8 place-items-center rounded-lg transition-colors ' + (view === v ? 'bg-primary text-white shadow-sm' : 'text-muted hover:text-primary')}>
                    <Icon name={icon} className="size-4" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Active filter chips */}
          {chips.length > 0 && (
            <div className="mb-5 flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <button key={c.key + c.value} type="button" onClick={() => update(c.remove)}
                  className="group inline-flex max-w-full items-center gap-1.5 rounded-full border border-primary/25 bg-primary-soft py-1 pr-2 pl-3 text-xs font-semibold text-primary transition-colors hover:border-primary"
                  aria-label={`Remove filter ${c.label}`}>
                  <span className="truncate">{c.label}</span><Icon name="x" className="size-3.5 shrink-0 opacity-70 group-hover:opacity-100" />
                </button>
              ))}
              <button type="button" onClick={clearAll} className="text-xs font-bold text-muted underline-offset-2 hover:text-danger hover:underline">Clear all</button>
            </div>
          )}

          {/* Main category page: its sub-categories with courses, above the course grid (first page, no search) */}
          {category?.is_main && category.slug === selected[0] && selected.length === 1 && page === 1 && !params.get('q') && (
            <SubCategoryCards category={category} hrefFor={hrefFor} />
          )}

          {error ? (
            <ErrorState error={error} onRetry={reload} />
          ) : loading && !data ? (
            <div className={view === 'list' ? 'space-y-4' : 'grid gap-5 sm:grid-cols-2 xl:grid-cols-3'}>{Array.from({ length: 6 }, (_, i) => <CourseCardSkeleton key={i} />)}</div>
          ) : data.items.length ? (
            <>
              {view === 'list' ? (
                <ul className={'space-y-4 transition-opacity ' + (loading ? 'opacity-60' : '')}>
                  {data.items.map((c, i) => <Reveal as="li" key={c.id} delay={Math.min(i, 5) * 50}><CourseRow course={c} /></Reveal>)}
                </ul>
              ) : (
                <ul className={'grid gap-5 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ' + (loading ? 'opacity-60' : '')}>
                  {data.items.map((c, i) => <Reveal as="li" key={c.id} delay={(i % 3) * 70} className="min-w-0"><CourseCard course={c} /></Reveal>)}
                </ul>
              )}
              <Pagination page={pag.page} totalPages={pag.total_pages} onChange={changePage} />
              {pag.total_pages > 1 && <p className="mt-3 text-center text-xs text-muted">Page {pag.page} of {pag.total_pages}</p>}
            </>
          ) : comingSoon ? (
            <ComingSoon category={category} />
          ) : (
            <NoResults params={params} mains={liveMains} onClear={clearAll} onPick={(slug) => update({ category: slug, q: '' })} />
          )}
        </div>
      </section>

      {category && <CategoryAbout category={category} />}

      {/* Admin → Videos with placement "Courses page" (hidden when there are none) */}
      <CourseVideos placement="courses" title="Watch & learn" className="container-x pb-12" />

      {drawer && facets && <FilterDrawer params={params} facets={facets} onClose={() => setDrawer(false)} onApply={(next) => { setParams(next); setDrawer(false); }} />}
    </>
  );
}

/**
 * Main category tabs ("All courses" | Government Exam Preparation | Skill Development, both mains always shown)
 * and, when a main or one of its subs is selected, a chip row of that main's sub-categories with courses.
 * Links (not buttons) so each tab is a real, crawlable URL; other filters and the search are kept.
 */
function CatalogueNav({ mains, cats, activeMain, selected, hrefFor }) {
  const total = mains.reduce((n, m) => n + Number(m.course_count || 0), 0);
  const subs = activeMain ? cats.filter((c) => c.parent_id === activeMain.id && c.course_count > 0) : [];
  const one = selected.length === 1 ? selected[0] : null;
  return (
    <div className="mb-5 space-y-3">
      <nav aria-label="Main course categories">
        <ul className="flex gap-1 rounded-2xl border border-line bg-white p-1 shadow-card">
          <li className="shrink-0">
            <MainTab to={hrefFor('')} active={!selected.length} icon="grid" short="All" name="All courses" count={total} phoneCount={false} />
          </li>
          {mains.map((m) => (
            <li key={m.slug} className="min-w-0 flex-1">
              <MainTab to={hrefFor(m.slug)} active={activeMain?.slug === m.slug} current={one === m.slug} icon={m.icon} color={m.color}
                short={m.short_name || m.name} name={m.name} count={Number(m.course_count || 0)} />
            </li>
          ))}
        </ul>
      </nav>
      {subs.length > 0 && (
        <nav aria-label={`${activeMain.name} categories`}>
          <ul className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            <li className="shrink-0">
              <Link to={hrefFor(activeMain.slug)} aria-current={one === activeMain.slug ? 'page' : undefined} className={chip(one === activeMain.slug)}>
                All {activeMain.short_name || activeMain.name}<span className="text-xs opacity-70">{activeMain.course_count}</span>
              </Link>
            </li>
            {subs.map((s) => (
              <li key={s.slug} className="shrink-0">
                <Link to={hrefFor(s.slug)} aria-current={one === s.slug ? 'page' : undefined} className={chip(selected.includes(s.slug))}>
                  <Icon name={s.icon} className="size-4" />{s.name}<span className="text-xs opacity-70">{s.course_count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

/**
 * One main tab. The short name shows where the row is narrow (phones/small tablets, and lg where the filter sidebar
 * takes space) and may wrap to two lines on a 360px phone; the full name shows at md and from xl up.
 * A main without courses shows "Soon" instead of a count. `phoneCount={false}` hides the count below sm.
 */
function MainTab({ to, active, current = active, icon, color = '#0B63F6', short, name, count, phoneCount = true }) {
  return (
    <Link to={to} aria-current={current ? 'page' : undefined} title={name}
      className={'flex h-full min-w-0 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[13px] leading-tight font-semibold transition-colors sm:justify-start sm:gap-2 sm:px-3 sm:text-sm '
        + (active ? 'bg-primary text-white shadow-[0_6px_18px_-8px_rgb(11_99_246/0.7)]' : 'text-ink hover:bg-surface hover:text-primary')}>
      <span aria-hidden="true" className={'hidden size-7 shrink-0 place-items-center rounded-lg sm:grid ' + (active ? 'bg-white/20' : '')} style={active ? undefined : tint(color)}>
        <Icon name={icon} className="size-4" />
      </span>
      <span className="min-w-0 text-center break-words sm:truncate sm:text-left md:hidden lg:inline xl:hidden">{short}</span>
      <span className="hidden min-w-0 truncate md:inline lg:hidden xl:inline">{name}</span>
      <span className={'shrink-0 rounded-full px-1.5 py-px text-[11px] font-bold ' + (phoneCount ? '' : 'hidden sm:inline ') + (active ? 'bg-white/20 text-white' : 'bg-surface text-muted')}>
        {count > 0 ? count : 'Soon'}
      </span>
    </Link>
  );
}

/** Main category page: compact icon-left cards of its sub-categories that have courses. */
function SubCategoryCards({ category, hrefFor }) {
  const subs = (category.children || []).filter((s) => Number(s.count) > 0);
  if (!subs.length) return null;
  return (
    <section aria-labelledby="sub-cats" className="mb-6">
      <h3 id="sub-cats" className="mb-3 font-display text-base font-bold text-navy">Categories in {category.name}</h3>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
        {subs.map((s) => (
          <li key={s.slug} className="min-w-0">
            <Link to={hrefFor(s.slug)}
              className="group flex h-full items-center gap-2.5 rounded-xl border border-line bg-white p-2.5 shadow-card transition-colors hover:border-primary/40 sm:gap-3 sm:p-3">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg sm:size-10" style={tint(s.color)}>
                <Icon name={s.icon} className="size-[18px] sm:size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] leading-tight font-bold text-navy transition-colors group-hover:text-primary sm:text-sm">{s.name}</span>
                <span className="mt-0.5 block text-xs text-muted">{coursesLabel(Number(s.count))}</span>
              </span>
              <Icon name="chevronRight" className="hidden size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary sm:block" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A category without courses yet: "Courses coming soon", a callback request and the categories that are open now. */
function ComingSoon({ category }) {
  const siblings = category.siblings || [];
  const open = siblings.length ? siblings : (category.related || []).filter((r) => Number(r.count) > 0);
  return (
    <div className="card grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <div className="min-w-0">
        <span aria-hidden="true" className="grid size-12 place-items-center rounded-xl" style={tint(category.color)}><Icon name={category.icon || 'sparkles'} className="size-6" /></span>
        <h3 className="mt-4 font-display text-xl font-extrabold text-navy">Courses coming soon</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          We are preparing {category.name} courses. Leave your number and our counsellor will call you with the batch details, or explore the courses that are open now.
        </p>
        {open.length > 0 && (
          <>
            <p className="mt-5 text-xs font-bold tracking-wide text-muted uppercase">{siblings.length && category.parent ? `Open now in ${category.parent.name}` : 'Open now'}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {open.map((s) => (
                <li key={s.slug}>
                  <Link to={categoryPath(s.slug)} className={chip(false) + ' py-1.5 text-xs'}>
                    {s.icon ? <Icon name={s.icon} className="size-3.5" /> : <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: s.color || '#0B63F6' }} />}
                    {s.name}<span className="opacity-70">{s.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <Link to="/courses" className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline">
          Browse all courses<Icon name="arrowRight" className="size-4" />
        </Link>
      </div>
      <div className="min-w-0 rounded-2xl border border-line bg-surface/60 p-4 sm:p-5">
        <p className="mb-3 flex items-center gap-2 font-display text-base font-bold text-navy"><Icon name="phoneCall" className="size-5 text-primary" />Request a callback</p>
        <EnquiryForm source="callback" compact idPrefix="soon-enq" submitLabel="Request a callback" />
      </div>
    </div>
  );
}

/**
 * Category landing page extras below the course grid: the introduction (admin → Categories), more sub-categories
 * of the same main, questions answered from the category's real courses and contact details (includes/seo.php),
 * other categories.
 */
function CategoryAbout({ category }) {
  const intro = (category.intro || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const faqs = category.faqs || [];
  const related = (category.related || []).filter((r) => Number(r.count ?? 1) > 0);
  const siblings = !category.is_main && category.parent ? category.siblings || [] : [];
  if (!intro.length && !faqs.length && !related.length && !siblings.length) return null;
  const mainSlug = category.is_main ? category.slug : category.parent?.slug;
  const linkClass = 'inline-flex items-center gap-2 rounded-full border border-line bg-white px-3.5 py-1.5 text-sm font-semibold text-ink transition-colors hover:border-primary hover:text-primary';
  return (
    <section className="container-x pb-12" aria-labelledby="cat-about">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {(intro.length > 0 || related.length > 0 || siblings.length > 0) && (
          <div className="card p-5 sm:p-7">
            <h2 id="cat-about" className="font-display text-xl font-extrabold text-navy sm:text-2xl">
              {category.name} {mainSlug === 'skill-development' ? 'classes' : 'coaching'} at Laxyam Academy
            </h2>
            {intro.map((p, i) => <p key={i} className="mt-3 text-[15px] leading-relaxed text-muted">{p}</p>)}
            {siblings.length > 0 && (
              <>
                <h3 className="mt-6 font-display text-base font-bold text-navy">More in {category.parent.name}</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {siblings.map((s) => (
                    <li key={s.slug}>
                      <Link to={categoryPath(s.slug)} className={linkClass}>
                        <Icon name={s.icon} className="size-4" style={{ color: s.color || '#0B63F6' }} />{s.name}<span className="text-xs font-medium text-muted">{s.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {related.length > 0 && (
              <>
                <h3 className="mt-6 font-display text-base font-bold text-navy">Other categories</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {related.map((r) => (
                    <li key={r.slug}>
                      <Link to={categoryPath(r.slug)} className={linkClass}>
                        <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: r.color || '#0B63F6' }} />{r.name} courses
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {faqs.length > 0 && (
          <div className="card p-5 sm:p-7">
            <h2 className="mb-4 flex items-center gap-2.5 font-display text-xl font-extrabold text-navy sm:text-2xl">
              <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary"><Icon name="help" className="size-5" /></span>{category.name}: common questions
            </h2>
            <div className="space-y-2.5">
              {faqs.map((f, i) => (
                <details key={i} className="group rounded-xl border border-line bg-white open:border-primary/30 open:shadow-card">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 font-semibold text-navy">
                    <span className="min-w-0">{f.q}</span>
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface text-primary transition-transform group-open:rotate-45"><Icon name="x" className="size-3.5 rotate-45" /></span>
                  </summary>
                  <p className="px-4 pb-4 text-sm leading-relaxed text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

const chip = (active) =>
  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition-all ' +
  (active ? 'border-primary bg-primary text-white shadow-[0_6px_18px_-8px_rgb(11_99_246/0.7)]' : 'border-line bg-white text-ink hover:border-primary hover:text-primary');

/** Human-readable chips for every active filter, each with the change that removes it. */
function activeChips(params, cats, facets) {
  const out = [];
  if (params.get('q')) out.push({ key: 'q', value: params.get('q'), label: `“${params.get('q')}”`, remove: { q: '' } });
  const multi = (key, labelFn) => {
    const cur = list(params.get(key));
    cur.forEach((v) => out.push({ key, value: v, label: labelFn(v), remove: { [key]: cur.filter((x) => x !== v) } }));
  };
  multi('category', (s) => cats.find((c) => c.slug === s)?.name || s);
  if (params.get('pricing')) out.push({ key: 'pricing', value: params.get('pricing'), label: params.get('pricing') === 'free' ? 'Free courses' : 'Paid courses', remove: { pricing: '' } });
  multi('type', courseTypeLabel);
  multi('level', levelLabel);
  multi('language', languageLabel);
  if (params.get('price_max') && params.get('pricing') !== 'free') {
    out.push({ key: 'price_max', value: params.get('price_max'), label: `Up to ${formatPrice(params.get('price_max'))}`, remove: { price_max: '' } });
  }
  if (params.get('rating_min') && facets?.ratings) out.push({ key: 'rating_min', value: params.get('rating_min'), label: `${params.get('rating_min')}★ & up`, remove: { rating_min: '' } });
  return out;
}

/** The filter groups; works on any params object so the mobile drawer can edit a draft. */
function Filters({ params, onChange, facets }) {
  const toggle = (key, value) => {
    const cur = list(params.get(key));
    onChange({ [key]: cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value] });
  };
  const has = (key, v) => list(params.get(key)).includes(v);
  const cats = facets.categories || [];
  const parents = cats.filter((c) => c.parent_id == null); // the main categories; their sub-categories nest below
  const children = (id) => cats.filter((c) => c.parent_id === id);
  const levelCounts = facets.levels_inclusive || facets.levels || {};
  const langCounts = facets.languages_inclusive || facets.languages || {};
  const pricing = params.get('pricing') || '';

  return (
    <div className="space-y-5">
      <FilterGroup title="Category">
        {parents.filter((p) => p.course_count > 0 || has('category', p.slug)).map((p) => (
          <div key={p.slug}>
            <Check label={p.name} count={p.course_count} checked={has('category', p.slug)} onChange={() => toggle('category', p.slug)} />
            {children(p.id).filter((c) => c.course_count > 0 || has('category', c.slug)).length > 0 && (
              <div className="mt-2 ml-6 space-y-2 border-l border-line pl-3">
                {children(p.id).filter((c) => c.course_count > 0 || has('category', c.slug)).map((c) => (
                  <Check key={c.slug} label={c.name} count={c.course_count} checked={has('category', c.slug)} onChange={() => toggle('category', c.slug)} />
                ))}
              </div>
            )}
          </div>
        ))}
      </FilterGroup>

      <FilterGroup title="Price type">
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-surface p-1" role="radiogroup" aria-label="Price type">
          {[['', 'All'], ['free', 'Free'], ['paid', 'Paid']].map(([v, l]) => (
            <button key={v || 'all'} type="button" role="radio" aria-checked={pricing === v} onClick={() => onChange({ pricing: v, ...(v === 'free' ? { price_max: '' } : {}) })}
              className={'rounded-lg py-1.5 text-sm font-semibold transition-all ' + (pricing === v ? 'bg-white text-primary shadow-card' : 'text-muted hover:text-ink')}>
              {l}
            </button>
          ))}
        </div>
      </FilterGroup>

      {FORMATS.some((t) => facets.types?.[t]) && (
        <FilterGroup title="Format">
          {FORMATS.filter((t) => facets.types?.[t] || has('type', t)).map((t) => (
            <Check key={t} label={courseTypeLabel(t)} count={facets.types?.[t] || 0} checked={has('type', t)} onChange={() => toggle('type', t)} />
          ))}
        </FilterGroup>
      )}

      <FilterGroup title="Level">
        {LEVELS.map((v) => (
          <Check key={v} label={levelLabel(v)} count={levelCounts[v] || 0} checked={has('level', v)} onChange={() => toggle('level', v)} />
        ))}
        <p className="text-[11px] leading-snug text-muted">“All levels” courses are included with every level.</p>
      </FilterGroup>

      <FilterGroup title="Language">
        {LANGS.map((v) => (
          <Check key={v} label={languageLabel(v)} count={langCounts[v] || 0} checked={has('language', v)} onChange={() => toggle('language', v)} />
        ))}
      </FilterGroup>

      {facets.max_price > 0 && pricing !== 'free' && <PriceFilter params={params} onChange={onChange} facets={facets} />}

      {/* facets.ratings = {"4.5": n, "4": n, "3.5": n, "3": n} counted with the other active filters; the group is
          hidden while no course qualifies for any step (unless a rating filter is already applied). */}
      {facets.ratings && (RATINGS.some((r) => Number(facets.ratings[String(r)] || 0) > 0) || params.get('rating_min')) && (
        <FilterGroup title="Rating">
          {RATINGS.map((r) => (
            <label key={r} className="flex cursor-pointer items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2.5">
                <input type="radio" name="rating_min" checked={params.get('rating_min') === String(r)} onChange={() => onChange({ rating_min: String(r) })} className="size-4 accent-primary" />
                <span className="flex items-center gap-1 text-ink"><Icon name="star" className="size-4 text-gold" />{r} & up</span>
              </span>
              <span className="shrink-0 rounded-full bg-surface px-2 py-px text-xs font-medium text-muted">{facets.ratings[String(r)] ?? 0}</span>
            </label>
          ))}
          {params.get('rating_min') && <button type="button" onClick={() => onChange({ rating_min: '' })} className="text-xs font-semibold text-primary hover:underline">Any rating</button>}
        </FilterGroup>
      )}
    </div>
  );
}

/** Max-price slider: step-aligned end so it can reach the most expensive course; the far right = no limit. */
function PriceFilter({ params, onChange, facets }) {
  const step = facets.price_step || 500;
  const sliderMax = facets.price_slider_max || Math.ceil(facets.max_price / step) * step;
  const current = Number(params.get('price_max')) || sliderMax;
  const [draft, setDraft] = useState(current);
  useEffect(() => setDraft(current), [current]);
  const commit = useCallback((v) => {
    const value = Number(v);
    onChange({ price_max: value >= facets.max_price ? '' : value });
  }, [onChange, facets.max_price]);
  // Commit shortly after the thumb stops moving (keyboard + pointer)
  useEffect(() => {
    if (draft === current) return undefined;
    const t = setTimeout(() => commit(draft), 450);
    return () => clearTimeout(t);
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
  const presets = [500, 1000, 2000, 5000].filter((p) => p < facets.max_price);
  const unlimited = draft >= facets.max_price;
  return (
    <FilterGroup title="Maximum price">
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-muted">Up to</span>
        <span className="font-display font-extrabold text-navy">{unlimited ? 'Any price' : formatPrice(draft)}</span>
      </div>
      <input type="range" min="0" max={sliderMax} step={step} value={Math.min(draft, sliderMax)} onChange={(e) => setDraft(Number(e.target.value))}
        className="w-full accent-primary" aria-label="Maximum price" aria-valuetext={unlimited ? 'Any price' : formatPrice(draft)} />
      <div className="flex justify-between text-xs text-muted"><span>₹0</span><span>{formatPrice(sliderMax)}+</span></div>
      {presets.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {presets.map((p) => (
            <button key={p} type="button" onClick={() => { setDraft(p); onChange({ price_max: p }); }}
              className={'rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ' + (Number(params.get('price_max')) === p ? 'border-primary bg-primary-soft text-primary' : 'border-line text-ink hover:border-primary')}>
              Under {formatPrice(p)}
            </button>
          ))}
        </div>
      )}
    </FilterGroup>
  );
}

function FilterGroup({ title, children }) {
  return (
    <fieldset className="min-w-0 border-b border-line pb-5 last:border-0 last:pb-0">
      <legend className="mb-3 font-display text-sm font-bold tracking-wide text-navy uppercase">{title}</legend>
      <div className="space-y-2.5">{children}</div>
    </fieldset>
  );
}

function Check({ label, count, checked, onChange }) {
  return (
    <label className="group flex cursor-pointer items-center justify-between gap-2 text-sm">
      <span className="flex min-w-0 items-center gap-2.5">
        <input type="checkbox" checked={checked} onChange={onChange} className="size-4 shrink-0 rounded border-line accent-primary" />
        <span className={'truncate transition-colors group-hover:text-primary ' + (checked ? 'font-semibold text-primary' : 'text-ink')}>{label}</span>
      </span>
      <span className="shrink-0 rounded-full bg-surface px-2 py-px text-xs font-medium text-muted">{count}</span>
    </label>
  );
}

function FilterSkeleton() {
  return <div className="space-y-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-5" />)}</div>;
}

/** Mobile bottom sheet: edits a draft and applies it on "Show N courses" (live count from the API). */
function FilterDrawer({ params, facets, onClose, onApply }) {
  const [draft, setDraft] = useState(() => new URLSearchParams(params));
  const count = useApi('courses.php', toQuery(draft, { per_page: 1, page: 1 }));
  useBodyLock(true);
  useEscape(true, onClose);
  const change = (changes) => setDraft((d) => applyChanges(d, changes));
  const reset = () => {
    const next = new URLSearchParams();
    if (draft.get('q')) next.set('q', draft.get('q'));
    if (draft.get('sort')) next.set('sort', draft.get('sort'));
    setDraft(next);
  };
  const total = count.data?.pagination?.total;
  const dirtyCount = useMemo(() => FILTER_KEYS.filter((k) => k !== 'q' && draft.get(k)).length, [draft]);
  return (
    <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-labelledby="filter-title">
      <button type="button" aria-label="Close filters" onClick={onClose} className="absolute inset-0 animate-fade-in bg-navy-deep/55 backdrop-blur-[2px]" />
      <div className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] animate-slide-up flex-col rounded-t-3xl bg-white shadow-[0_-20px_60px_-20px_rgb(8_38_77/0.5)]">
        <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-line" aria-hidden="true" />
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="filter-title" className="font-display text-lg font-bold">Filter courses</h2>
          <button type="button" onClick={onClose} aria-label="Close filters" className="grid size-10 place-items-center rounded-xl hover:bg-surface"><Icon name="x" /></button>
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-5">
          <Filters params={draft} onChange={change} facets={facets} />
        </div>
        <div className="safe-bottom grid grid-cols-[auto_minmax(0,1fr)] gap-3 border-t border-line bg-white px-5 pt-3 pb-3">
          <button type="button" onClick={reset} disabled={!dirtyCount} className="btn-light">Clear all</button>
          <button type="button" onClick={() => onApply(draft)} className="btn-primary">
            {count.loading ? 'Updating…' : total === undefined ? 'Apply filters' : total ? `Show ${total} ${total === 1 ? 'course' : 'courses'}` : 'No courses - apply anyway'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Empty result: what to try next, the main categories with courses and a few popular courses. */
function NoResults({ params, mains, onClear, onPick }) {
  const popular = useApi('courses.php', { action: 'list', sort: 'popular', per_page: 3 });
  const q = params.get('q');
  return (
    <div className="space-y-8">
      <EmptyState
        icon="search"
        title={q ? `No courses found for “${q}”` : 'No courses match these filters'}
        text={q ? 'Check the spelling, try a broader word (for example an exam or skill name) or remove a filter.' : 'Try removing a filter or widening the price range.'}
        action={(
          <div className="flex flex-col items-center gap-4">
            <button type="button" onClick={onClear} className="btn-primary"><Icon name="refresh" className="size-4" />Clear all filters</button>
            {mains.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2">
                {mains.map((c) => (
                  <button key={c.slug} type="button" onClick={() => onPick(c.slug)} className={chip(false) + ' py-1.5 text-xs'}>
                    <Icon name={c.icon} className="size-3.5" />{c.name}<span className="opacity-70">{c.course_count}</span>
                  </button>
                ))}
              </div>
            )}
            <Link to="/contact" className="text-sm font-semibold text-primary hover:underline">Can’t find your course? Ask our counsellors</Link>
          </div>
        )}
      />
      {popular.data?.items?.length > 0 && (
        <div>
          <h3 className="mb-4 font-display text-lg font-bold text-navy">Popular with students</h3>
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{popular.data.items.map((c) => <li key={c.id} className="min-w-0"><CourseCard course={c} /></li>)}</ul>
        </div>
      )}
    </div>
  );
}
