// Movement and short sounds. The app calls motion.before() just before it draws a screen again and motion.after() just after.
// Every drawing makes new elements, so this file compares the state before and after, and moves only what really changed.
// Nothing here changes a lesson, holds back a button or hides text. If it fails, the app goes on without movement.
const motion = (() => {
  const OUT = 'cubic-bezier(.23, 1, .32, 1)', MOVE = 'cubic-bezier(.77, 0, .175, 1)', POP = 'cubic-bezier(.34, 1.56, .64, 1)';
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = (e, frames, ms, more = {}) => e.animate(frames, { duration: ms, easing: OUT, fill: 'backwards', ...more });
  const fade = (e, ms = 160, delay = 0) => play(e, [{ opacity: 0 }, {}], ms, { delay });

  // ---------- Sounds, made here from plain tones ----------
  let sound = null, out = null, rest = null;
  /** A phone only allows sound after a tap, so this is made ready on the first one. */
  addEventListener('click', () => { if (!sound && window.AudioContext) { sound = new AudioContext(); sound.suspend(); } }, true);
  /** tones([[pitch, start in seconds, loudness, length], ...]) */
  function tones(list) {
    if (!sound) return;
    hush(); clearTimeout(rest); sound.resume().catch(() => { });
    const mine = out = sound.createGain(), t0 = sound.currentTime + .02; mine.connect(sound.destination);
    let end = 0;
    for (const [pitch, at, loud, long] of list) {
      const o = sound.createOscillator(), g = sound.createGain(), t = t0 + at; o.type = 'triangle'; o.frequency.value = pitch;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + long);
      o.connect(g).connect(mine); o.start(t); o.stop(t + long); end = Math.max(end, at + long);
    }
    rest = setTimeout(() => sound.suspend(), end * 1000 + 400);
  }
  /** Quiet at once: before the microphone listens and when a voice plays. */
  function hush() { if (out) { try { out.gain.setTargetAtTime(0, sound.currentTime, .01); } catch (_) { } out = null; } }
  const RIGHT = [[659, 0, .13, .22], [988, .09, .13, .4]], WRONG = [[330, 0, .1, .2], [277, .11, .1, .3]];
  const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];

  // ---------- What was tapped, and the voice playing ----------
  let last = null;
  addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button'); if (!b) return;
    const s = b.querySelector('span') || b; last = { label: b.textContent.trim(), rect: s.getBoundingClientRect(), size: parseFloat(getComputedStyle(s).fontSize), at: performance.now() };
  }, true);
  const buttons = () => [...document.querySelectorAll('#app .tap')], byLabel = l => buttons().find(b => b.textContent.trim() === l);
  let talking = false;
  /** The speaker sign moves for as long as a voice really plays. */
  function showTalking() {
    document.querySelectorAll('.talking').forEach(b => b.classList.remove('talking')); if (!talking) return;
    const sign = b => b && b.querySelector('svg') && !b.classList.contains('plain') ? b : null, b = (last && sign(byLabel(last.label))) || byLabel('Listen');
    if (b) b.classList.add('talking');
  }
  function follow(player) {
    player.addEventListener('playing', () => { talking = true; hush(); showTalking(); });
    for (const n of ['pause', 'ended', 'error', 'emptied']) player.addEventListener(n, () => { talking = false; showTalking(); });
  }

  // ---------- Pieces of movement ----------
  const layer = (name, css) => { const d = document.createElement('div'); d.className = 'over ' + name; d.setAttribute('aria-hidden', 'true'); Object.assign(d.style, css); document.body.append(d); return d; };
  const clear = () => document.querySelectorAll('.over').forEach(e => e.remove());

  /** Short bars, the same shape as the microphone wave, thrown out from the middle of an element. */
  function burst(e, count, delay = 0, reach = 60) {
    if (calm()) return;
    const r = e.getBoundingClientRect ? e.getBoundingClientRect() : e, colors = ['var(--good)', 'var(--blue)', 'var(--text)'], turn = Math.random() * 6.28;
    for (let i = 0; i < count; i++) {
      const a = turn + i / count * 6.28, far = reach * (.7 + Math.random() * .6), x = Math.cos(a), y = Math.sin(a), spin = `rotate(${a + 1.57}rad)`;
      const bar = layer('bit', { left: r.left + r.width / 2 - 3 + 'px', top: r.top + r.height / 2 - 9 + 'px', background: colors[i % 3] });
      play(bar, [{ transform: `translate(${x * 12}px, ${y * 12}px) ${spin} scaleY(.4)`, opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1, offset: .55 },
        { transform: `translate(${x * far}px, ${y * far}px) ${spin} scaleY(.5)`, opacity: 0 }], 680, { delay, fill: 'both' }).onfinish = () => bar.remove();
    }
  }
  /** The words she picked move from the button to their place in the sentence. */
  function fly(target) {
    if (!target) return;
    const box = target.getClientRects(), fresh = last && performance.now() - last.at < 400 && last.label === target.textContent.trim();
    if (calm()) return fade(target);
    if (!fresh || box.length !== 1) return play(target, [{ opacity: 0 }, {}], 220);
    const style = getComputedStyle(target), to = box[0], k = last.size / parseFloat(style.fontSize);
    const copy = layer('fly', { left: to.left + 'px', top: to.top + 'px', font: style.font, lineHeight: to.height + 'px', color: style.color }); copy.textContent = target.textContent;
    const dx = last.rect.left - to.left, dy = last.rect.top + last.rect.height / 2 - (to.top + to.height / 2 * k);
    play(target, [{ opacity: 0 }, { opacity: 0 }], 340);
    play(copy, [{ transform: `translate(${dx}px, ${dy}px) scale(${k})` }, { transform: 'none' }], 340, { easing: MOVE, fill: 'both' }).onfinish = () => {
      const r = copy.getBoundingClientRect(); copy.remove(); if (target.isConnected && target.classList.contains('say')) burst(r, 10, 0, 90);
    };
  }
  /** Azure heard every word: each word of the sentence turns green in turn. */
  function sweep(sentence) {
    const parts = [], walk = document.createTreeWalker(sentence, NodeFilter.SHOW_TEXT), texts = []; while (walk.nextNode()) texts.push(walk.currentNode);
    for (const t of texts) {
      const bits = t.data.split(/(\s+)/).map(b => { if (!b.trim()) return b; const s = document.createElement('span'); s.textContent = b; parts.push(s); return s; });
      t.replaceWith(...bits);
    }
    const gap = Math.min(60, 480 / parts.length), soft = calm();
    parts.forEach((s, i) => {
      // Punctuation stays joined to its word, so the sentence never breaks in a new place.
      const end = getComputedStyle(s).color, alone = s.nextSibling === null || /^\s/.test(s.nextSibling.textContent), first = s.previousSibling === null || /\s$/.test(s.previousSibling.textContent);
      play(s, [{ color: 'var(--text)' }, { color: 'var(--good)', offset: .5 }, { color: end }], 420, { delay: soft ? 0 : i * gap, easing: 'ease' });
      if (soft || !alone || !first || s.parentNode !== sentence) return;
      s.style.display = 'inline-block';
      play(s, [{ transform: 'none' }, { transform: 'translateY(-9px)', offset: .35, easing: 'cubic-bezier(.77, 0, .175, 1)' }, { transform: 'none' }], 380, { delay: i * gap });
    });
  }
  function shake(e, far = 7) {
    if (!e || calm()) return;
    play(e, [0, -far, far * .8, -far * .5, far * .25, 0].map(x => ({ transform: `translateX(${x}px)` })), 320, { easing: 'ease-out' });
  }
  /** A check mark: the circle appears, then the line is drawn. */
  function check(e, delay = 0) {
    if (!e) return;
    if (calm()) return fade(e, 200, delay);
    play(e, [{ transform: 'scale(.6)', opacity: 0 }, { opacity: 1, offset: .4 }, { transform: 'none' }], 340, { delay, easing: POP });
    const line = e.querySelector('.tick path'); if (line) play(line, [{ strokeDashoffset: 24 }, { strokeDashoffset: 0 }], 300, { delay: delay + 110 });
  }

  // ---------- Before and after each drawing ----------
  const depth = () => S.needsMic ? 2 : S.clip ? 4 : ['Home', 'Setup'].includes(S.page) ? 0 : 1;
  const look = () => ({ place: S.needsMic ? 'mic' : S.clip ? 'clip' + S.clip.sound : S.page === 'Home' ? 'Home' + S.tab : S.page, page: S.page, depth: depth(), at: S.at, step: S.step, result: S.result, wrong: S.wrongPicks.length });
  const blocks = root => [...root.querySelectorAll(':scope > .top > *, :scope > .buttons > *')].filter(e => !e.matches('.progress, .mic, .video, input'));
  const name = e => (e.classList.contains('tap') ? 'b:' : 'e:') + e.textContent.trim();
  let was = null, spots = new Map(), bar = null, seenDone = new Map(), eye = null;

  function before(root) { spots = new Map(); if (was) for (const e of blocks(root)) spots.set(name(e), e.getBoundingClientRect().top); }

  function after(root) {
    const old = was || {}, now = was = look(), moved = now.place !== old.place, next = !moved && now.at !== old.at, soft = calm();
    const same = !moved && !next, stepped = same && now.step !== old.step;
    const result = !moved && now.step === 'Result' && now.result && now.result !== old.result ? now.result.kind : null;
    if (moved || next || (same && (stepped || result))) clear();
    if (now.step === 'Hearing') hush();
    showTalking();

    // What is new comes in. What stays goes to its new place, so nothing jumps.
    let n = 0; const from = moved ? (now.depth < (old.depth || 0) ? -28 : old.place ? 28 : 0) : 28;
    for (const e of blocks(root)) {
      const text = e.textContent.trim(), stayed = same && spots.get(name(e));
      if (!moved && !text) continue;
      if (stayed !== undefined && stayed !== false) {
        const r = e.getBoundingClientRect().top, d = stayed - r;
        const pressed = e.classList.contains('tap') && last && last.label === text && performance.now() - last.at < 250;
        if (!soft && Math.abs(d) > 2) play(e, [{ transform: `translateY(${d}px)` }, { transform: 'none' }], 240);
        else if (!soft && pressed && !e.disabled) play(e, [{ transform: 'translateY(4px)' }, { transform: 'none' }], 180);
        continue;
      }
      if (same && e.matches('.say, .word')) continue;
      const button = !!e.closest('.buttons'), delay = Math.min(n++, 8) * 20;
      const target = e.hasAttribute('aria-live') && e.firstElementChild ? e.firstElementChild : e;
      if (soft) fade(target);
      else if (target.matches('.note') && same) play(target, [{ transform: 'translateY(16px) scale(.95)', opacity: 0 }, { opacity: 1, offset: .5 }, { transform: 'none' }], 320, { easing: POP });
      else play(target, [{ transform: button ? 'translateY(16px)' : same ? 'translateY(8px)' : `translateX(${from}px)`, opacity: 0 }, { transform: 'none' }], same ? 200 : 280, { delay });
    }

    progress(root, now, next, soft);
    const top = root.querySelector(':scope > .top'); if (!top) return;
    const say = top.querySelector('.say'), wrongPick = same && now.wrong > (old.wrong || 0);
    if (wrongPick) { shake(last && byLabel(last.label)); if (now.page === 'Grammar') tones(WRONG); } // elsewhere the voice says the word again at once
    if (stepped && old.step === 'Choose') { // the right one was picked
      if (now.page === 'Pairs') { fly(say); tones(RIGHT); }
      if (now.page === 'Louder') { fly(top.querySelector('.word .loud')); tones(RIGHT); }
      if (now.page === 'Grammar') fly(top.querySelector('.say .good')); // the voice says the sentence at once
    }
    if (result === 'Correct') {
      const mark = top.querySelector('.note .mark'); check(mark, 80); if (mark) burst(mark, 8, 180, 46);
      if (say) sweep(say); else if (!soft && top.querySelector('.word')) play(top.querySelector('.word'), [{ transform: 'none' }, { transform: 'translateY(-9px)', offset: .35 }, { transform: 'none' }], 380);
      tones(RIGHT);
    } else if (['Fix', 'Missing', 'Slipped'].includes(result)) {
      const word = top.querySelector('.say .underlined'); if (word) play(word, [{ color: 'var(--text)', textDecorationColor: 'transparent' }, {}], 400, { easing: 'ease' });
      shake(say || top.querySelector('.word'), 5); tones(WRONG);
    }
    if (moved && now.place.endsWith('End')) finish(top, soft);
    if (now.place === 'HomeSpeaking') home(top);
  }

  function progress(root, now, next, soft) {
    const inner = root.querySelector('.progress .bar > div'); if (!inner) { bar = null; return; }
    const to = Number(inner.dataset.part), run = now.page + root.querySelector('.progress > .body').textContent.split(' of ')[1], from = bar && bar.run === run ? bar.to : to;
    if (from !== to && !soft) {
      const at = p => `translateX(${(p - 1) * 100}%)`;
      play(inner, [{ transform: at(from) }, { transform: at(to) }], 600);
      if (to > from) play(inner, [{ filter: 'brightness(1.45)' }, { filter: 'none' }], 700, { easing: 'ease' });
    }
    if (next && bar) { const count = root.querySelector('.progress > .body'); soft ? fade(count) : play(count, [{ transform: 'translateY(10px)', opacity: 0 }, { transform: 'none' }], 220); }
    bar = { run, to };
  }

  /** The end of a lesson: one circle for each sentence, and a check, a note and a few bars for each one she really said right. */
  function finish(top, soft) {
    const title = top.querySelector('.title'), good = [...top.querySelectorAll('.marks .on')];
    if (title && !soft) play(title, [{ transform: 'scale(.8)', opacity: 0 }, { opacity: 1, offset: .4 }, { transform: 'none' }], 460, { easing: POP });
    if (!good.length) return;
    const gap = 110, start = 260;
    good.forEach((c, i) => { check(c, soft ? 0 : start + i * gap); burst(c, 6, start + i * gap + 90, 76); });
    const list = good.map((_, i) => [SCALE[Math.min(i, 9)], (start + i * gap) / 1000, .09, .22]), end = (start + good.length * gap + 60) / 1000;
    tones(list.concat([[523, end, .08, .9], [659, end, .08, .9], [784, end, .08, .9], [1047, end + .02, .06, 1]]));
  }

  /** On the first screen: a part that was finished since she last saw it, and today's check, once a day, when it is in view. */
  function home(top) {
    top.querySelectorAll('.row').forEach((r, i) => {
      const key = S.topic.name + i, done = r.querySelector('.done'); if (done && seenDone.get(key) === false) check(done, 200); seenDone.set(key, !!done);
    });
    if (eye) eye.disconnect(); eye = null;
    const day = top.querySelector('.day.on[data-today]'); if (!day || store.get('dayShown') === today()) return;
    eye = new IntersectionObserver(seen => {
      if (!seen.some(s => s.isIntersecting)) return;
      eye.disconnect(); eye = null; store.set('dayShown', today()); check(day, 150); burst(day, 10, 300, 48);
    }, { threshold: .9 });
    eye.observe(day);
  }

  const safe = f => (...a) => { try { return f(...a); } catch (e) { console.warn('motion', e); } };
  return { before: safe(before), after: safe(after), follow: safe(follow) };
})();
