// Sliding course row used on the homepage course block.
// Native scroll-snap does the sliding (touch swipe, trackpad); on top of that: arrow buttons that move one view
// from the card currently in front, mouse drag on desktop, page dots, keys on the focused row, and edge fades while
// more cards are hidden. Cards: about 1.15 per view on phones (the next card peeks in), then 2 / 3 / 4 from sm / lg / xl.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CourseCard, CourseCardSkeleton, Icon, Skeleton, formatOfferDate } from '../components.jsx';
import { formatPrice } from '../api.js';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const behavior = () => (reducedMotion() ? 'auto' : 'smooth');

/** Page geometry of the row: card step, cards per view, pages, which page is showing, whether either end is reached. */
function measure(el) {
  const items = el ? el.children : [];
  if (!el || items.length === 0) return { step: 0, perView: 1, pages: 1, page: 0, canPrev: false, canNext: false, max: 0, size: 1, pos: 0 };
  const step = items.length > 1 ? items[1].offsetLeft - items[0].offsetLeft : items[0].offsetWidth;
  const perView = Math.max(1, Math.floor((el.clientWidth + 8) / Math.max(1, step)));
  const pages = Math.max(1, Math.ceil(items.length / perView));
  const max = el.scrollWidth - el.clientWidth;
  const atEnd = el.scrollLeft >= max - 4;
  const page = atEnd ? pages - 1 : Math.min(pages - 1, Math.round(el.scrollLeft / Math.max(1, step * perView)));
  // size / pos: visible share of the row and where it starts (0…1), for the progress bar
  return { step, perView, pages, page, canPrev: el.scrollLeft > 4, canNext: !atEnd, max,
    size: Math.min(1, el.clientWidth / Math.max(1, el.scrollWidth)), pos: el.scrollLeft / Math.max(1, el.scrollWidth) };
}

/**
 * courses: course objects for CourseCard; loading: show skeletons; toolbar: element shown left of the arrows
 * (e.g. category tabs); label: accessible name; fade: colour class of the edge fades (match the section background).
 */
