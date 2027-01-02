'use strict';
// English Practice as a website. The same lessons, steps and wording as the Android app it replaces.

const REGION = 'eastus', RATE = 16000;
const DEV = window.DEV || null; // only on this computer, for testing: a key, and a sound file in place of the microphone

// ---------- What the phone remembers ----------
const store = {
  get(name, or = null) { try { const v = localStorage.getItem('ep.' + name); return v === null ? or : JSON.parse(v); } catch (_) { return or; } },
  set(name, value) { try { if (value === null) localStorage.removeItem('ep.' + name); else localStorage.setItem('ep.' + name, JSON.stringify(value)); } catch (_) { } },
  get key() { return this.get('key'); }, set key(v) { this.set('key', v); },
  get days() { return this.get('days', []); },
  practiced() { const d = this.days; if (!d.includes(today())) this.set('days', d.concat(today())); },
  get topic() { return this.get('topic'); }, set topic(v) { this.set('topic', v); },
  // Which parts of a lesson she has finished, on any day.
  done(topic, part) { return `${part}-${topic}` in this.get('done', {}); },
  finish(topic, part) { const d = this.get('done', {}); d[`${part}-${topic}`] = today(); this.set('done', d); },
  // Where she stopped in the middle of a part, or null. Grammar has its own, so stopping one does not lose the other.
  get place() { return this.get('place'); }, set place(v) { this.set('place', v); if (v) this.set('grammarLast', false); },
  get grammarPlace() { return this.get('grammarPlace'); }, set grammarPlace(v) { this.set('grammarPlace', v); if (v) this.set('grammarLast', true); },
  // The free plan checks 5 hours of speech a month. The app stops itself at 4.5.
  get full() { return this.get('seconds-' + today().slice(0, 7), 0) > 4.5 * 3600; },
  used(seconds) { const m = 'seconds-' + today().slice(0, 7); this.set(m, this.get(m, 0) + seconds); },
};
const pad = n => String(n).padStart(2, '0');
const dayOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dayOf(new Date());
/** Days in a row ending today, or yesterday if today isn't done yet. */
function daysInARow(days, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); let n = 0;
  if (!days.includes(dayOf(d))) d.setDate(d.getDate() - 1);
  while (days.includes(dayOf(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/** What happened in ordinary practice. Nothing here is a test, and no sound is kept. */
const counts = {
  root: Object.assign({ right: {}, sounds: {}, missed: {} }, store.get('counts', {})),
  save() { store.set('counts', this.root); },
  fix(sound, word) {
    const s = this.root.sounds[sound] || (this.root.sounds[sound] = { words: [], fixes: 0, clean: [] });
    s.fixes++; s.clean = [];
    if (!s.words.includes(word.toLowerCase())) s.words.push(word.toLowerCase());
    this.save();
  },
  right(text) {
    this.root.right[text] = (this.root.right[text] || 0) + 1;
    for (const sound in this.root.sounds) if (this.hasFixed(sound, text)) this.root.sounds[sound].clean.push(today());
    this.save();
  },
  /** How many times she said a sentence correctly. */
  get said() { return Object.values(this.root.right).reduce((a, b) => a + b, 0); },
  /** Needed a fix at least twice, and since the last fix the same words went well three times, on two days or more. */
  isCleared(sound) { const s = this.root.sounds[sound]; return s.fixes >= 2 && s.clean.length >= 3 && new Set(s.clean).size >= 2; },
  get cleared() { return Object.keys(this.root.sounds).filter(s => this.isCleared(s)); },
  /** The sound that needed the most fixes and still needs them. Null until there were three. */
  get hardest() {
    let best = null;
    for (const s in this.root.sounds) if (!this.isCleared(s) && this.root.sounds[s].fixes >= 3 && (!best || this.root.sounds[s].fixes > this.root.sounds[best].fixes)) best = s;
    return best;
  },
  hasFixed(sound, text) { const s = this.root.sounds[sound]; return !!s && s.words.some(w => wordsIn(text).includes(w)); },
  miss(text, word) { this.root.missed[text] = { word, left: 3 }; this.save(); },
  gotIt(text) { delete this.root.missed[text]; this.save(); },
  /** It came back once more without a clear answer. */
  cameBack(text) { const m = this.root.missed[text]; if (m) { if (--m.left <= 0) delete this.root.missed[text]; this.save(); } },
  /** The word she missed in this sentence, if it should come back. */
  missedIn(text) { const m = this.root.missed[text]; return m ? m.word : null; },
};

// ---------- Lessons ----------
for (const t of DATA.topics) for (const w of t.words) w.text = w.parts.join('');
for (const t of DATA.grammar) for (const p of t.points) {
  p.text = p.before + p.right + p.after; p.wrongText = p.before + p.wrong + p.after;
  // The right answer is first for some sentences and second for others, always the same for one sentence.
  p.choices = [...p.text].reduce((n, c) => n + c.charCodeAt(0), 0) % 2 === 0 ? [p.right, p.wrong] : [p.wrong, p.right];
}
const allLines = DATA.topics.flatMap(t => t.lines), allWords = DATA.topics.flatMap(t => t.words), allPoints = DATA.grammar.flatMap(t => t.points);
const distinct = list => [...new Set(list)];
const pick = list => list[Math.floor(Math.random() * list.length)];
const QUESTIONS = 3, GRAMMAR = 2;
/** One question of the listening step: which of the two words is played, and in which voice. */
function question(pair) {
  const answer = Math.floor(Math.random() * 2), voice = pick(DATA.voices);
  const audio = w => `p-${w.toLowerCase()}-${voice}`;
  return { words: pair, answer, audio: audio(pair[answer]), both: pair.map(w => [w, audio(w)]) };
}
/** Whether telling these two words apart is about this sound: a different first letter, or the same one and "i" against "ee". */
function trains(pair, sound) {
  const [a, b] = pair.map(w => w.toLowerCase()).map(w => w.startsWith('sh') ? 'sh' : w[0]);
  return a === b ? sound === 'i' || sound === 'ee' : sound === a || sound === b;
}
/** A guess from the spelling, used only to choose an extra sentence. */
const spelled = (sound, text) => ['v', 'f', 'z', 's', 'sh'].includes(sound) && new RegExp('\\b(?!of\\b)\\w*' + sound + (sound === 's' ? '(?!h)' : ''), 'i').test(text);

// ---------- Sound ----------
const voice = {
  player: new Audio(), files: new Map(), turn: 0,
  async play(name) {
    const mine = ++this.turn; this.player.pause();
    try {
      // Fetched whole, so a saved copy also plays with no internet.
      if (!this.files.has(name)) this.files.set(name, URL.createObjectURL(name.startsWith('tts:') ? await spoken(name) : await (await fetch(`audio/${name}.mp3`)).blob()));
      if (mine !== this.turn) return;
      this.player.src = this.files.get(name); await this.player.play();
      // Answers true when the voice has finished, and false when something else stopped it first.
      return await new Promise(done => {
        const end = ok => { this.player.removeEventListener('ended', ended); clearInterval(watch); done(ok); };
        const ended = () => end(mine === this.turn), watch = setInterval(() => { if (mine !== this.turn) end(false); }, 100);
        this.player.addEventListener('ended', ended);
      });
    } catch (_) { return false; }
  },
  stop() { this.turn++; this.player.pause(); },
};

function loudness(pcm, from, to) { let sum = 0; for (let i = from; i < to; i++) sum += pcm[i] * pcm[i]; return to > from ? Math.sqrt(sum / (to - from)) : 0; }

/** Decides when she has started and finished speaking. Fed 50 ms at a time. */
class Ear {
  constructor() { this.levels = []; this.heard = false; this.first = -1; this.last = -1; }
  /** Returns true when the recording should stop. */
  hear(level) {
    this.levels.push(level);
    // The quiet level of the room is worked out again each time, so it doesn't matter if she speaks at once.
    const room = this.levels.slice().sort((a, b) => a - b)[Math.floor(this.levels.length / 10)];
    const line = Math.max(room * 3, 180);
    let run = 0; this.first = -1; this.last = -1; this.heard = false;
    this.levels.forEach((l, i) => { if (l > line) { run++; if (run >= 3 && !this.heard) { this.heard = true; this.first = i - 2; } this.last = i; } else run = 0; });
    return this.heard ? this.levels.length - 1 - this.last >= Ear.QUIET || this.levels.length >= Ear.LONGEST : this.levels.length >= Ear.WAIT;
  }
  /** The pieces from just before she started to just after she stopped. The margin keeps soft sounds such as "f" and "s". */
  speaking() { return this.heard ? [Math.max(0, this.first - Ear.MARGIN), Math.min(this.levels.length - 1, this.last + Ear.MARGIN)] : [0, this.levels.length - 1]; }
}
Ear.MARGIN = 8; Ear.QUIET = 28; Ear.WAIT = 140; Ear.LONGEST = 240; // 1.4 s, 7 s, 12 s
const STEP = RATE / 20;
/** Only the part where she speaks, without the quiet or noise before and after. */
function speaking(pcm, ear) { const [a, b] = ear.speaking(); return pcm.slice(a * STEP, Math.min(pcm.length, (b + 1) * STEP)); }

/** Records until she stops speaking. finish() ends it early. Nothing is kept after the check. */
const mic = {
  ended: false, stop: null,
  finish() { this.ended = true; },
  cancel() { if (this.stop) this.stop(); },
  async allowed() { try { return (await navigator.permissions.query({ name: 'microphone' })).state; } catch (_) { return 'prompt'; } },
  async record(level) {
    this.ended = false;
    if (DEV && DEV.wav) return this.fromFile(DEV.wav, level);
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    let ctx;
    try {
      try { ctx = new AudioContext({ sampleRate: RATE }); } catch (_) { ctx = new AudioContext(); }
      await ctx.audioWorklet.addModule('tap.js');
      await ctx.resume();
    } catch (e) { stream.getTracks().forEach(t => t.stop()); if (ctx) ctx.close(); throw e; }
    const from = ctx.createMediaStreamSource(stream), tap = new AudioWorkletNode(ctx, 'tap'), mute = ctx.createGain();
    mute.gain.value = 0; from.connect(tap); tap.connect(mute); mute.connect(ctx.destination);
    return new Promise((resolve, reject) => {
      const ear = new Ear(), all = new Int16Array(STEP * (Ear.LONGEST + 2)); let n = 0, over = false;
      const ratio = ctx.sampleRate / RATE; let at = 0, waiting = new Float32Array(0); // for a phone that will not record at 16000
      const close = () => { over = true; this.stop = null; tap.port.onmessage = null; stream.getTracks().forEach(t => t.stop()); ctx.close(); };
      this.stop = () => { close(); reject(new Error('stopped')); };
      stream.getTracks()[0].onended = () => { if (!over) { close(); reject(new Error('microphone stopped')); } };
      tap.port.onmessage = e => {
        if (over) return;
        const got = new Float32Array(waiting.length + e.data.length); got.set(waiting); got.set(e.data, waiting.length);
        const fresh = [];
        while (at + 1 < got.length) { const i = Math.floor(at), f = at - i; fresh.push(got[i] * (1 - f) + got[i + 1] * f); at += ratio; }
        const kept = Math.floor(at); waiting = got.slice(kept); at -= kept;
        for (const s of fresh) {
          all[n++] = Math.max(-32768, Math.min(32767, Math.round(s * 32768)));
          if (n % STEP) continue;
          const loud = loudness(all, n - STEP, n);
          level(Math.min(1, loud / 3000));
          if (ear.hear(loud) || this.ended || n + STEP > all.length) { close(); resolve({ pcm: speaking(all.slice(0, n), ear), heard: ear.heard }); return; }
        }
      };
    });
  },
  /** Testing on this computer only: a sound file stands in for the microphone. */
  async fromFile(url, level) {
    const bytes = new DataView(await (await fetch(url)).arrayBuffer());
    const pcm = new Int16Array((bytes.byteLength - 44) >> 1); for (let i = 0; i < pcm.length; i++) pcm[i] = bytes.getInt16(44 + i * 2, true);
    const ear = new Ear(); let live = true, stopped = false; this.stop = () => { stopped = true; };
    for (let i = 0; i < Math.floor(pcm.length / STEP) && live; i++) {
      const loud = loudness(pcm, i * STEP, (i + 1) * STEP);
      await new Promise(r => setTimeout(r, 15)); level(Math.min(1, loud / 3000));
      if (stopped) throw new Error('stopped');
      if (ear.hear(loud) || this.ended) live = false;
    }
    this.stop = null;
    return { pcm: speaking(pcm.slice(0, ear.levels.length * STEP), ear), heard: ear.heard };
  },
};

function wav(pcm) {
  const b = new DataView(new ArrayBuffer(44 + pcm.length * 2)); const put = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); b.setUint32(4, 36 + pcm.length * 2, true); put(8, 'WAVEfmt '); b.setUint32(16, 16, true);
  b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, RATE, true); b.setUint32(28, RATE * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true);
  put(36, 'data'); b.setUint32(40, pcm.length * 2, true); pcm.forEach((s, i) => b.setInt16(44 + i * 2, s, true));
  return b.buffer;
}

// ---------- Azure: sends her recording to the free plan to be checked ----------
/** Finds the key in whatever was pasted, even a whole line such as AZURE_SPEECH_KEY=… */
/** A sentence that has no recorded voice, such as her own sentence after a correction, made by Azure when it is needed. name is tts:slow:TEXT or tts::TEXT. */
async function spoken(name) {
  const slow = name.startsWith('tts:slow:'), text = name.slice(name.indexOf(':', 4) + 1).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const r = await post(`https://${REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, store.key,
    `<speak version='1.0' xml:lang='en-US'><voice name='en-US-JennyNeural'><prosody rate='${slow ? '-42%' : '-8%'}'>${text}</prosody></voice></speak>`,
    { 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3' });
  if (!r.ok) throw new Error('no voice');
  return r.blob();
}
/** Asks Claude whether her English sentence says the same as the Bangla, and how to correct it. Null when Claude cannot be reached. */
const COACH = (DEV && DEV.sender) || 'https://english-practice-reminder.deeprodraws.workers.dev';
async function coach(turn, heard) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25000);
  try {
    const r = await fetch(COACH + '/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: stop.signal,
      body: JSON.stringify({ other: turn.other, bangla: turn.bn, answers: turn.answers, heard: heard.slice(0, 300) }) });
    if (!r.ok) return null;
    const c = await r.json();
    return ['right', 'fix', 'different'].includes(c.verdict) && typeof c.say === 'string' && c.say.trim() ? { verdict: c.verdict, say: c.say.trim(), why: typeof c.why === 'string' ? c.why : '' } : null;
  } catch (_) { return null; } finally { clearTimeout(timer); }
}
const findKey = pasted => (pasted.match(/(?<![A-Za-z0-9])([A-Za-z0-9]{84}|[a-fA-F0-9]{32})(?![A-Za-z0-9])/) || [null])[0];
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function post(url, key, body, headers = {}) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25000);
  try { return await fetch(url, { method: 'POST', headers: { 'Ocp-Apim-Subscription-Key': key, ...headers }, body, signal: stop.signal }); }
  finally { clearTimeout(timer); }
}
const speech = {
  /** True or false when Azure answers; null when it could not be reached. */
  async works(key) {
    try { const r = await post(`https://${REGION}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, key, ''); return r.status === 200 ? true : r.status === 401 || r.status === 403 ? false : null; }
    catch (_) { return null; }
  },
  /** Azure's reply, or { why } when there is none. */
  async send(pcm, key, extra = {}) {
    let why = 'Busy';
    // The free plan refuses calls that come close together, sometimes as "wrong key", so wait and ask again.
    for (const wait of [0, 1500, 4000]) {
      await sleep(wait);
      try {
        const r = await post(`https://${REGION}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed`, key, wav(pcm),
          { 'Content-Type': `audio/wav; codecs=audio/pcm; samplerate=${RATE}`, 'Accept': 'application/json', ...extra });
        if (r.status === 200) { store.used(pcm.length / RATE); return { reply: await r.json() }; }
        why = r.status === 401 || r.status === 403 ? 'Key' : 'Busy';
      } catch (_) { why = 'Internet'; }
    }
    return { why };
  },
  /** point is the grammar sentence being said, if it is one: then the wrong grammar is listened for too. */
  async check(pcm, text, point) {
    const key = store.key; if (!key) return { kind: 'Trouble', why: 'Key' };
    if (store.full) return { kind: 'Trouble', why: 'Full' };
    const ask = JSON.stringify({ ReferenceText: text, GradingSystem: 'HundredMark', Granularity: 'Phoneme', Dimension: 'Comprehensive', PhonemeAlphabet: 'IPA', NBestPhonemeCount: 3 });
    const scored = await this.send(pcm, key, { 'Pronunciation-Assessment': btoa(unescape(encodeURIComponent(ask))) });
    if (!scored.reply) return { kind: 'Trouble', why: scored.why };
    const others = allLines.map(l => l.text).filter(t => t !== text);
    const first = decide(scored.reply, null, text, point, others);
    if (first !== 'free') return first;
    // Before saying it was right, ask what was said without telling Azure the sentence.
    const free = await this.send(pcm, key);
    if (!free.reply) return { kind: 'Trouble', why: free.why };
    return decide(scored.reply, free.reply, text, point, others);
  },
};

// If reminder.js did not load, the app works the same without the reminder.
const reminds = typeof reminder === 'undefined' ? { supported: false, finished() { }, offer: () => false, changed() { }, opened() { } } : reminder;

// ---------- Everything the screens show, and what happens on each tap ----------
const S = {
  page: store.key ? 'Home' : 'Setup', step: 'Listen', at: 0, part: 0, tries: 0, level: 0,
  micOn: false, // true only from the first sound the microphone delivers until it is released
  needsMic: false, result: null, wrongPicks: [], toPractice: [],
  tab: 'Speaking', // which first screen is shown: Speaking, Grammar, Talk or Videos, or More (the settings, opened with the small icon)
  clip: null, // the video being watched sits on top of the lesson or the list
  topic: DATA.topics.find(t => t.name === store.topic) || DATA.topics[0],
  questions: [], lines: [], words: [],
  back: {}, // sentences and words she missed in an earlier session, with the word she missed
  missedNow: new Set(), saidRight: null, job: 0,
  heard: [], // sentences or words of this part that were accepted. null if that is not known for a part started in an older version
  grammar: DATA.grammar[0], points: [],

  get total() { return this.page === 'Talk' ? this.talk.turns.length : this.page === 'Pairs' ? this.questions.length : this.page === 'Sounds' ? this.lines.length : this.page === 'Together' ? 1 : this.page === 'Grammar' ? this.points.length : this.words.length; },
  get audio() { return this.page === 'Talk' ? this.talk.turns[this.at].audio : this.page === 'Pairs' ? this.questions[this.at].audio : this.page === 'Sounds' ? this.lines[this.at].audio : this.page === 'Together' ? this.withVoice.audio : this.page === 'Grammar' ? this.points[this.at].audio : this.words[this.at].audio; },
  get text() { return this.page === 'Talk' ? (this.target ? this.target.text : this.said || '') : this.page === 'Grammar' ? this.points[this.at].text : this.part === 0 ? this.lines[this.at].text : this.words[this.at].text; },
  /** The word to practice again on this sentence, if she missed one in an earlier session. */
  get again() { return this.back[this.text]; },

  choose(t) { this.topic = t; store.topic = t.name; this.saidRight = null; this.toPractice = []; this.page = 'Home'; this.tab = 'Speaking'; },
  /** What a part goes through: the chosen lesson, with things she missed before put first. */
  planLines() {
    const missed = allLines.filter(l => counts.missedIn(l.text) !== null), h = counts.hardest;
    const extra = h ? allLines.filter(l => !this.topic.lines.includes(l) && (counts.hasFixed(h, l.text) || spelled(h, l.text))) : [];
    return distinct(missed.concat(extra.length ? [pick(extra)] : []).slice(0, 2).concat(this.topic.lines));
  },
  planWords() { return distinct(allWords.filter(w => counts.missedIn(w.text) !== null).slice(0, 2).concat(this.topic.words)); },
  planQuestions() {
    const all = DATA.pairs.slice().sort(() => Math.random() - .5), h = counts.hardest, hard = all.find(p => h && trains(p, h));
    return distinct((hard ? [hard] : []).concat(all)).slice(0, QUESTIONS).map(question);
  },

  /** Where she stopped in this lesson, if she did. */
  get place() { const p = store.place; return p && p.topic === this.topic.name ? p : null; },
  /** The next lesson with a part she has not finished, after this one. */
  get nextTopic() {
    const i = DATA.topics.indexOf(this.topic);
    return DATA.topics.slice(i + 1).concat(DATA.topics.slice(0, i)).find(t => !store.done(t.name, 0) || !store.done(t.name, 1)) || null;
  },
  keepPlace() {
    if (this.page === 'Talk') store.set('talkPlace', { topic: this.talk.name, at: this.at, first: this.firstTry });
    if (this.page === 'Grammar') store.grammarPlace = { topic: this.grammar.name, part: GRAMMAR, pairs: false, at: this.at, texts: this.points.map(p => p.text), toPractice: [], missed: [...this.missedNow], heard: this.heard };
    if (['Pairs', 'Sounds', 'Louder'].includes(this.page))
      store.place = { topic: this.topic.name, part: this.part, pairs: this.page === 'Pairs', at: this.at, texts: (this.part === 0 ? this.lines : this.words).map(x => x.text), toPractice: this.toPractice.slice(), missed: [...this.missedNow], heard: this.heard };
  },
  /** Goes back to where she stopped. If the lessons changed in an update, the part starts again. */
  resume() {
    const p = this.place; if (!p) return;
    const found = p.texts.map(t => (p.part === 0 ? allLines : allWords).find(x => x.text === t)).filter(Boolean);
    this.begin(p.part);
    if (found.length !== p.texts.length || p.at >= (p.pairs ? this.questions.length : p.texts.length)) return;
    if (p.part === 0) this.lines = found; else this.words = found;
    this.heard = p.heard || null; this.toPractice = p.toPractice.slice(); p.missed.forEach(m => this.missedNow.add(m));
    if (!p.pairs && p.part === 0) this.page = 'Sounds';
    this.at = p.at; this.remember(); this.fresh(); if (p.part === 1 && this.at === 0) this.step = 'Intro';
  },
  begin(which) {
    this.part = which; this.at = 0; this.heard = []; this.missedNow.clear();
    if (which === 0) { this.toPractice = []; this.saidRight = null; this.questions = this.planQuestions(); this.lines = this.planLines(); this.page = 'Pairs'; }
    else { this.words = this.planWords(); this.page = 'Louder'; }
    this.remember(); this.fresh(); if (which === 1) this.step = 'Intro';
  },
  remember() {
    this.back = {};
    for (const t of this.lines.concat(this.words).map(x => x.text)) if (!this.missedNow.has(t) && counts.missedIn(t) !== null) this.back[t] = counts.missedIn(t);
  },
  fresh() {
    this.quiet(); this.step = 'Listen'; this.result = null; this.tries = 0; this.wrongPicks = []; this.target = null; this.said = null; this.keepPlace();
    // The voice starts by itself, so she does not tap "Listen" for every sentence.
    if (this.page === 'Pairs' || this.page === 'Sounds' || this.page === 'Talk' || (this.page === 'Louder' && this.at > 0)) this.listen();
  },

  /** The first grammar lesson after this one that she has not finished. */
  get nextGrammar() {
    const i = DATA.grammar.indexOf(this.grammar);
    return DATA.grammar.slice(i + 1).concat(DATA.grammar.slice(0, i)).find(t => !store.done('grammar-' + t.name, 0)) || null;
  },
  /** The sentences to see again next time. */
  get missedPoints() { return this.points.filter(p => this.missedNow.has(p.text)); },
  /** Starts a grammar lesson, or goes on where she stopped in it. */
  beginGrammar(t) {
    const p = store.grammarPlace && store.grammarPlace.topic === t.name ? store.grammarPlace : null;
    const saved = p ? p.texts.map(x => allPoints.find(q => q.text === x)).filter(Boolean) : [];
    const on = !!p && saved.length === p.texts.length && p.at < saved.length;
    this.quiet(); this.part = GRAMMAR; this.grammar = t; this.missedNow.clear();
    // Up to two sentences missed before, then the chosen lesson.
    this.points = on ? saved : allPoints.filter(q => !t.points.includes(q) && counts.missedIn(q.text) !== null).slice(0, 2).concat(t.points);
    this.at = on ? p.at : 0; this.heard = on ? p.heard || null : []; if (on) p.missed.forEach(m => this.missedNow.add(m));
    this.page = 'Grammar'; this.fresh(); this.step = 'Choose';
  },
  pickGrammar(i) {
    const p = this.points[this.at];
    if (p.choices[i] === p.right) { if (!this.wrongPicks.length) this.gotIt(); this.step = 'Ready'; this.listen(); }
    else { if (!this.wrongPicks.includes(i)) this.wrongPicks.push(i); this.miss(p.right); }
  },

  understood() { this.step = 'Listen'; this.listen(); },
  listen(slow = false) {
    // When the voice has finished and it is her turn to say it, the microphone starts by itself.
    // Not in a conversation: there she reads her Bangla sentence first, so the microphone waits for her tap.
    const hers = ['Sounds', 'Grammar', 'Louder'].includes(this.page) && (this.step === 'Ready' || (this.page === 'Sounds' && this.step === 'Listen') || (this.step === 'Result' && !!this.result && this.result.kind !== 'Correct'));
    // In a conversation, "Listen" says the other person's line, or the sentence she is now asked to say.
    const own = this.page === 'Talk' && this.target, name = own ? (own.audio ? own.audio + (slow ? '-slow' : '') : `tts:${slow ? 'slow' : ''}:${own.text}`) : this.audio + (slow ? '-slow' : '');
    const job = this.job, playing = voice.play(name), turn = voice.turn;
    if (this.step === 'Listen') this.step = ['Sounds', 'Together', 'Talk'].includes(this.page) ? 'Ready' : 'Choose';
    if (!hers) return;
    this.leading = this.result === null;
    playing.then(ok => {
      if (turn !== voice.turn || job !== this.job) return;
      this.leading = false;
      if (ok && this.ready()) startSpeaking(); else render();
    });
  },
  /** Whether the app may start or move on by itself: she is looking at the practice screen and nothing else is open. */
  ready() { return document.visibilityState === 'visible' && !this.clip && !this.soundList && !this.needsMic; },
  pick(i) {
    if (i === this.words[this.at].loud) { this.step = 'Ready'; if (!this.wrongPicks.length) this.gotIt(); const job = this.job; setTimeout(() => { if (job === this.job && this.step === 'Ready' && this.ready()) startSpeaking(); }, 900); }
    else { if (!this.wrongPicks.includes(i)) this.wrongPicks.push(i); this.miss(this.text); this.listen(true); }
  },
  pickWord(i) { if (i === this.questions[this.at].answer) this.step = 'Result'; else { if (!this.wrongPicks.includes(i)) this.wrongPicks.push(i); this.listen(); } },
  play(name) { voice.play(name); },

  miss(word) { this.missedNow.add(this.text); counts.miss(this.text, word); },
  /** Right on another day or in another session than the miss, so it does not have to come back. */
  gotIt() { if (!this.missedNow.has(this.text)) counts.gotIt(this.text); },

  async speak() {
    this.quiet(); this.step = 'Hearing'; this.result = null; this.level = 0; render();
    const mine = this.job; let r;
    try { r = await mic.record(l => { this.level = l; if (!this.micOn && mine === this.job) { this.micOn = true; render(); } }); }
    catch (e) { this.micOn = false; if (mine === this.job) { this.show({ kind: 'Trouble', why: e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'NotAllowed' : 'Microphone' }); render(); } return; }
    this.micOn = false; if (mine !== this.job) return;
    if (!r.heard) this.show({ kind: 'Silent' });
    else {
      this.step = 'Checking'; render();
      const result = this.page === 'Talk' && !this.target ? await this.talkCheck(r.pcm, mine) : await speech.check(r.pcm, this.text, this.page === 'Grammar' ? this.points[this.at]
        // After a correction, her first sentence is the wrong one to listen for, so the same mistake is not passed.
        : this.page === 'Talk' && this.target.kind === 'fix' ? { wrongText: this.target.heard, wrong: this.target.heard } : null);
      if (mine !== this.job || !result) return;
      this.show(result);
      // A right answer moves on by itself. Anything else waits for her, because there is something to read.
      if (result.kind === 'Correct') setTimeout(() => { if (mine === this.job && this.result === result && this.step === 'Result' && this.ready()) { this.next(); render(); } }, 2400);
    }
    render();
  },
  doneSpeaking() { mic.finish(); },
  show(r) {
    if (['Fix', 'Missing', 'Slipped', 'Coach'].includes(r.kind)) this.tries++;
    if (r.kind === 'Fix' && !this.toPractice.includes(r.word)) this.toPractice.push(r.word);
    if (r.kind === 'Fix') { this.miss(r.word); if (r.sound) counts.fix(r.sound, r.word); }
    else if (r.kind === 'Missing') this.miss(r.word);
    else if (r.kind === 'Slipped' && this.page === 'Grammar') this.miss(this.points[this.at].right);
    // The day counts as soon as she has said something right, not only at the end of a lesson.
    else if (r.kind === 'Correct') { store.practiced(); if (this.heard && !this.heard.includes(this.text)) this.heard.push(this.text); if (this.part === 0) this.saidRight = this.lines[this.at]; if (this.part !== 1) counts.right(this.text); this.gotIt(); }
    this.result = r; this.step = 'Result';
  },

  /** The first conversation after this one that she has not finished. */
  get nextTalk() { const i = DATA.talks.indexOf(this.talk); return DATA.talks.slice(i + 1).concat(DATA.talks.slice(0, i)).find(t => !store.done('talk-' + t.name, 0)) || null; },
  /** Starts a conversation, or goes on where she stopped in it. */
  beginTalk(t) {
    const p = store.get('talkPlace'), on = !!p && p.topic === t.name && p.at < t.turns.length;
    this.quiet(); this.part = 3; this.talk = t; this.at = on ? p.at : 0; this.firstTry = on ? p.first || 0 : 0; this.heard = null; this.missedNow.clear();
    this.page = 'Talk'; this.fresh();
  },
  /** Her own English for the Bangla sentence: Azure writes down what she said, and Claude says whether it is right. */
  async talkCheck(pcm, job) {
    const key = store.key; if (!key) return { kind: 'Trouble', why: 'Key' };
    if (store.full) return { kind: 'Trouble', why: 'Full' };
    const turn = this.talk.turns[this.at], free = await speech.send(pcm, key);
    if (!free.reply) return { kind: 'Trouble', why: free.why };
    const best = free.reply.RecognitionStatus === 'Success' && free.reply.NBest && free.reply.NBest[0], heard = best ? (best.Display || best.Lexical || '').trim() : '';
    if (wordsIn(heard).length < 2) return { kind: 'Unclear' };
    let c = await coach(turn, heard);
    // Without Claude, only a sentence that is word for word one of the written answers counts as right.
    if (!c) { const same = turn.answers.find(a => apart(wordsIn(a), wordsIn(heard)) === 0); c = same ? { verdict: 'right', say: same, why: '' } : { verdict: 'different', say: turn.answers[0], why: '' }; }
    if (job !== this.job) return null;
    if (c.verdict === 'right') { this.said = c.say; this.firstTry++; return { kind: 'Correct' }; }
    this.target = { text: c.say, why: c.why, kind: c.verdict, heard, audio: c.say === turn.answers[0] ? turn.say : null };
    return { kind: 'Coach' };
  },
  showAnswer() { const turn = this.talk.turns[this.at]; this.quiet(); this.target = { text: turn.answers[0], why: '', kind: 'different', heard: null, audio: turn.say }; this.result = { kind: 'Coach' }; this.step = 'Result'; },

  next() {
    if (this.page === 'Talk') {
      if (this.at + 1 < this.total) { this.at++; this.fresh(); }
      else { this.quiet(); store.finish('talk-' + this.talk.name, 0); store.practiced(); store.set('talkPlace', null); reminds.finished(); this.page = 'TalkEnd'; }
      return;
    }
    if ((this.page === 'Sounds' || this.page === 'Louder') && this.again !== undefined && !this.missedNow.has(this.text)) counts.cameBack(this.text);
    if (this.page === 'Grammar') {
      if (this.at + 1 < this.total) { this.at++; this.fresh(); this.step = 'Choose'; }
      else { this.quiet(); store.finish('grammar-' + this.grammar.name, 0); store.practiced(); store.grammarPlace = null; reminds.finished(); this.page = 'GrammarEnd'; }
    }
    else if (this.at + 1 < this.total) { this.at++; this.fresh(); }
    else if (this.page === 'Pairs') { this.page = 'Sounds'; this.at = 0; this.fresh(); }
    else if (this.page === 'Sounds') { store.finish(this.topic.name, 0); store.practiced(); store.place = null; reminds.finished(); this.page = 'Together'; this.at = 0; this.fresh(); }
    else { this.quiet(); if (this.part === 1) { store.finish(this.topic.name, 1); store.practiced(); store.place = null; reminds.finished(); } this.page = 'End'; }
  },
  /** The sentence to say along with the voice: one with a word she missed today, if there is one. */
  get withVoice() { return this.lines.find(l => this.missedNow.has(l.text)) || this.toTell; },
  /** One sentence to say to her family: one she just said correctly, if there is one. */
  get toTell() { return this.saidRight || this.topic.lines[0]; },
  tell() { this.quiet(); this.page = 'Tell'; },
  home() { this.quiet(); this.page = this.page !== 'Offer' && reminds.offer() ? 'Offer' : 'Home'; },
  go(page) { this.quiet(); this.page = page; },

  showTab(tab) { this.quiet(); if (tab === 'More' && this.tab !== 'More') this.lastTab = this.tab; this.tab = tab; },
  watch(c) { this.quiet(); this.clip = c; },
  closeVideo() { this.clip = null; },

  /** Stops any sound or recording. */
  quiet() { this.job++; this.leading = false; mic.cancel(); this.micOn = false; voice.stop(); },
  /** The app went to the background: never keep listening. */
  paused() { const busy = this.step === 'Hearing' || this.step === 'Checking'; this.quiet(); if (busy) this.step = 'Ready'; },
};
if (DEV) window.S = S;

// ---------- Parts every screen is made of ----------
const ICON = {
  mic: 'M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zM17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z',
  sound: 'M3 9v6h4l5 5V4L7 9H3zM16.5 12A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
  tick: 'M5 12.5 10 17.5 19.5 7',
  check: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
};
function picture(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', ICON[name]); svg.append(path); return svg;
}
/** el('div', { class, top, bottom, ... }, children). Text children become text, so nothing she or Azure sends is read as HTML. */
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'top') e.style.marginTop = v + 'px'; else if (k === 'bottom') e.style.marginBottom = v + 'px';
    else if (k === 'tap') e.addEventListener('click', v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(5)) if (kid !== null && kid !== undefined && kid !== false) e.append(kid);
  return e;
}
/** words('heading', 'text', { top, bottom, color }) */
const words = (type, text, more = {}) => el('div', { class: type + (more.color ? ' ' + more.color : ''), top: more.top, bottom: more.bottom }, text);
/** Runs what a tap does, then draws the screen again. */
const act = f => () => { f(); render(); };
/** tap('Label', what it does, { look: 'main' | 'second' | 'plain', icon, enabled, top }) */
function tap(label, f, more = {}) {
  return el('button', { class: 'tap ' + (more.look || 'main'), type: 'button', disabled: more.enabled === false, top: more.top, tap: act(f) }, more.icon && picture(more.icon), el('span', null, label));
}
const note = (...kids) => el('div', { class: 'note' }, kids);
const live = (...kids) => el('div', { 'aria-live': 'polite' }, kids);
/** A screen with a "low" block keeps that block at the bottom, next to the buttons. */
const screen = (top, buttons = []) => [el('div', { class: 'top' + ([top].flat(5).some(k => k && k.classList && k.classList.contains('low')) ? ' split' : '') }, top), el('div', { class: 'buttons' }, buttons)];
/** What the app says about her try. It is shown just above the buttons. */
const low = (...kids) => el('div', { class: 'low', 'aria-live': 'polite' }, kids);
function progress(at, total, done) {
  const part = Math.min(1, (at + (done ? 1 : 0)) / total);
  return el('div', { class: 'progress' },
    tap('Close', () => S.home(), { look: 'plain' }),
    el('div', { class: 'bar', 'aria-hidden': 'true' }, el('div', { 'data-part': part, style: `transform:translateX(${(part - 1) * 100}%)` })),
    words('body', `${at + 1} of ${total}`, { color: 'soft' }));
}
const again = () => el('div', { class: 'pair' }, tap('Listen', () => S.listen(), { look: 'second', icon: 'sound' }), tap('Slower', () => S.listen(true), { look: 'second' }));
const speak = () => { startSpeaking(); };
/** A check mark in a circle, drawn as a line so it can be drawn in front of her. */
function mark() { const m = el('div', { class: 'mark', 'aria-hidden': 'true' }, picture('tick')); m.firstChild.classList.add('tick'); return m; }
const heardNote = text => note(el('div', { class: 'heard' }, mark(), words('heading', text, { color: 'good' })));
/** Shown while Azure checks what she said. */
const waiting = () => [el('div', { class: 'wait', 'aria-hidden': 'true' }, Array.from({ length: 7 }, () => el('i'))), tap('Please wait', () => { }, { enabled: false })];
/** One circle for each sentence or word of the part, with a check on each one that was accepted. */
function marks(texts) {
  const heard = S.heard ? texts.filter(t => S.heard.includes(t)).length : 0;
  return heard > 0 && el('div', { class: 'marks', role: 'img', 'aria-label': `${heard} of ${texts.length} said correctly` }, texts.map(t => el('div', { class: 'day' + (S.heard.includes(t) ? ' on' : '') }, S.heard.includes(t) && mark().firstChild)));
}
/** What to tap after she has heard the sentence, and after each try. After three tries, moving on becomes the easy choice. */
function tryButtons(r, stuck) {
  if (stuck && S.tries >= 3) return [again(), tap('Try again', speak, { look: 'second', icon: 'mic' }), tap('Go to the next one', () => S.next())];
  return [again(), tap(r ? 'Try again' : 'Tap, then speak', speak, { icon: 'mic' }), r && tap('Skip', () => S.next(), { look: 'plain' })];
}

