'use strict';
// The daily reminder. A website cannot set an alarm, so a small free sender (reminder-sender/, on Cloudflare) wakes the phone
// once a day, and sw.js shows the message. The sender knows the notification address, the time, the time zone and the last day
// she practiced. The words of the message are written here and stay on the phone.
const reminder = (() => {
  const SENDER = (window.DEV && window.DEV.sender) || 'https://english-practice-reminder.deeprodraws.workers.dev';
  const PUBLIC = 'BB6EPQPDCH5DP3lk3wHydIOdoeif3heK2grxLjxJOT4SEC4YUCnuBjJyyYUiXBArDXhuhXAJlcpG6tQ6Rm6Epnk';
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const allowed = () => supported && Notification.permission === 'granted';
  const says = { busy: false, trouble: false };
  let finished = false, sending = false, again = false, lastText = null;

  const at = () => store.get('remindAt', 17 * 60);
  const time = () => { const m = at(), h = Math.floor(m / 60); return `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}`; };
  const on = () => store.get('remind', false) && allowed();
  const state = () => on() ? time() : 'Off';

  async function post(path, body) {
    const end = AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined;
    const reply = await fetch(SENDER + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, signal: end });
    if (!reply.ok) throw new Error('sender ' + reply.status);
  }
  async function address(make) {
    const w = await navigator.serviceWorker.ready, had = await w.pushManager.getSubscription();
    return had || (make ? w.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: PUBLIC }) : null);
  }
  /** Tells the sender what changed, if anything did. If there is no internet, the next opening tries again. */
  async function sync() {
    if (!on()) return false;
    if (sending) { again = true; return false; }
    sending = true; let ok = true;
    try {
      do {
        again = false;
        const sub = await address(true), days = store.days;
        const body = JSON.stringify({ endpoint: sub.endpoint, at: at(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, practiced: days.length ? days[days.length - 1] : null });
        if (body !== store.get('remindSent')) { await post('/save', body); store.set('remindSent', body); }
      } while (again && on());
    } catch (_) { ok = false; } finally { sending = false; }
    return ok;
  }

  /** Must start from a tap, because the phone asks her to allow it. */
  async function turnOn() {
    if (says.busy) return;
    says.busy = true; says.trouble = false; render();
    try {
      if (await Notification.requestPermission() === 'granted') {
        store.set('remind', true); store.set('remindSent', null);
        if (!await sync()) { store.set('remind', false); says.trouble = true; }
      }
    } catch (_) { says.trouble = true; }
    says.busy = false;
    if (S.page === 'Offer') S.page = on() ? 'Home' : 'Reminder';
    render();
  }
  async function turnOff() {
    store.set('remind', false); store.set('remindSent', null); says.trouble = false;
    try {
      const sub = await address(false); if (!sub) return;
      await sub.unsubscribe(); // from now on nothing can arrive, even if the sender cannot be told
      await post('/stop', JSON.stringify({ endpoint: sub.endpoint }));
    } catch (_) { }
  }
  /** Between 6 in the morning and 10 at night. */
  const canMove = by => at() + by >= 360 && at() + by <= 1320;
  function move(by) { if (canMove(by)) { store.set('remindAt', at() + by); sync(); } }

  /** Where she stopped, or else the next lesson she has not finished. */
  function text() {
    const lesson = S.place, g = store.grammarPlace, grammar = g && DATA.grammar.some(t => t.name === g.topic) ? g : null;
    const p = store.get('grammarLast', false) ? grammar || lesson : lesson || grammar;
    if (p) return `You stopped at ${p === grammar || (!p.pairs && p.part === 0) ? 'sentence' : p.pairs ? 'listening question' : 'word'} ${p.at + 1} of ${p.topic}.`;
    const i = DATA.topics.indexOf(S.topic), next = DATA.topics.slice(i).concat(DATA.topics.slice(0, i)).find(t => !store.done(t.name, 0) || !store.done(t.name, 1));
    if (next) return store.done(next.name, 0) ? `Next is part 2 of ${next.name}.` : `Your next lesson is ${next.name}.`;
    const more = DATA.grammar.find(t => !store.done('grammar-' + t.name, 0));
    return more ? `Your next grammar lesson is ${more.name}.` : 'A few minutes is enough.';
  }
  /** After every change on the screen: keeps the message and the sender up to date. */
  function changed() {
    if (!on()) return;
    const now = text();
    if (now !== lastText) { lastText = now; caches.open('english-practice-reminder').then(c => c.put('reminder-text', new Response(now))).catch(() => { lastText = null; }); }
    const sent = store.get('remindSent'), days = store.days;
    if (!sent || JSON.parse(sent).practiced !== (days.length ? days[days.length - 1] : null)) sync();
  }
  /** She opened the app, so the message in the phone's list is no longer needed. */
  async function opened() {
    if (!supported) return;
    try { const w = await navigator.serviceWorker.getRegistration(); if (w) (await w.getNotifications({ tag: 'reminder' })).forEach(n => n.close()); } catch (_) { }
    sync();
  }

  const home = () => act(() => S.home())();
  const offerScreen = () => screen([
    words('title', 'Do you want a daily reminder?', { top: 40 }),
    words('body', `The app can remind you to practice once a day, at about ${time()}. On days you already practiced, it does not.`, { top: 16 }),
    words('body', 'After you tap “Yes”, the phone asks too. Tap “Allow”.', { top: 16 }),
  ], says.busy ? [tap('Please wait', () => { }, { enabled: false })] : [tap('Yes', turnOn), tap('No', home, { look: 'second' })]);
  function reminderScreen() {
    const works = on(), blocked = Notification.permission === 'denied';
    return screen([
      words('title', 'Daily reminder', { top: 12 }), words('say', state(), { top: 18, bottom: 18 }),
      works ? [el('div', { class: 'pair' }, tap('Earlier', () => move(-30), { look: 'second', enabled: canMove(-30) }), tap('Later', () => move(30), { look: 'second', enabled: canMove(30) })),
        words('body', 'The phone reminds you at about this time. On days you already practiced, it does not.', { top: 18 })]
        : blocked ? words('body', 'The phone does not allow reminders from this app. To change this, hold your finger on the app\'s icon, tap “App info”, then “Notifications”, and turn them on.')
        : says.trouble ? words('body', 'The reminder could not be turned on. Check your Wi-Fi, then try again.')
        : words('body', 'The app does not remind you to practice.'),
    ], [says.busy ? tap('Please wait', () => { }, { enabled: false }) : works ? tap('Turn off', () => { turnOff(); }, { look: 'second' }) : !blocked && tap('Turn on', turnOn), tap('Back', home, { look: 'second' })]);
  }

  return { supported, state, changed, opened, text, offerScreen, reminderScreen,
    /** She finished a lesson part or a grammar lesson. */
    finished() { finished = true; },
    /** Whether to offer it now, on the way to the first screen. Only once ever, and never when the app is opened. */
    offer() {
      if (!finished || !supported || on() || Notification.permission !== 'default' || store.get('remindOffered', false)) return false;
      store.set('remindOffered', true); return true;
    } };
})();
