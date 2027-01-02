// What the app tells her after she speaks. The same rules as the Android app's Judge.kt, checked against the same Azure replies.
// A result is { kind: 'Silent' | 'Unclear' | 'Missing' | 'Fix' | 'Correct' | 'Slipped' | 'Trouble', ... }.

// lead: how far ahead of the right sound the wrong one must be. The newer ones ask for more, to stay quiet when unsure.
const SLIPS = {
  // Sounds that Bangla speakers often swap, with the Bangla letter each one ends up sounding like.
  'v': { sound: 'v', like: { 'b': 'ভ', 'p': 'ভ' }, tip: 'Put your top teeth on your bottom lip. Then say:', lead: 5 },
  'f': { sound: 'f', like: { 'p': 'ফ', 'b': 'ফ' }, tip: 'Put your top teeth on your bottom lip and blow air. Then say:', lead: 5 },
  'z': { sound: 'z', like: { 'dʒ': 'জ', 'ʒ': 'জ', 'd': 'জ' }, tip: 'Make a long “zzzz” sound, like a bee. Then say:', lead: 5 },
  'w': { sound: 'w', like: { 'v': 'ভ', 'b': 'ভ' }, tip: 'Make your lips round. Your teeth should not touch your lip. Then say:', lead: 5 },
  'ʃ': { sound: 'sh', like: { 's': 'স' }, tip: 'Make your lips round and say “shhh”. Then say:', lead: 5 },
  's': { sound: 's', like: { 'ʃ': 'শ' }, tip: 'Keep your lips flat, not round, and say “ssss”. Then say:', lead: 30 },
  // Vowels are checked only where clearVowel allows. A long one said short is safe to point out early: 524 right clips
  // and 42 American speakers gave one false alarm. A short one said long must be far ahead.
  'ɪ': { sound: 'i', like: { 'i': 'ঈ' }, tip: 'Make the “i” very short. Then say:', lead: 60 },
  'i': { sound: 'ee', like: { 'ɪ': 'ই' }, tip: 'Make the “ee” long. Then say:', lead: 10 },
  'eɪ': { sound: 'ay', like: { 'ɛ': 'এ', 'ɪ': 'এ', 'æ': 'এ' }, tip: 'Start with “e” and end with “ee”. Make it long. Then say:', lead: 10 },
  'oʊ': { sound: 'oh', like: { 'ɔ': 'ও', 'ʌ': 'ও', 'ʊ': 'ও' }, tip: 'Make the “oh” long. Close your lips a little at the end. Then say:', lead: 10 },
};
const VOWELS = 'ɑæʌɔaəɛɝɚɪiouʊe';
const vowel = p => p.length > 0 && VOWELS.includes(p[0]);
const wordsIn = text => text.toLowerCase().match(/[a-z']+/g) || [];

// How far ahead the sound before it must be, and how low the last sound's own mark, before an ending counts as dropped.
const END_LEAD = 50, END_SCORE = 50;
// How each last sound is written, so the tip can name it. A word spelled another way gets no tip.
const ENDINGS = { k: ['k'], t: ['ed', 't'], d: ['ed', 'd'], s: ['s'], z: ['s'], p: ['p'] };

// Whether the vowel at k can be judged: the word has one vowel only, because in longer words the weak parts are
// said either way ("dizzy", "medicine"), and "ng" or "r" does not follow ("morning", "here"). "The" and "a" are said both ways.
function clearVowel(word, phones, k) {
  const next = phones[k + 1] && phones[k + 1].expected;
  return !['the', 'a'].includes(word.toLowerCase()) && phones.filter(p => vowel(p.expected)).length === 1 && next !== 'ŋ' && next !== 'ɹ';
}

// Words where the "oh" can be told to be cut off by its share of the word's length, and the smallest right share.
// Azure gives a cut-off "oh" a full mark. In "slowly" 56 right clips had 0.07 or more and cut-off ones 0.05 to 0.06.
const SHORTEST_OH = { slowly: 0.065 };
function cutOff(word, phones) {
  const least = SHORTEST_OH[word.toLowerCase()]; if (least === undefined) return false;
  const oh = phones.find(p => p.expected === 'oʊ'); if (!oh || !(oh.length > 0)) return false;
  return oh.length / phones.reduce((sum, p) => sum + p.length, 0) < least;
}

// The letters of a last sound that was left out, as in "bank" said as "bang", or null. Azure lines the last sound up
// with the end of the one before it, so the sound before it is what it hears there.
function dropped(word, phones) {
  if (phones.length < 3 || word.toLowerCase() === 'and') return null; // Americans leave the "d" of "and" out too
  const last = phones[phones.length - 1], before = phones[phones.length - 2].expected;
  if (vowel(last.expected) || vowel(before) || before === last.expected) return null;
  if (last.heard !== before || last.lead < END_LEAD || last.score >= END_SCORE) return null;
  return (ENDINGS[last.expected] || []).find(e => word.toLowerCase().endsWith(e)) || null;
}

// Reads Azure's reply. It goes by which sound was heard, not by the score alone.
function judge(reply) {
  const root = typeof reply === 'string' ? JSON.parse(reply) : reply;
  if (root.RecognitionStatus === 'InitialSilenceTimeout') return { kind: 'Silent' };
  if (root.RecognitionStatus !== 'Success') return { kind: 'Unclear' };
  const words = root.NBest && root.NBest[0] && root.NBest[0].Words;
  if (!words) return { kind: 'Unclear' };
  if (words.length === 0) return { kind: 'Silent' };

  const all = words.filter(w => w.ErrorType !== 'Insertion').map(w => {
    const phones = (w.Phonemes || []).map(p => {
      const best = p.NBestPhonemes || [];
      const own = best.find(b => b.Phoneme === p.Phoneme);
      return { expected: p.Phoneme, heard: best[0] ? best[0].Phoneme : p.Phoneme, lead: (best[0] ? best[0].Score : 0) - (own ? own.Score : 0),
        score: p.AccuracyScore === undefined ? 0 : p.AccuracyScore, length: p.Duration || 0 };
    });
    const off = phones.filter(p => p.heard !== p.expected && !(vowel(p.heard) && vowel(p.expected))).length;
    const score = w.AccuracyScore === undefined ? 0 : w.AccuracyScore;
    const missing = w.ErrorType === 'Omission' || phones.length === 0 || score < 25 || (score < 60 && off * 3 >= phones.length * 2);
    return { text: w.Word.replace(/^[.,?!]+|[.,?!]+$/g, ''), score, phones, missing };
  });
  const lost = all.filter(w => w.missing);
  if (lost.length * 2 >= all.length) return { kind: 'Unclear' };
  if (lost.length) return { kind: 'Missing', word: lost[0].text };

  let slip = null;
  for (const w of all) w.phones.forEach((p, k) => {
    const s = SLIPS[p.expected];
    if (!s || p.lead < s.lead || !Object.hasOwn(s.like, p.heard)) return;
    if (vowel(p.expected) && !clearVowel(w.text, w.phones, k)) return;
    if (p.expected === 's' && w.phones[k + 1] && w.phones[k + 1].expected === 'n') return; // 4 of 42 Americans were heard with "sh" in "snow"
    if (!slip || p.lead > slip.p.lead) slip = { w, p };
  });
  if (slip) {
    const s = SLIPS[slip.p.expected];
    return { kind: 'Fix', word: slip.w.text, sound: s.sound, like: s.like[slip.p.heard], tip: `${s.tip} ${slip.w.text}.` };
  }
  const cut = all.find(w => cutOff(w.text, w.phones));
  if (cut) return { kind: 'Fix', word: cut.text, sound: 'oh', like: 'ও', tip: `${SLIPS['oʊ'].tip} ${cut.text}.` };
  for (const w of all) {
    const end = dropped(w.text, w.phones);
    if (end) return { kind: 'Fix', word: w.text, sound: null, like: null, tip: `Say the “${end}” at the end. Then say: ${w.text}.` };
  }
  const garbled = all.find(w => {
    const consonants = w.phones.filter(p => !vowel(p.expected));
    return w.score < 50 && consonants.length > 0 && consonants.filter(p => p.heard !== p.expected && p.lead >= 20).length * 2 >= consonants.length;
  });
  if (garbled) return { kind: 'Fix', word: garbled.text, sound: null, like: null, tip: `Listen to “${garbled.text}” again. Then say the sentence.` };
  return { kind: 'Correct' };
}

// Whether what Azure heard, without knowing the sentence, could be `text`. Gentle on purpose: a strong accent can
// leave only two words of a right sentence. It is false when one word or none fits, or another sentence fits far better.
function saidIt(reply, text, others) {
  const root = typeof reply === 'string' ? JSON.parse(reply) : reply;
  const heard = (root.NBest || []).map(n => wordsIn(n.Lexical || ''));
  const fits = sentence => heard.reduce((most, h) => {
    const left = h.slice(); let n = 0;
    for (const w of wordsIn(sentence)) { const i = left.indexOf(w); if (i >= 0) { left.splice(i, 1); n++; } }
    return Math.max(most, n);
  }, 0);
  const own = fits(text);
  return own >= Math.min(2, wordsIn(text).length) && !others.some(o => fits(o) >= own + 2);
}

// How many words must be added, left out or changed to turn one sentence into the other.
function apart(a, b) {
  let row = b.map((_, j) => j); row.push(b.length);
  a.forEach((x, i) => {
    const next = [i + 1];
    b.forEach((y, j) => next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (x === y ? 0 : 1))));
    row = next;
  });
  return row[b.length];
}
// Whether what Azure heard, without being told the sentence, is closer to the wrong grammar than to the right one.
function saidWrong(reply, right, wrong) {
  const root = typeof reply === 'string' ? JSON.parse(reply) : reply;
  const best = root.NBest && root.NBest[0] && root.NBest[0].Lexical;
  if (!best) return false;
  const h = wordsIn(best);
  return apart(h, wordsIn(wrong)) < apart(h, wordsIn(right));
}

// The whole check of one recording, from Azure's two replies: `scored` knew the sentence, `free` did not (null until needed).
// Returns a result, or 'free' when the second reply is needed first.
function decide(scored, free, text, point, others) {
  const result = judge(scored);
  if (result.kind !== 'Correct' && !(point && result.kind === 'Missing')) return result;
  if (free === null) return 'free';
  if (point && saidWrong(free, text, point.wrongText)) return { kind: 'Slipped', heard: point.wrong };
  if (result.kind !== 'Correct') return result;
  // Told which sentence to expect, Azure says it heard that one even when she said another.
  return saidIt(free, text, others) ? { kind: 'Correct' } : { kind: 'Unclear' };
}

if (typeof module !== 'undefined') module.exports = { judge, saidIt, saidWrong, decide, wordsIn, apart };