export default function CourseCarousel({ courses = [], loading = false, toolbar = null, label = 'Courses', fade = 'from-white', cardProps = {}, variant = 'card', autoplay = 0 }) {
  const tile = variant === 'tile';
  const track = useRef(null);
  const drag = useRef(null);
  const snapTimer = useRef(0);
  const pending = useRef(null); // where a programmatic scroll is heading, so quick repeated clicks keep adding up
  const pendingTimer = useRef(0);
  const [geo, setGeo] = useState({ pages: 1, page: 0, canPrev: false, canNext: false, perView: 1, step: 0, size: 1, pos: 0 });
  const list = loading ? Array.from({ length: tile ? 5 : 4 }, () => null) : courses;
  const region = useRef(null);
  const pausedUntil = useRef(0);

  const update = useCallback(() => setGeo(measure(track.current)), []);

  useEffect(() => {
    const el = track.current;
    if (!el) return undefined;
    let frame = 0;
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    const onEnd = () => { pending.current = null; };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('scrollend', onEnd);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onScroll) : null;
    ro?.observe(el);
    window.addEventListener('resize', onScroll);
    update();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(snapTimer.current);
      clearTimeout(pendingTimer.current);
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('scrollend', onEnd);
      ro?.disconnect();
      window.removeEventListener('resize', onScroll);
    };
  }, [update]);

  // A new set of courses (another category tab) starts at the first card.
  const key = list.map((c) => c?.id ?? 's').join(',');
  useEffect(() => {
    if (track.current) track.current.scrollLeft = 0;
    pending.current = null;
    update();
  }, [key, update]);

  const scrollToLeft = (left) => {
    const el = track.current;
    if (!el) return;
    const target = Math.max(0, Math.min(left, el.scrollWidth - el.clientWidth));
    pending.current = target;
    clearTimeout(pendingTimer.current);
    pendingTimer.current = setTimeout(() => { pending.current = null; }, 900); // browsers without scrollend
    el.scrollTo({ left: target, behavior: behavior() });
  };

  /** Dots: jump to an absolute page. */
  const goToPage = (page) => {
    const g = measure(track.current);
    scrollToLeft(Math.max(0, Math.min(page, g.pages - 1)) * g.perView * g.step);
  };

  /** Arrows: one view on from the card in front (or from where a running scroll is going), so no card is skipped. */
  const move = (dir) => {
    const el = track.current;
    if (!el) return;
    const g = measure(el);
    const from = pending.current ?? el.scrollLeft;
    const idx = Math.round(from / Math.max(1, g.step));
    scrollToLeft((idx + dir * g.perView) * g.step);
  };

  // Mouse drag (touch and pens already scroll natively). Snap is switched off while dragging and the row then
  // settles on the nearest card; a drag never counts as a click on the card underneath.
  const onPointerDown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = track.current;
    clearTimeout(snapTimer.current);
    drag.current = { x: e.clientX, left: el.scrollLeft, moved: false };
    const onMove = (ev) => {
      const d = drag.current;
      if (!d) return;
      const dx = ev.clientX - d.x;
      if (!d.moved && Math.abs(dx) < 6) return;
      if (!d.moved) {
        d.moved = true;
        pending.current = null;
        el.style.scrollSnapType = 'none';
        el.style.scrollBehavior = 'auto';
        el.classList.add('cursor-grabbing', 'select-none');
      }
      el.scrollLeft = d.left - dx;
    };
    const up = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const d = drag.current;
      if (!d?.moved) { drag.current = null; return; }
      el.classList.remove('cursor-grabbing', 'select-none');
      const g = measure(el);
      el.style.scrollBehavior = '';
      el.scrollTo({ left: Math.round(el.scrollLeft / Math.max(1, g.step)) * g.step, behavior: behavior() });
      // Give snapping back after the glide (unless another drag has started by then).
      snapTimer.current = setTimeout(() => { if (!drag.current?.moved) el.style.scrollSnapType = ''; }, 450);
      setTimeout(() => { if (drag.current === d) drag.current = null; }, 0);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const onClickCapture = (e) => {
    if (drag.current?.moved) { e.preventDefault(); e.stopPropagation(); }
  };

  // Keyboard on the focused row: ← / → move one card, Home / End jump to the ends. Keys pressed inside a card
  // (its links and buttons) are left alone.
  const onKeyDown = (e) => {
    const el = track.current;
    if (!el || e.target !== el || e.altKey || e.ctrlKey || e.metaKey) return;
    const g = measure(el);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const from = pending.current ?? el.scrollLeft;
      scrollToLeft((Math.round(from / Math.max(1, g.step)) + (e.key === 'ArrowRight' ? 1 : -1)) * g.step);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      scrollToLeft(e.key === 'Home' ? 0 : g.max);
    }
  };

  // Autoplay (tiles): one card on every few seconds, back to the start after the last one. Pauses while the
  // pointer or keyboard focus is on the slider, for a while after any touch / drag / wheel, in a background tab and
  // while the slider is off screen; never runs for visitors who prefer reduced motion.
  useEffect(() => {
    const el = track.current;
    const host = region.current;
    if (!autoplay || loading || !el || !host || reducedMotion()) return undefined;
    let hovered = false;
    let visible = true;
    const hold = () => { pausedUntil.current = Date.now() + 7000; };
    const enter = () => { hovered = true; };
    const leave = () => { hovered = false; };
    host.addEventListener('mouseenter', enter);
    host.addEventListener('mouseleave', leave);
    host.addEventListener('focusin', enter);
    host.addEventListener('focusout', leave);
    host.addEventListener('pointerdown', hold);
    host.addEventListener('touchstart', hold, { passive: true });
    host.addEventListener('wheel', hold, { passive: true });
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.4 }) : null;
    io?.observe(host);
    const id = setInterval(() => {
      if (hovered || !visible || document.hidden || drag.current || Date.now() < pausedUntil.current) return;
      const g = measure(el);
      if (g.pages <= 1) return;
      if (!g.canNext) scrollToLeft(0);
      else scrollToLeft((Math.round(el.scrollLeft / Math.max(1, g.step)) + 1) * g.step);
    }, autoplay);
    return () => {
      clearInterval(id);
      io?.disconnect();
      host.removeEventListener('mouseenter', enter);
      host.removeEventListener('mouseleave', leave);
      host.removeEventListener('focusin', enter);
      host.removeEventListener('focusout', leave);
      host.removeEventListener('pointerdown', hold);
      host.removeEventListener('touchstart', hold);
      host.removeEventListener('wheel', hold);
    };
  }, [autoplay, loading, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const showNav = !loading && geo.pages > 1;
  return (
    <div ref={region} role="region" aria-roledescription="carousel" aria-label={label}>
      {(toolbar || showNav) && (
        <div className={(tile ? 'mb-3 ' : 'mb-4 ') + 'flex items-start justify-between gap-3'}>
          <div className="min-w-0 flex-1">{toolbar}</div>
          {showNav && (
            <div className="hidden shrink-0 items-center gap-2 sm:flex">
              <ArrowButton dir="prev" disabled={!geo.canPrev} onClick={() => move(-1)} />
              <ArrowButton dir="next" disabled={!geo.canNext} onClick={() => move(1)} />
            </div>
          )}
        </div>
      )}

      <div className="relative">
        {/* Extra bottom padding (cancelled by the negative margin) keeps the hover lift and shadow from being cut off */}
        <ul
          ref={track}
          tabIndex={0}
          aria-label={label}
          aria-busy={loading || undefined}
          onPointerDown={onPointerDown}
          onClickCapture={onClickCapture}
          onKeyDown={onKeyDown}
          onDragStart={(e) => e.preventDefault()}
          className={'scrollbar-none -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto scroll-smooth px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:-mx-3 sm:scroll-px-3 sm:px-3 motion-reduce:scroll-auto '
            + (tile ? '-mb-6 pt-2 pb-8 sm:gap-4' : '-mb-8 pt-3 pb-12 sm:gap-6')}
        >
          {list.map((c, i) => (
            <li
              key={c?.id ?? `s${i}`}
              aria-roledescription={c ? 'slide' : undefined}
              aria-label={c ? `${i + 1} of ${list.length}: ${c.title}` : undefined}
              className={tile
                ? 'w-[66%] max-w-[270px] shrink-0 snap-start sm:w-[calc((100%-2rem)/3)] sm:max-w-none lg:w-[calc((100%-3rem)/4)] xl:w-[calc((100%-4rem)/5)]'
                : 'w-[85%] max-w-[340px] shrink-0 snap-start sm:w-[calc((100%-1.5rem)/2)] sm:max-w-none lg:w-[calc((100%-3rem)/3)] xl:w-[calc((100%-4.5rem)/4)]'}
            >
              {tile ? (c ? <CourseTile course={c} index={i} /> : <TileSkeleton />) : (c ? <CourseCard course={c} {...cardProps} /> : <CourseCardSkeleton />)}
            </li>
          ))}
        </ul>
        {/* Edge fades only while there is more to scroll to (from sm; phones see the next card peeking in) */}
        <div aria-hidden="true" className={'pointer-events-none absolute top-0 bottom-4 -left-3 hidden w-10 bg-gradient-to-r to-transparent transition-opacity duration-300 sm:block ' + fade + (geo.canPrev ? ' opacity-100' : ' opacity-0')} />
        <div aria-hidden="true" className={'pointer-events-none absolute top-0 bottom-4 -right-3 hidden w-10 bg-gradient-to-l to-transparent transition-opacity duration-300 sm:block ' + fade + (geo.canNext ? ' opacity-100' : ' opacity-0')} />
      </div>

      {showNav && tile && (
        <div className="mt-2 flex items-center gap-3">
          <ArrowButton dir="prev" small disabled={!geo.canPrev} onClick={() => move(-1)} className="sm:hidden" />
          <div aria-hidden="true" className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-line/70">
            <span className="absolute inset-y-0 rounded-full bg-gradient-to-r from-primary to-violet transition-[left,width] duration-500 ease-out"
              style={{ left: `${geo.pos * 100}%`, width: `${Math.max(8, geo.size * 100)}%` }} />
          </div>
          <span className="shrink-0 text-xs font-bold text-muted tabular-nums">{Math.min(list.length, Math.round(geo.pos * list.length) + geo.perView)} / {list.length}</span>
          <ArrowButton dir="next" small disabled={!geo.canNext} onClick={() => move(1)} className="sm:hidden" />
        </div>
      )}
      {showNav && !tile && (
        <div className="mt-3 flex items-center justify-center gap-2">
          <ArrowButton dir="prev" small disabled={!geo.canPrev} onClick={() => move(-1)} className="sm:hidden" />
          {geo.pages <= 12 ? (
            <div className="flex items-center" role="group" aria-label="Choose a page of courses">
              {Array.from({ length: geo.pages }, (_, p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => goToPage(p)}
                  aria-label={`Show page ${p + 1} of ${geo.pages}`}
                  aria-current={p === geo.page ? 'true' : undefined}
                  className="group grid h-7 min-w-6 place-items-center px-0.5"
                >
                  <span aria-hidden="true" className={'block h-2 rounded-full transition-all duration-300 ' + (p === geo.page ? 'w-7 bg-primary' : 'w-2 bg-line group-hover:bg-primary/40')} />
                </button>
              ))}
            </div>
          ) : (
            <span className="text-xs font-semibold text-muted tabular-nums">{geo.page + 1} / {geo.pages}</span>
          )}
          <ArrowButton dir="next" small disabled={!geo.canNext} onClick={() => move(1)} className="sm:hidden" />
        </div>
      )}
    </div>
  );
}

