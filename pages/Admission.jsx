import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../js/api.js';
import { Alert, Icon, PageHeader, useRouteSeo, useSite } from '../js/components.jsx';

// /admission - one simple admission form for every course (no course choice). Submissions are saved as
// leads with source "admission_form" (api/enquiries.php) and listed in admin → Leads → Admission Forms.

const MOBILE_RE = /^(?:\+?91|0)?[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const QUALIFICATIONS = ['10th pass', '12th pass', 'Pursuing graduation', 'Graduate', 'Post graduate', 'Other']; // = ENQUIRY_QUALIFICATIONS
const GENDERS = [['male', 'Male'], ['female', 'Female'], ['other', 'Other']];
const BATCHES = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['any', 'Any time']];
const CONSENT = 'I agree to be contacted by Laxyam Academy by phone call, WhatsApp, SMS and email about my admission. I can opt out at any time.';
const EMPTY = {
  name: '', guardian_name: '', phone: '', sameWhatsapp: true, whatsapp: '', email: '', dob: '', gender: '',
  qualification: '', address: '', batch: '', message: '', consent: false, website: '',
};

// Fields in page order: the first one with an error gets the focus
const ORDER = ['name', 'guardian_name', 'phone', 'whatsapp', 'email', 'dob', 'qualification', 'gender', 'address', 'message', 'consent'];
const REQUIRED = new Set(['name', 'guardian_name', 'phone', 'whatsapp', 'email', 'dob', 'qualification', 'address', 'consent']);

const national = (n) => n.replace(/[\s()-]/g, '').replace(/^(?:\+?91|0)(?=[6-9]\d{9}$)/, '');
// Local calendar date (not UTC, which is still "yesterday" before 05:30 in India)
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yearsAgo = (y, plusDays = 0) => { const d = new Date(); d.setFullYear(d.getFullYear() - y); d.setDate(d.getDate() + plusDays); return isoDate(d); };