// ---------- The moving picture of her voice ----------
/** How tall the wave is, from the microphone's own level. A quiet voice still gets a third of the height. A quiet room gives 0. */
function waveHeight(level) { const sound = level * 3000, ROOM = 90; return sound <= ROOM ? 0 : Math.min(1, Math.max(0, Math.log10(sound / ROOM) / Math.log10(3000 / ROOM))) ** .8; }
/** The last second of her voice. It rises almost at once and settles slowly. */
class Wave {
  constructor(calm) { this.calm = calm; this.past = new Float32Array(128); this.at = 0; this.spare = 0; }
  move(ms, target) {
    this.spare += Math.min(ms, 100);
    while (this.spare >= 8) {
      this.spare -= 8;
      const now = this.past[this.at], slow = target > now ? (this.calm ? 120 : 30) : (this.calm ? 400 : 160);
      this.at = (this.at + 1) % 128; this.past[this.at] = now + (target - now) * (1 - Math.exp(-8 / slow));
    }
  }
  ago(ms) { return this.past[(this.at - Math.min(127, Math.max(0, Math.floor(ms / 8))) + 128) % 128]; }
}
const mix = (a, b, t) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',')})`;
/** Shown only while the microphone is recording. Her voice now is in the middle, and moves out to both sides as it gets older. */
function micOn() {
  const canvas = el('canvas', { 'aria-hidden': 'true' });
  // With "reduce motion" on, nothing travels or changes size: more lines turn blue as she gets louder.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wave = new Wave(calm); let last = 0;
  const draw = t => {
    if (!canvas.isConnected) { if (last === 0) requestAnimationFrame(draw); return; }
    if (last) wave.move(t - last, waveHeight(S.level)); last = t;
    const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const wide = 5, gap = 10, side = Math.floor((w - wide) / 2 / gap);
    for (let i = -side; i <= side; i++) {
      const far = Math.abs(i) / side, tall0 = calm ? .45 : wave.ago(Math.abs(i) * 45) * (1 - .55 * far * far);
      const on = Math.min(1, Math.max(0, calm ? (wave.ago(0) - far) * side + 1 : tall0 * 6)), tall = wide + (h - wide) * tall0;
      c.fillStyle = mix([0x3A, 0x41, 0x50], [0x69, 0xAD, 0xFF], on);
      c.beginPath(); c.roundRect(w / 2 + i * gap - wide / 2, h / 2 - tall / 2, wide, tall, wide / 2); c.fill();
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return el('div', { class: 'mic' }, el('div', { 'aria-live': 'polite' }, picture('mic'), words('strong', 'Microphone is on')), canvas);
}
/** Sits just above the button, so it is always in view, even with large text. */
const hearing = () => [S.micOn && micOn(), tap('I finished speaking', () => S.doneSpeaking())];

// ---------- Screens ----------
function row1(title, about, done) {
  return [el('div', { class: 'rule' }), el('div', { class: 'row' }, el('div', null, words('strong', title), words('body', about, { color: 'soft' })), done && el('div', { class: 'done body' }, picture('check'), ' Done'))];
}
function week() {
  const days = store.days, now = new Date(), row = daysInARow(days), monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7);
  return [words('heading', row === 0 ? 'This week' : row === 1 ? '1 day in a row' : `${row} days in a row`, { top: 32, bottom: 10 }),
    el('div', { class: 'week' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((name, i) => {
      const d = dayOf(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)), on = days.includes(d), isToday = d === today();
      return el('div', { 'aria-label': on ? name + ', practiced' : name }, el('div', { class: 'small', style: isToday ? 'font-weight:700' : null }, name),
        el('div', { class: 'day' + (on ? ' on' : isToday ? ' today' : ''), 'data-today': isToday }, on && mark().firstChild));
    }))];
}
const TABS = ['Speaking', 'Grammar', 'Talk', 'Videos'];
/** The bar at the bottom of the first screens. */
const tabs = () => el('nav', { class: 'tabs', 'aria-label': 'Parts of the app' }, TABS.map(t =>
  el('button', { class: 'tab' + (t === S.tab ? ' on' : ''), type: 'button', 'aria-current': t === S.tab ? 'page' : null, tap: act(() => S.showTab(t)) }, t)));
/** Settings are rarely needed, so they are behind a small icon in the corner and not a tab. */
const gear = () => el('button', { class: 'gear', type: 'button', tap: act(() => S.showTab('More')) }, picture('gear'), el('span', { class: 'unseen' }, 'Settings'));
function homeScreen() {
  if (S.tab === 'More') return moreTab();
  const [top, buttons] = { Speaking: speakingTab, Grammar: grammarTab, Talk: talkTab, Videos: videosTab }[S.tab]();
  top.prepend(gear());
  return [top, buttons, tabs()];
}
function speakingTab() {
  const one = store.done(S.topic.name, 0), two = store.done(S.topic.name, 1), all = one && two, place = S.place, next = S.nextTopic;
  let stopped = null, buttons;
  if (place) {
    const what = place.pairs ? 'listening question' : place.part === 0 ? 'sentence' : 'word';
    stopped = words('body', `You stopped in part ${place.part + 1}, at ${what} ${place.at + 1}.`, { top: 16 });
    buttons = [tap('Continue', () => S.resume()), tap(`Start part ${place.part + 1} again`, () => S.begin(place.part), { look: 'second' })];
  } else if (all) buttons = [next && tap(`Next lesson: ${next.name}`, () => S.choose(next)), tap('Practice this one again', () => S.begin(0), { look: next ? 'second' : 'main' })];
  else buttons = [tap(one ? 'Start part 2' : 'Start part 1', () => S.begin(one ? 1 : 0))];
  return screen([
    words('body', 'Lesson', { color: 'soft' }), words('title', S.topic.name, { top: 4, bottom: 14 }),
    row1('Part 1: Sounds', `${S.planLines().length} sentences`, one), row1('Part 2: Louder and longer', `${S.planWords().length} words`, two),
    el('div', { class: 'rule' }), stopped,
    tap('Choose another lesson', () => S.go('Topics'), { top: 6, look: 'link' }),
    week(),
  ], buttons);
}
function grammarTab() {
  const place = store.grammarPlace, on = place && DATA.grammar.find(t => t.name === place.topic);
  const open = DATA.grammar.find(t => !store.done('grammar-' + t.name, 0)), t = on || open || DATA.grammar[0];
  return screen([
    words('title', 'Grammar'),
    note(words('body', on ? `You stopped at sentence ${place.at + 1}` : open ? 'Next story' : 'All stories are done. Practice again:', { color: 'soft' }), words('heading', t.name, { top: 2 }), words('body', t.about)),
    el('div', { top: 18 }),
    DATA.grammar.map(t => [el('div', { class: 'rule' }), el('button', { class: 'rowtap', type: 'button', tap: act(() => S.beginGrammar(t)) }, words('strong', t.name),
      words('body', on === t ? `Continue at sentence ${place.at + 1}` : t.about, { color: 'soft' }), store.done('grammar-' + t.name, 0) && doneMark())]),
  ], [tap(on ? 'Continue' : 'Start this story', () => S.beginGrammar(t))]);
}
function talkTab() {
  const place = store.get('talkPlace'), on = place && DATA.talks.find(t => t.name === place.topic);
  const open = DATA.talks.find(t => !store.done('talk-' + t.name, 0)), t = on || open || DATA.talks[0];
  return screen([
    words('title', 'Say it in English'), words('body', 'Someone speaks to you in English. Your answer is shown in Bangla. You say it in English.', { top: 6, color: 'soft' }),
    note(words('body', on ? `You stopped at sentence ${place.at + 1}` : open ? 'Next conversation' : 'All conversations are done. Practice again:', { color: 'soft' }), words('heading', t.name, { top: 2 }), words('body', t.about)),
    el('div', { top: 18 }),
    DATA.talks.map(t => [el('div', { class: 'rule' }), el('button', { class: 'rowtap', type: 'button', tap: act(() => S.beginTalk(t)) }, words('strong', t.name),
      words('body', on === t ? `Continue at sentence ${place.at + 1}` : t.about, { color: 'soft' }), store.done('talk-' + t.name, 0) && doneMark())]),
  ], [tap(on ? 'Continue' : 'Start this conversation', () => S.beginTalk(t))]);
}
/** The other person speaks English. Her reply is shown in Bangla, and she says it in English in her own words. */
function talkScreen() {
  const turn = S.talk.turns[S.at], r = S.step === 'Result' ? S.result : null, right = !!r && r.kind === 'Correct', t = S.target;
  return screen([
    progress(S.at, S.total, right),
    words('body', `${S.talk.who} says:`, { color: 'soft' }), words('body', `“${turn.other}”`, { top: 2 }),
    words('heading', S.step === 'Hearing' ? 'Speak now' : S.step === 'Checking' ? 'Checking' : right ? 'Well done' : t ? (t.kind === 'fix' ? 'Say it like this' : 'One way to say it') : 'Your answer. Say this in English:', { top: 20 }),
    el('div', { class: 'say bn' + (t || right ? ' small-bn' : ''), lang: 'bn', top: 10 }, turn.bn),
    (t || right) && el('div', { class: 'say' + (right ? ' good' : ''), top: 10, bottom: 10 }, right ? S.text : t.text),
    low(!r ? null : right ? (t ? heardNote('I heard every word') : null)
      : r.kind === 'Slipped' ? note(words('body', `I heard: “${r.heard}”`), words('strong', t.why || 'Say it as it is written.', { top: 10, color: 'fix' }))
      : r.kind === 'Coach' ? (t.heard || t.why) && note(t.heard && words('body', `I heard: “${t.heard}”`), t.why && words('strong', t.why, { top: t.heard ? 10 : 0, color: 'fix' }))
      : r.kind === 'Fix' ? fixed(r) : r.kind === 'Missing' ? missing(r) : problem(r)),
  ], S.step === 'Hearing' ? hearing() : S.step === 'Checking' ? waiting() : right ? [tap('Next', () => S.next())]
    : t ? tryButtons(r, true)
    : [again(), tap(r ? 'Try again' : 'Tap, then speak', speak, { icon: 'mic' }), tap('Show the answer', () => S.showAnswer(), { look: 'plain' })]);
}
function talkEndScreen() {
  const next = S.nextTalk, n = S.firstTry, all = S.talk.turns.length;
  return screen([
    words('title', 'Conversation finished!', { top: 60 }), words('body', S.talk.name, { top: 16 }),
    n > 0 && words('body', n === all ? `All ${all} sentences were right the first time.` : n === 1 ? `1 of ${all} sentences was right the first time.` : `${n} of ${all} sentences were right the first time.`, { top: 10 }),
  ], [next && tap(`Next: ${next.name}`, () => S.beginTalk(next)), tap('Done', () => S.home(), { look: next ? 'second' : 'main' })]);
}
const videosTab = () => screen([
  words('title', 'Videos of sounds'), words('body', 'Tap a sound to see how to say it.', { top: 6, bottom: 14, color: 'soft' }),
  DATA.clips.map(c => [el('div', { class: 'rule' }), el('button', { class: 'rowtap across', type: 'button', tap: act(() => S.watch(c)) },
    el('div', { class: 'say', style: 'width:84px' }, c.sound), el('div', { class: 'body', style: 'flex:1' }, `as in ${c.word}`), words('strong', 'Watch', { color: 'blue' }))]),
]);
function moreTab() {
  const row = (name, about, f) => [el('div', { class: 'rule' }), el('button', { class: 'rowtap', type: 'button', tap: act(f) }, words('strong', name), about && words('body', about, { color: 'soft' }))];
  return screen([
    words('title', 'Settings', { top: 12, bottom: 14 }),
    reminds.supported && row('Daily reminder', reminds.state(), () => S.go('Reminder')),
    !standalone() && install && row('Add to home screen', null, () => { install.prompt(); install = null; }),
    row('Setup for family', 'Speech key', () => S.go('Setup')),
  ], [tap('Back', () => S.showTab(S.lastTab || 'Speaking'), { look: 'second' })]);
}
function listScreen(title, rows, about) {
  return screen([words('title', title, { top: 12, bottom: about ? 0 : 14 }), about && words('body', about, { top: 6, bottom: 14, color: 'soft' }), rows.map(r => [el('div', { class: 'rule' }), r])],
    [tap('Back', () => S.home(), { look: 'second' })]);
}
const doneMark = () => el('div', { class: 'done body' }, picture('check'), ' Done');
const topicsScreen = () => listScreen('Choose a lesson', DATA.topics.map(t =>
  el('button', { class: 'rowtap', type: 'button', tap: act(() => S.choose(t)) }, words('strong', t.name), store.done(t.name, 0) && store.done(t.name, 1) && doneMark())));

/** Things that are not her mistake: silence, noise, no internet. */
function problem(r, what = 'sentence') {
  const say = {
    Silent: ['I did not hear you', 'Hold the phone closer. Then tap “Try again” and speak.'],
    Unclear: ['I could not understand', `Say the ${what} on the screen. A quiet room helps.`],
    Internet: ['No internet', 'I cannot check your speaking without internet. Check your Wi-Fi, then try again.'],
    Busy: ['Please wait a little', 'The speaking check is busy. Try again in one minute.'],
    Key: ['The speaking check is not working', 'Ask your family to open “More”, then “Setup for family”.'],
    Full: ['No more checks this month', 'You practiced a lot! You can still listen and speak. Checks come back next month.'],
    Microphone: ['The microphone is not working', 'Another app may be using it. Close other apps, then try again.'],
    NotAllowed: ['The microphone is turned off for this app', 'Ask your family to allow the microphone. In Chrome: Settings, Site settings, Microphone.'],
  }[r.kind === 'Trouble' ? r.why : r.kind];
  return say && note(words('heading', say[0]), words('body', say[1], { top: 10 }));
}
function fixed(r) {
  const c = DATA.clips.find(c => c.sound === r.sound);
  return note(words('heading', r.sound ? `Your “${r.sound}” sounded like “${r.like}”` : `Say “${r.word}” again`, { color: 'fix' }), words('body', r.tip, { top: 10 }),
    c && tap('Watch how to say it', () => S.watch(c), { top: 14, look: 'second' }));
}
const missing = r => note(words('heading', `I did not hear “${r.word}”`, { color: 'fix' }), words('body', 'Say the whole sentence again.', { top: 10 }));

/** Hearing the difference between two words comes before saying it. */
function pairsScreen() {
  const q = S.questions[S.at], done = S.step === 'Result';
  return screen([
    progress(S.at, S.total, done),
    words('heading', S.step === 'Listen' ? 'First, listen to one word' : S.step === 'Choose' ? 'Which word did you hear?' : 'Yes, it was'),
    done && [words('say', q.words[q.answer], { top: 14, bottom: 14, color: 'good' }), words('body', 'Listen to both words again if you like.')],
    S.step === 'Choose' && S.wrongPicks.length > 0 && live(words('body', 'Not that word. Listen again.', { top: 14 })),
  ], S.step === 'Listen' ? [tap('Listen', () => S.listen(), { icon: 'sound' })]
    : S.step === 'Choose' ? [tap('Listen', () => S.listen(), { look: 'second', icon: 'sound' }), q.words.map((w, i) => tap(w, () => S.pickWord(i), { enabled: !S.wrongPicks.includes(i) }))]
    : [q.both.map(([w, audio]) => tap(w, () => S.play(audio), { look: 'second', icon: 'sound' })), tap('Next', () => S.next())]);
}

function soundsScreen() {
  const line = S.lines[S.at], r = S.step === 'Result' ? S.result : null, right = !!r && r.kind === 'Correct';
  const word = r && (r.kind === 'Fix' || r.kind === 'Missing') ? r.word : null;
  const found = word ? new RegExp('\\b' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').exec(line.text) : null;
  return screen([
    progress(S.at, S.total, right),
    words('heading', S.step === 'Listen' || S.leading ? 'First, listen' : S.step === 'Hearing' ? 'Speak now' : S.step === 'Checking' ? 'Checking' : right ? 'Well done' : word ? 'Fix one word' : 'Now you say it'),
    el('div', { class: 'say' + (right ? ' good' : ''), top: 10, bottom: 10 }, found ? [line.text.slice(0, found.index), el('span', { class: 'underlined' }, line.text.substr(found.index, word.length)), line.text.slice(found.index + word.length)] : line.text),
    line.fresh && !right && el('div', { class: 'body' }, `New word: ${line.fresh[0]} = `, el('span', { class: 'bn', lang: 'bn' }, line.fresh[1])),
    S.result === null && S.again !== undefined && words('body', `Practice “${S.again}” again.`, { top: 6 }),
    low(!r ? null : right ? heardNote('I heard every word') : r.kind === 'Fix' ? fixed(r) : r.kind === 'Missing' ? missing(r) : problem(r)),
  ], S.step === 'Listen' ? [tap('Listen', () => S.listen(), { icon: 'sound' })]
    : S.step === 'Hearing' ? hearing()
    : S.step === 'Checking' ? waiting()
    : right ? [tap('Next', () => S.next())]
    : tryButtons(r, !!word));
}

/** She speaks at the same time as the voice. Nothing is recorded or checked here. */
const togetherScreen = () => screen([
  words('heading', 'Say it with the voice', { top: 60 }), words('say', S.withVoice.text, { top: 18, bottom: 18 }),
  words('body', 'Speak at the same time as the voice. The app is not listening now.'),
], S.step === 'Listen' ? [tap('Start the voice', () => S.listen(), { icon: 'sound' })] : [again(), tap('Next', () => S.next())]);

const shown = (w, more = {}) => el('div', { class: 'word', top: more.top, bottom: more.bottom }, w.parts.map((p, i) => el('span', { class: i === w.loud ? 'loud' : 'soft' }, p)));
const SHORT = 'The other parts are short and soft.';
function louderScreen() {
  const w = S.words[S.at], r = S.step === 'Result' ? S.result : null, right = !!r && r.kind === 'Correct';
  let top, buttons;
  if (S.step === 'Intro') {
    top = [words('heading', 'One part is louder and longer'), words('body', 'In English, one part of a long word is louder and longer.', { top: 12, bottom: 12 }),
      shown(DATA.topics[0].words[3]), words('body', 'Say “mor” louder and longer.', { top: 12 }), words('body', SHORT, { top: 12 })];
    buttons = [tap('I understand', () => S.understood())];
  } else if (S.step === 'Listen' || S.step === 'Choose') {
    top = [words('heading', S.step === 'Listen' ? 'First, listen' : 'Which part is louder and longer?'), words('word', w.text, { top: 14, bottom: 14 }),
      S.wrongPicks.length > 0 && live(words('body', 'Not that part. Listen again.'))];
    buttons = S.step === 'Listen' ? [tap('Listen', () => S.listen(), { icon: 'sound' })] : [again(), w.parts.map((p, i) => tap(p, () => S.pick(i), { enabled: !S.wrongPicks.includes(i) }))];
  } else {
    // Only what was really checked: which word was heard and its sounds. How loud a part was cannot be measured well.
    top = [words('heading', S.step === 'Hearing' ? 'Speak now' : S.step === 'Checking' ? 'Checking' : right ? 'Well done' : 'Say the bold part louder and longer'),
      shown(w, { top: 14, bottom: 14 }), !r && words('body', SHORT),
      low(!r ? null : right ? heardNote(`I heard “${w.text}” clearly`) : r.kind === 'Fix' ? fixed(r) : problem(r, 'word'))];
    buttons = S.step === 'Hearing' ? hearing() : S.step === 'Checking' ? waiting()
      : right ? [again(), tap('Next', () => S.next())] : tryButtons(r, !!r && r.kind === 'Fix');
  }
  return screen([progress(S.at, S.total, right), top], buttons);
}

/** Real counts only. A line with nothing to count is left out. */
function counted() {
  const said = counts.said, cleared = counts.cleared;
  return [said > 0 && words('body', said === 1 ? 'You have said 1 sentence correctly.' : `You have said ${said} sentences correctly.`, { top: 16 }),
    cleared.length > 0 && note(words('heading', cleared.length === 1 ? 'This sound no longer needs a fix' : 'These sounds no longer need a fix'), words('say', cleared.join('   '), { top: 6, color: 'good' }))];
}
function endScreen() {
  const first = S.part === 0, row = daysInARow(store.days);
  return screen([
    words('title', first ? 'Part 1 finished!' : 'Lesson finished!', { top: 60 }), marks((first ? S.lines : S.words).map(x => x.text)),
    !first && words('body', row === 1 ? 'You practiced today.' : `You practiced ${row} days in a row.`, { top: 16 }),
    !first && counted(),
    first && S.toPractice.length > 0 && note(words('heading', 'Words to practice more'), S.toPractice.map(w => words('say', w, { top: 6 })), words('body', 'You will practice them again next time.', { top: 10 })),
    first && words('body', 'Next is part 2. You will practice which part of a word to say louder and longer.', { top: 24 }),
  ], first ? [tap('Start part 2', () => S.begin(1)), tap('Stop for now', () => S.tell(), { look: 'second' })] : [tap('Next', () => S.tell())]);
}
/** The last screen of a session. Nothing is recorded or checked here. */
const tellScreen = () => screen([
  words('heading', 'Say this to someone in your family', { top: 60 }), words('say', S.toTell.text, { top: 18, bottom: 18 }),
  words('body', 'Tell them it is English practice. The app is not listening now.'),
], [tap('Listen', () => S.play(S.toTell.audio), { look: 'second', icon: 'sound' }), tap('Done', () => S.home())]);

/** First she picks the right words, then she says the whole sentence. */
function grammarScreen() {
  const p = S.points[S.at], choosing = S.step === 'Choose', r = S.step === 'Result' ? S.result : null, right = !!r && r.kind === 'Correct';
  const before = S.grammar.points[S.grammar.points.indexOf(p) - 1]; // the sentence before this one in the story
  return screen([
    progress(S.at, S.total, right),
    words('heading', choosing ? 'Which one is right?' : S.step === 'Hearing' ? 'Speak now' : S.step === 'Checking' ? 'Checking' : right ? 'Well done' : 'Now say the sentence'),
    before && words('body', before.text, { top: 10, color: 'soft' }),
    el('div', { class: 'say', top: 10, bottom: 10 }, p.before, choosing ? el('span', { class: 'soft' }, '_____') : el('span', { class: 'good' }, p.right), p.after),
    low(choosing ? S.wrongPicks.length > 0 && note(words('heading', `Not “${p.wrong}”`, { color: 'fix' }), words('body', p.why, { top: 10 }))
      : !r ? S.step === 'Ready' && words('body', p.why)
      : right ? heardNote('I heard every word')
      : r.kind === 'Slipped' ? note(words('heading', `I heard “${r.heard}”`, { color: 'fix' }), words('body', `Say “${p.right}”. ${p.why}`, { top: 10 }))
      : r.kind === 'Fix' ? fixed(r) : r.kind === 'Missing' ? missing(r) : problem(r)),
  ], choosing ? p.choices.map((c, i) => tap(c, () => S.pickGrammar(i), { enabled: !S.wrongPicks.includes(i) }))
    : S.step === 'Hearing' ? hearing()
    : S.step === 'Checking' ? waiting()
    : right ? [tap('Next', () => S.next())]
    : tryButtons(r, !!r && ['Fix', 'Missing', 'Slipped'].includes(r.kind)));
}
function grammarEndScreen() {
  const next = S.nextGrammar, back = S.missedPoints;
  return screen([
    words('title', 'Grammar lesson finished!', { top: 60 }), marks(S.points.map(p => p.text)),
    back.length === 0 ? words('body', S.grammar.name, { top: 16 })
      : note(words('heading', back.length === 1 ? 'You will see this again next time' : 'You will see these again next time'), back.map(p => words('strong', p.text, { top: 10 }))),
  ], [next && tap(`Next: ${next.name}`, () => S.beginGrammar(next)), tap('Done', () => S.home(), { look: next ? 'second' : 'main' })]);
}

/** Chrome asks its own question the first time. This screen says what to answer. */
const micScreen = () => screen([
  words('title', 'Please allow the microphone', { top: 40 }),
  words('body', 'The app needs the microphone to hear you speak. Tap “Allow” here. When your phone asks, tap “Allow” again.', { top: 16 }),
], [tap('Allow', () => { S.needsMic = false; S.speak(); }, { icon: 'mic' })]);
async function startSpeaking() {
  if (!(DEV && DEV.wav) && await mic.allowed() === 'prompt' && !store.get('askedMic')) { store.set('askedMic', true); S.needsMic = true; render(); }
  else S.speak();
}

/** For the family, once. */
let install = null; const setup = { text: '', say: null, busy: false };
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function setupScreen() {
  const saved = !!store.key;
  const field = el('input', { class: 'key body', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Speech key' });
  field.value = setup.text; field.addEventListener('input', () => { setup.text = field.value; setup.say = null; });
  const check = async () => {
    field.blur(); // closes the keyboard so the message can be seen
    const key = findKey(setup.text);
    if (!key) { setup.say = 'That does not look like the full key. Copy KEY 1 again and paste it here.'; return render(); }
    setup.busy = true; render();
    const works = await speech.works(key); setup.busy = false;
    if (works === true) { store.key = key; setup.text = ''; S.home(); }
    else setup.say = works === false ? 'Azure did not accept this key. Copy KEY 1 again and paste it here.' : 'Could not reach Azure. Check the internet, then try again.';
    render();
  };
  return screen([
    words('title', 'Setup for family'),
    words('body', saved ? 'A speech key is saved on this phone. Paste a new one only if checking has stopped working.' : 'Do this once. The app needs your Azure speech key to check her speaking.', { top: 12 }),
    words('strong', 'Paste KEY 1 here', { top: 24, bottom: 8 }), field,
    setup.say && live(words('body', setup.say, { top: 14, color: 'fix' })),
    words('small', 'Where to find it: portal.azure.com, then kontho-speech-2612, then Keys and Endpoint. The key stays on this phone.', { top: 20, color: 'soft' }),
    !standalone() && words('strong', 'Put it on the home screen', { top: 28 }),
    !standalone() && (install ? tap('Add to home screen', () => { install.prompt(); install = null; }, { top: 10, look: 'second' })
      : words('body', 'In Chrome, open the ⋮ menu and tap “Add to Home screen”. If it is not there, unlock the home screen layout in the phone’s settings, or close Incognito.', { top: 8 })),
    words('small', `Version: ${typeof VERSION === 'string' ? VERSION : 'test copy'}`, { top: 20, color: 'soft' }),
  ], [tap(setup.busy ? 'Checking' : 'Check and save', check, { enabled: !setup.busy }), tap(saved ? 'Back' : 'Skip for now', () => S.go('Home'), { look: 'plain' })]);
}

// ---------- Videos: YouTube's own player, kept to the useful parts ----------
const V = { key: null, now: 'Loading', round: 0, player: null, timer: null, patience: null, started: false, at: 0, done: false, parts: null };
let youtube = null;
function loadYouTube() {
  if (!youtube) youtube = new Promise((ok, fail) => {
    window.onYouTubeIframeAPIReady = ok;
    const s = el('script', { src: 'https://www.youtube.com/iframe_api' }); s.onerror = () => { youtube = null; fail(); }; document.head.append(s);
  });
  return youtube;
}
function closePlayer() {
  clearInterval(V.timer); clearTimeout(V.patience);
  try { if (V.player && V.player.destroy) V.player.destroy(); } catch (_) { }
  V.player = null; V.key = null;
}
function videoNow(n, key) { if (V.key !== key) return; V.now = n; clearTimeout(V.patience); if (n === 'Loading') V.patience = setTimeout(() => videoNow('NoInternet', key), 20000); render(); }
function startPlayer(clip, holder) {
  const key = V.key; V.started = false; V.at = 0; V.done = false; V.parts = clip.parts; videoNow('Loading', key);
  const edge = () => { if (V.at + 1 < V.parts.length) { V.at++; V.player.seekTo(V.parts[V.at][0], true); } else { V.done = true; V.player.pauseVideo(); videoNow('Finished', key); } };
  const watch = () => {
    if (V.key !== key || V.done || !V.player.getPlayerState || V.player.getPlayerState() !== 1) return;
    const t = V.player.getCurrentTime();
    if (t > V.parts[0][0] + 1 && !V.started) { V.started = true; render(); }
    if (t >= V.parts[V.at][1] && (V.at + 1 >= V.parts.length || t < V.parts[V.at + 1][0])) edge();
  };
  loadYouTube().then(() => {
    if (V.key !== key) return;
    // One player. YouTube shows its title for a few seconds after each jump; its rules do not allow hiding that.
    V.player = new YT.Player(holder, { videoId: clip.video, host: 'https://www.youtube-nocookie.com',
      playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, playsinline: 1, start: clip.parts[0][0], origin: location.origin },
      events: { onReady: () => { if (V.key !== key) return; V.player.playVideo(); V.timer = setInterval(watch, 100); },
        onError: e => videoNow(e.data === 5 ? 'NoInternet' : 'Gone', key),
        onStateChange: e => { if (V.done || V.key !== key) return; if (e.data === 1) videoNow('Playing', key); if (e.data === 2) videoNow('Paused', key); if (e.data === 3) videoNow('Loading', key); if (e.data === 0) edge(); } } });
  }, () => videoNow('NoInternet', key));
}
/** Drawn once for each showing, then only its buttons and messages change, because moving a video starts it again. */
function videoScreen(root) {
  const clip = S.clip, key = clip.sound + ':' + V.round;
  if (V.key !== key) {
    closePlayer(); V.key = key;
    V.box = el('div', { class: 'video', 'aria-live': 'polite' }); V.buttons = el('div', { class: 'buttons' });
    const holder = el('div', { class: 'player' }); V.box.append(holder);
    root.replaceChildren(el('div', { class: 'top' }, words('title', `How to say “${clip.sound}”`, { top: 12, bottom: 18 }), V.box,
      words('strong', clip.tip, { top: 22 }), words('small', `Teacher: ${DATA.teacher}`, { top: 14, color: 'soft' })), V.buttons);
    startPlayer(clip, holder); return;
  }
  const over = ['Finished', 'NoInternet', 'Gone'].includes(V.now);
  if (over && !V.box.querySelector('.message')) {
    clearInterval(V.timer); try { if (V.player && V.player.destroy) V.player.destroy(); } catch (_) { } V.player = null;
    V.box.replaceChildren(el('div', { class: 'message' },
      words('heading', V.now === 'Finished' ? 'The video is finished' : V.now === 'Gone' ? 'This video is not available' : 'The video did not load'),
      words('body', V.now === 'Finished' ? 'Now you say it.' : V.now === 'Gone' ? 'It may have been removed. You can still read how to say the sound below.' : 'Check your Wi-Fi, then try again.', { top: 8 })));
  }
  // Taps on the picture open rows of other videos, so only the buttons below work. Before the lesson starts, taps pass, in case an ad must be skipped.
  if (!over && V.started && !V.box.querySelector('.cover')) V.box.append(el('div', { class: 'cover' }));
  const again = () => { V.round++; };
  V.buttons.replaceChildren(...[
    V.now === 'Loading' ? tap('Loading the video', () => { }, { enabled: false }) : V.now === 'Playing' ? tap('Pause', () => V.player && V.player.pauseVideo())
      : V.now === 'Paused' ? tap('Play', () => V.player && V.player.playVideo()) : V.now === 'Finished' ? tap('Watch again', again, { look: 'second' })
      : V.now === 'NoInternet' ? tap('Try again', again) : null,
    tap(S.page === 'Home' ? 'Back to the list' : 'Back to your sentence', () => S.closeVideo(), { look: V.now === 'Finished' || V.now === 'Gone' ? 'main' : 'second' }),
  ].filter(Boolean));
}

// ---------- Drawing, the back button, and the screen staying on ----------
const PAGES = { Setup: setupScreen, Home: homeScreen, Topics: topicsScreen, Pairs: pairsScreen, Sounds: soundsScreen, Together: togetherScreen, Louder: louderScreen,
  End: endScreen, Tell: tellScreen, Grammar: grammarScreen, GrammarEnd: grammarEndScreen, Talk: talkScreen, TalkEnd: talkEndScreen,
  Offer: () => reminds.offerScreen(), Reminder: () => reminds.reminderScreen() };
const root = document.getElementById('app');
let lock = null, leaving = false;
// If motion.js did not load, the app works the same without movement.
const moves = typeof motion === 'undefined' ? { before() { }, after() { }, follow() { } } : motion;
moves.follow(voice.player);
function render() {
  moves.before(root);
  if (S.clip) videoScreen(root);
  else {
    if (V.key) closePlayer();
    root.replaceChildren(...(S.needsMic ? micScreen() : PAGES[S.page]()));
  }
  moves.after(root);
  reminds.changed();
  // The phone's back button goes to the first screen instead of closing the app.
  const deep = S.needsMic || !!S.clip || (S.page === 'Home' ? S.tab !== 'Speaking' : S.page !== 'Setup');
  if (deep && !(history.state && history.state.deep)) history.pushState({ deep: true }, '');
  else if (!deep && history.state && history.state.deep && !leaving) { leaving = true; history.back(); }
  // The screen should not go dark while she reads.
  const practicing = ['Pairs', 'Sounds', 'Together', 'Louder', 'Grammar', 'Talk'].includes(S.page) || !!S.clip;
  if (practicing && !lock && navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(l => { lock = l; l.addEventListener('release', () => { lock = null; }); }, () => { });
  if (!practicing && lock) lock.release();
}
addEventListener('popstate', () => {
  if (leaving) { leaving = false; return; }
  if (S.needsMic) S.needsMic = false; else if (S.clip) S.closeVideo(); else if (S.page === 'Home') S.tab = 'Speaking'; else S.home();
  render();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { freshen(); reminds.opened(); }
  if (document.visibilityState === 'hidden') { try { if (V.player && V.player.pauseVideo) V.player.pauseVideo(); } catch (_) { } S.paused(); }
  render();
});
addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; if (S.page === 'Setup' || S.page === 'Home') render(); });
addEventListener('appinstalled', () => { install = null; render(); });

/** Loads a newer version by itself, but only on the first screen, so it never interrupts practice. */
async function freshen() {
  if (S.page !== 'Home' || S.clip || typeof VERSION !== 'string') return;
  try {
    const now = await (await fetch('version.js', { cache: 'no-store' })).text(), found = /"(.*)"/.exec(now);
    if (found && found[1] !== VERSION && S.page === 'Home' && !sessionStorage.getItem('ep.loaded ' + found[1])) { sessionStorage.setItem('ep.loaded ' + found[1], '1'); location.reload(); }
  } catch (_) { }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); // asks the phone not to clear her progress
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => { });
  // She tapped the reminder while the app was open behind it: the first screen, where "Continue" is.
  navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'reminder' && store.key) { S.needsMic = false; S.clip = null; S.tab = 'Speaking'; S.home(); render(); } });
  reminds.opened();
}
// Testing on this computer only: goes through the same check and save as the setup screen.
if (DEV && DEV.key && !store.key) speech.works(DEV.key).then(ok => { if (ok === true) { store.key = DEV.key; S.home(); render(); } });
render();