/** Round arrow. At the ends it is marked aria-disabled (not disabled) so keyboard focus is not lost. */
function ArrowButton({ dir, disabled, onClick, small = false, className = '' }) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      aria-disabled={disabled || undefined}
      aria-label={dir === 'prev' ? 'Previous courses' : 'Next courses'}
      className={'grid place-items-center rounded-full border border-line bg-white text-navy shadow-card transition-all duration-200 '
        + 'hover:border-primary hover:bg-primary hover:text-white hover:shadow-card-hover active:scale-95 '
        + 'aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:border-line aria-disabled:hover:bg-white aria-disabled:hover:text-navy aria-disabled:hover:shadow-card aria-disabled:active:scale-100 '
        + (small ? 'size-9 ' : 'size-11 ') + className}
    >
      <Icon name={dir === 'prev' ? 'chevronLeft' : 'chevronRight'} className={small ? 'size-4' : 'size-5'} />
    </button>
  );
}

/**
 * Compact course tile for the homepage slider: the course poster, category, title, duration and price in a small
 * rectangle. The whole tile links to the course page. It fades up into place (staggered by `index`) and on hover
 * lifts, zooms the poster slightly and runs a light sweep across it.
 */
export function CourseTile({ course, index = 0 }) {
  const color = course.category?.color || '#0B63F6';
  const url = `/courses/${course.slug}`;
  const off = !course.is_free && !course.fee_on_request && course.original_price > course.price ? Math.round((1 - course.price / course.original_price) * 100) : 0;
  return (
    <article
      className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line/80 bg-white shadow-card transition-[transform,box-shadow,border-color] duration-300 ease-out hover:-translate-y-1.5 hover:border-primary/30 hover:shadow-card-hover motion-safe:animate-fade-up"
      style={{ animationDelay: `${Math.min(index, 7) * 70}ms` }}
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-surface">
        {course.thumbnail_url ? (
          <img src={course.thumbnail_url} alt="" loading={index < 5 ? 'eager' : 'lazy'} decoding="async" width="640" height="360"
            className="size-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06]" />
        ) : (
          <div className="grid size-full place-items-center text-white" style={{ background: `linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 45%, #08264D))` }}>
            <Icon name={course.category?.icon} className="size-10 opacity-80" />
          </div>
        )}
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent opacity-0 transition-all duration-700 ease-out group-hover:left-[120%] group-hover:opacity-100" />
        {off > 0 && <span className="absolute top-2 left-2 rounded-full bg-coral px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white shadow-md">{off}% OFF</span>}
      </div>
      <div className="flex flex-1 flex-col p-3">
        {course.category?.name && (
          <span className="flex min-w-0 items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase" style={{ color: `color-mix(in srgb, ${color} 72%, #08264D)` }}>
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
            <span className="truncate">{course.category.name}</span>
          </span>
        )}
        <h3 className="mt-1 line-clamp-2 text-[14px] leading-snug font-bold text-navy">
          {/* Stretched link: the whole tile opens the course */}
          <Link to={url} className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-primary">{course.title}</Link>
        </h3>
        {course.duration && <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-muted"><Icon name="clock" className="size-3" />{course.duration}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2.5">
          <span className="min-w-0">
            {course.fee_on_request ? (
              <span className="font-display text-[13px] font-extrabold text-navy/80">Fee on request</span>
            ) : course.is_free ? (
              <span className="font-display text-[15px] font-extrabold text-emerald-600">Free</span>
            ) : (
              <span className="flex flex-wrap items-baseline gap-x-1.5">
                <span className="font-display text-[15px] font-extrabold text-navy">{formatPrice(course.price)}</span>
                {course.original_price > course.price && <s className="text-[11px] text-muted">{formatPrice(course.original_price)}</s>}
              </span>
            )}
            {course.offer_ends_at && <span className="block text-[10px] font-semibold text-coral">Till {formatOfferDate(course.offer_ends_at)}</span>}
          </span>
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary transition-all duration-300 group-hover:bg-primary group-hover:text-white group-hover:shadow-[0_6px_16px_-6px_rgb(11_99_246/0.8)]">
            <Icon name="arrowRight" className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </article>
  );
}

function TileSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white" aria-hidden="true">
      <Skeleton className="aspect-[16/9]" rounded="rounded-none" />
      <div className="space-y-2 p-3">
        <Skeleton className="h-2.5 w-1/3" />
        <Skeleton className="h-3.5 w-4/5" />
        <Skeleton className="h-3 w-1/4" />
        <div className="flex items-center justify-between pt-1"><Skeleton className="h-4 w-16" /><Skeleton className="size-8" rounded="rounded-full" /></div>
      </div>
    </div>
  );
}