export default function Admission() {
  useRouteSeo();
  const { data } = useSite();
  const site = data?.site || {};
  const location = useLocation();
  const [v, setV] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ status: 'idle', message: '', reference: '' });
  // Same rule as the server: age 12 to 60 (born after the day 61 years ago, and at least 12 years ago)
  const dobRange = useMemo(() => ({ min: yearsAgo(61, 1), max: yearsAgo(12) }), []);
  const doneRef = useRef(null);

  // After a successful submit: bring the confirmation (and its reference number) into view and focus it
  useEffect(() => {
    if (state.status !== 'ok' || !doneRef.current) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    doneRef.current.focus({ preventScroll: true });
    doneRef.current.closest('.card')?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }, [state.status]);

  const set = (f) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setV((s) => ({ ...s, [f]: value }));
    if (errors[f]) setErrors((x) => ({ ...x, [f]: undefined }));
  };

  const check = () => {
    const e = {};
    if (v.name.trim().length < 2) e.name = "Please enter the student's full name.";
    if (v.guardian_name.trim().length < 2) e.guardian_name = "Please enter your father's / guardian's name.";
    const mobile = national(v.phone);
    if (!mobile) e.phone = 'Please enter your mobile number.';
    else if (!MOBILE_RE.test(mobile)) e.phone = 'Enter a valid 10-digit mobile number.';
    if (!v.sameWhatsapp) {
      const wa = national(v.whatsapp);
      if (!wa) e.whatsapp = 'Please enter your WhatsApp number (or tick “Same as mobile”).';
      else if (!MOBILE_RE.test(wa)) e.whatsapp = 'Enter a valid 10-digit WhatsApp number.';
    }
    if (!v.email.trim()) e.email = 'Please enter your email address.';
    else if (!EMAIL_RE.test(v.email.trim())) e.email = 'Enter a valid email address.';
    if (!v.dob) e.dob = 'Please enter your date of birth.';
    else if (v.dob > dobRange.max || v.dob < dobRange.min) e.dob = 'Please check the date of birth.';
    if (!v.gender) e.gender = 'Please choose your gender.';
    if (!v.qualification) e.qualification = 'Please choose your qualification.';
    if (v.address.trim().length < 5) e.address = 'Please enter your address / area.';
    if (!v.consent) e.consent = 'Please tick the box so our admission team can contact you.';
    return e;
  };

  // Render the error messages first, then focus the first invalid field (in page order) so its error is read out
  const showErrors = (found) => {
    flushSync(() => setErrors(found));
    const first = ORDER.find((f) => found[f]) || Object.keys(found)[0];
    if (first) document.getElementById(`adm-${first}`)?.focus();
    return !!first;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (showErrors(check())) return;
    setState({ status: 'busy', message: '', reference: '' });
    const mobile = national(v.phone);
    const whatsapp = v.sameWhatsapp ? mobile : national(v.whatsapp);
    try {
      const res = await api.post('enquiries.php', {
        source: 'admission_form',
        name: v.name.trim(),
        guardian_name: v.guardian_name.trim(),
        phone: '+91' + mobile,
        whatsapp: '+91' + whatsapp,
        email: v.email.trim() || undefined,
        dob: v.dob,
        gender: v.gender,
        qualification: v.qualification,
        address: v.address.trim(),
        batch: v.batch || undefined,
        message: v.message.trim() || undefined,
        consent: true,
        page_url: (location.pathname + location.search).slice(0, 250),
        website: v.website,
      });
      setState({ status: 'ok', message: res?.message || '', reference: res?.reference || '' });
    } catch (err) {
      setState({ status: 'error', message: err.message, reference: '' });
      showErrors({ ...(err.fields || {}) });
    }
  };

  const err = (f) => errors[f] && <p id={`adm-${f}-err`} className="mt-1 text-xs font-medium text-danger">{errors[f]}</p>;
  const aria = (f) => ({
    id: `adm-${f}`, name: f, 'aria-required': REQUIRED.has(f) || undefined,
    'aria-invalid': !!errors[f], 'aria-describedby': errors[f] ? `adm-${f}-err` : undefined,
  });
  // Native radio buttons styled as chips (arrow keys, one Tab stop, screen-reader friendly)
  const chip = (f, value, text, i, on, off) => (
    <label key={value} className="cursor-pointer">
      <input type="radio" name={f} value={value} checked={v[f] === value} onChange={set(f)} id={i === 0 ? `adm-${f}` : undefined}
        required={f === 'gender'} aria-invalid={!!errors[f]} aria-describedby={errors[f] ? `adm-${f}-err` : undefined} className="peer sr-only" />
      <span className={'block rounded-xl border px-3 py-2.5 text-center text-sm font-semibold transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 ' + (v[f] === value ? on : off)}>{text}</span>
    </label>
  );
  const req = <span className="text-danger" aria-hidden="true">*</span>;
  const busy = state.status === 'busy';
  const telHref = site.phone ? 'tel:' + site.phone.replace(/[^\d+]/g, '') : null;

  return (
    <>
      <PageHeader
        crumbs={[{ to: '/', label: 'Home' }, { label: 'Admission' }]}
        eyebrow={<><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-75" /><span className="relative inline-flex size-2 rounded-full bg-emerald-500" /></span>Admission open</>}
        title="Admission"
        highlight="Form"
        subtitle="Fill this one-page form in 2 minutes. Our admission team will call you to help you choose the right course and batch."
      >
        <ul className="mt-6 flex flex-wrap gap-2 text-[13px] font-semibold text-navy">
          {[['shield', 'ISO 9001:2015 Certified'], ['building', 'Classroom coaching in Badarpur'], ['languages', 'Hindi + English'], ['headset', 'Free counselling']].map(([icon, text]) => (
            <li key={text} className="flex items-center gap-1.5 rounded-full border border-line bg-white/85 px-3 py-1.5 shadow-sm backdrop-blur">
              <Icon name={icon} className="size-4 text-primary" />{text}
            </li>
          ))}
        </ul>
      </PageHeader>

      <section className="container-x grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:py-12">
        {/* Personal data: masked in session recordings */}
        <div className="min-w-0" data-clarity-mask="True">
          {/* Always mounted, so screen readers announce the confirmation when it is filled in */}
          <p className="sr-only" role="status" aria-live="polite">
            {state.status === 'ok' ? `Admission form received.${state.reference ? ` Reference ${state.reference}.` : ''} ${state.message}` : ''}
          </p>
          {state.status === 'ok' ? (
            <div className="card overflow-hidden">
              <div className="h-1.5 bg-gradient-to-r from-emerald-500 via-teal to-primary" />
              <div className="px-6 py-10 text-center sm:px-10">
                <span className="mx-auto grid size-20 animate-pop place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/60">
                  <Icon name="checkCircle" className="size-11" />
                </span>
                <h2 ref={doneRef} tabIndex={-1} className="mt-5 font-display text-2xl font-extrabold text-navy outline-none sm:text-3xl">Admission form received</h2>
                {state.reference && (
                  <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-primary-soft px-4 py-1.5 text-sm font-bold text-primary">
                    <Icon name="clipboard" className="size-4" />Reference: {state.reference}
                  </p>
                )}
                <p className="mx-auto mt-4 max-w-md text-muted">{state.message || 'Our admission team will call you shortly.'} {site.office_hours ? `(${site.office_hours})` : ''}</p>
                <div className="mt-7 flex flex-wrap justify-center gap-3">
                  {site.whatsapp && (
                    <a href={`https://wa.me/${site.whatsapp}?text=${encodeURIComponent(`Hello Laxyam Academy, I have filled the admission form${state.reference ? ` (${state.reference})` : ''}. My name is ${v.name.trim()}.`)}`}
                      target="_blank" rel="noopener noreferrer" className="btn-whatsapp"><Icon name="whatsapp" className="size-4" />Chat on WhatsApp</a>
                  )}
                  {telHref && <a href={telHref} className="btn-light"><Icon name="phone" className="size-4" />Call {site.phone}</a>}
                </div>
                <Link to="/courses" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">See our courses <Icon name="arrowRight" className="size-4" /></Link>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="card overflow-hidden">
              <div className="h-1.5 bg-gradient-to-r from-primary via-violet to-gold" />
              <div className="flex items-start gap-3 border-b border-line px-5 py-4 sm:px-7">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"><Icon name="clipboard" className="size-5" /></span>
                <div>
                  <h2 className="font-display text-lg font-extrabold text-navy sm:text-xl">Student details</h2>
                  <p className="text-sm text-muted">Fields marked <span className="text-danger">*</span> are required.</p>
                </div>
              </div>

              <div className="space-y-5 px-5 py-6 sm:px-7">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="adm-name" className="label">Student’s full name {req}</label>
                    <input {...aria('name')} type="text" autoComplete="name" maxLength={120} value={v.name} onChange={set('name')} placeholder="As in your documents" className="input" />
                    {err('name')}
                  </div>
                  <div>
                    <label htmlFor="adm-guardian_name" className="label">Father’s / Guardian’s name {req}</label>
                    <input {...aria('guardian_name')} type="text" autoComplete="off" maxLength={120} value={v.guardian_name} onChange={set('guardian_name')} placeholder="Father’s / guardian’s name" className="input" />
                    {err('guardian_name')}
                  </div>
                  <div>
                    <label htmlFor="adm-phone" className="label">Mobile number {req}</label>
                    <div className="flex">
                      <span className="flex items-center rounded-l-xl border border-r-0 border-line bg-surface px-3 text-sm font-semibold text-muted">+91</span>
                      <input {...aria('phone')} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={16} value={v.phone} onChange={set('phone')} placeholder="10-digit mobile" className="input min-w-0 rounded-l-none!" />
                    </div>
                    {err('phone')}
                    <label htmlFor="adm-sameWhatsapp" className="mt-2 flex cursor-pointer items-center gap-2 text-[13px] font-medium text-ink">
                      <input {...aria('sameWhatsapp')} type="checkbox" checked={v.sameWhatsapp} onChange={set('sameWhatsapp')} className="size-4 shrink-0 rounded border-line accent-primary" />
                      <Icon name="whatsapp" className="size-4 text-[#128C7E]" />Same number on WhatsApp
                    </label>
                  </div>
                  {v.sameWhatsapp ? (
                    <div>
                      <label htmlFor="adm-email" className="label">Email {req}</label>
                      <input {...aria('email')} type="email" inputMode="email" autoComplete="email" maxLength={160} value={v.email} onChange={set('email')} placeholder="you@example.com" className="input" />
                      {err('email')}
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="adm-whatsapp" className="label">WhatsApp number {req}</label>
                      <div className="flex">
                        <span className="flex items-center rounded-l-xl border border-r-0 border-line bg-surface px-3 text-sm font-semibold text-muted">+91</span>
                        <input {...aria('whatsapp')} type="tel" inputMode="numeric" autoComplete="off" maxLength={16} value={v.whatsapp} onChange={set('whatsapp')} placeholder="10-digit WhatsApp number" className="input min-w-0 rounded-l-none!" />
                      </div>
                      {err('whatsapp')}
                    </div>
                  )}
                  {!v.sameWhatsapp && (
                    <div>
                      <label htmlFor="adm-email" className="label">Email {req}</label>
                      <input {...aria('email')} type="email" inputMode="email" autoComplete="email" maxLength={160} value={v.email} onChange={set('email')} placeholder="you@example.com" className="input" />
                      {err('email')}
                    </div>
                  )}
                  <div>
                    <label htmlFor="adm-dob" className="label">Date of birth {req}</label>
                    <input {...aria('dob')} type="date" min={dobRange.min} max={dobRange.max} value={v.dob} onChange={set('dob')} className="input" />
                    {err('dob')}
                  </div>
                  <div>
                    <label htmlFor="adm-qualification" className="label">Highest qualification {req}</label>
                    <select {...aria('qualification')} value={v.qualification} onChange={set('qualification')} className="input">
                      <option value="">Select qualification</option>
                      {QUALIFICATIONS.map((q) => <option key={q} value={q}>{q}</option>)}
                    </select>
                    {err('qualification')}
                  </div>
                </div>

                <fieldset>
                  <legend className="label">Gender {req}</legend>
                  <div className="grid grid-cols-3 gap-2 sm:max-w-md">
                    {GENDERS.map(([value, text], i) => chip('gender', value, text, i,
                      'border-primary bg-primary text-white shadow-[0_8px_18px_-10px_rgb(11_99_246/0.8)]', 'border-line bg-white text-ink hover:border-primary hover:text-primary'))}
                  </div>
                  {err('gender')}
                </fieldset>

                <div>
                  <label htmlFor="adm-address" className="label">Address / area {req}</label>
                  <textarea {...aria('address')} rows={2} maxLength={300} value={v.address} onChange={set('address')} placeholder="House no., street, area (e.g. Badarpur, Jaitpur, Sangam Vihar)" className="input resize-y" />
                  {err('address')}
                </div>

                <fieldset>
                  <legend className="label">Preferred batch timing <span className="font-normal text-muted">(optional)</span></legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {BATCHES.map(([value, text], i) => chip('batch', value, text, i,
                      'border-navy bg-navy text-white', 'border-line bg-white text-ink hover:border-primary hover:text-primary'))}
                  </div>
                </fieldset>

                <div>
                  <label htmlFor="adm-message" className="label">Anything you want to tell us? <span className="font-normal text-muted">(optional)</span></label>
                  <textarea {...aria('message')} rows={3} maxLength={1000} value={v.message} onChange={set('message')} placeholder="e.g. your target exam, the best time to call you, or any question" className="input resize-y" />
                  {err('message')}
                </div>

                {/* Honeypot: hidden from people, bots fill it in */}
                <input type="text" name="website" value={v.website} onChange={set('website')} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />

                <div className="rounded-xl bg-surface p-3.5">
                  <label htmlFor="adm-consent" className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed text-muted">
                    <input {...aria('consent')} type="checkbox" checked={v.consent} onChange={set('consent')} className="mt-0.5 size-4 shrink-0 rounded border-line accent-primary" />
                    <span>{CONSENT} <Link to="/privacy-policy" className="font-semibold text-primary underline-offset-2 hover:underline">Privacy Policy</Link></span>
                  </label>
                  {err('consent')}
                </div>

                {state.status === 'error' && !Object.keys(errors).some((k) => errors[k]) && <Alert type="error">{state.message}</Alert>}

                <button type="submit" disabled={busy} className="btn-primary btn-lg w-full sm:w-auto sm:min-w-64">
                  {busy
                    ? <><span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />Submitting…</>
                    : <><Icon name="send" className="size-[18px]" />Submit Admission Form</>}
                </button>
              </div>
            </form>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="card p-5">
            <h2 className="font-display text-base font-extrabold text-navy">Admission in 3 easy steps</h2>
            <ol className="mt-4 space-y-4">
              {[['clipboard', 'Fill this form', 'Takes about 2 minutes.'], ['phoneCall', 'We call you', `Our counsellor helps you pick the right course and batch${site.office_hours ? ` (${site.office_hours})` : ''}.`], ['graduationCap', 'Visit & join', 'Visit the centre, complete the documents and start your classes.']].map(([icon, title, text], i) => (
                <li key={title} className="flex gap-3">
                  <span className="relative grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                    <Icon name={icon} className="size-5" />
                    <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-gold text-[11px] font-extrabold text-navy">{i + 1}</span>
                  </span>
                  <span className="min-w-0"><span className="block font-semibold text-ink">{title}</span><span className="block text-sm text-muted">{text}</span></span>
                </li>
              ))}
            </ol>
          </div>

          <div className="relative overflow-hidden rounded-2xl bg-navy-mesh p-5 text-white">
            <div aria-hidden="true" className="dot-grid absolute inset-0 opacity-40" />
            <div className="relative">
              <h2 className="font-display text-base font-extrabold">Need help with admission?</h2>
              {site.address && <p className="mt-2 flex items-start gap-2 text-sm text-white/85"><Icon name="building" className="mt-0.5 size-4 shrink-0 text-gold" />{site.address}</p>}
              {site.office_hours && <p className="mt-1.5 flex items-center gap-2 text-sm text-white/85"><Icon name="clock" className="size-4 shrink-0 text-gold" />{site.office_hours}</p>}
              <div className="mt-4 grid grid-cols-2 gap-2">
                {telHref && <a href={telHref} className="btn-gold btn-sm"><Icon name="phone" className="size-4" />Call</a>}
                {site.whatsapp && <a href={`https://wa.me/${site.whatsapp}?text=${encodeURIComponent('Hello Laxyam Academy, I want to know about admission.')}`} target="_blank" rel="noopener noreferrer" className="btn-whatsapp btn-sm"><Icon name="whatsapp" className="size-4" />WhatsApp</a>}
              </div>
            </div>
          </div>
        </aside>
      </section>
    </>
  );
}
