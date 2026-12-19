// A compact kana-mora romanization table. Each mora is matched independently,
// so choices can change at every key without building every phrase permutation.
const rows = [
  ['あ a','い i','う u','え e','お o'],
  ['か ka','き ki','く ku','け ke','こ ko'], ['さ sa','し shi|si|ci','す su','せ se','そ so'],
  ['た ta','ち chi|ti','つ tsu|tu','て te','と to'], ['な na','に ni','ぬ nu','ね ne','の no'],
  ['は ha','ひ hi','ふ fu|hu','へ he','ほ ho'], ['ま ma','み mi','む mu','め me','も mo'],
  ['や ya','ゆ yu','よ yo'], ['ら ra','り ri','る ru','れ re','ろ ro'],
  ['わ wa','を wo|o','ん n|nn|n\''], ['が ga','ぎ gi','ぐ gu','げ ge','ご go'],
  ['ざ za','じ ji|zi','ず zu','ぜ ze','ぞ zo'], ['だ da','ぢ di|ji','づ du|zu','で de','ど do'],
  ['ば ba','び bi','ぶ bu','べ be','ぼ bo'], ['ぱ pa','ぴ pi','ぷ pu','ぺ pe','ぽ po'],
  ['ぁ xa|la','ぃ xi|li','ぅ xu|lu','ぇ xe|le','ぉ xo|lo'],
  ['ゃ xya|lya','ゅ xyu|lyu','ょ xyo|lyo'], ['っ xtsu|ltu|xtu|ltsu'],
  ['ー -|^'], ['ゔ vu']
];
const table = new Map();
for (const row of rows) for (const entry of row) {
  const [kana, variants] = entry.split(' '); table.set(kana, variants.split('|'));
}
// Small kana used in foreign sounds and common contracted sounds.
const contracted = [
  ['き','ゃ','kya'],['き','ゅ','kyu'],['き','ょ','kyo'],['ぎ','ゃ','gya'],['ぎ','ゅ','gyu'],['ぎ','ょ','gyo'],
  ['し','ゃ','sha|sya|shixya|sixya|shilya|silya'],['し','ゅ','shu|syu|shixyu|silyu'],['し','ょ','sho|syo|shixyo|silyo'],['じ','ゃ','ja|jya|zya|jixya|zilya'],['じ','ゅ','ju|jyu|zyu'],['じ','ょ','jo|jyo|zyo'],
  ['ち','ゃ','cha|cya|tya|chixya|tixya|tilya'],['ち','ゅ','chu|cyu|tyu|tixyu'],['ち','ょ','cho|cyo|tyo|tixyo'],['ぢ','ゃ','dya'],['ぢ','ゅ','dyu'],['ぢ','ょ','dyo'],
  ['に','ゃ','nya'],['に','ゅ','nyu'],['に','ょ','nyo'],['ひ','ゃ','hya'],['ひ','ゅ','hyu'],['ひ','ょ','hyo'],
  ['び','ゃ','bya'],['び','ゅ','byu'],['び','ょ','byo'],['ぴ','ゃ','pya'],['ぴ','ゅ','pyu'],['ぴ','ょ','pyo'],
  ['み','ゃ','mya'],['み','ゅ','myu'],['み','ょ','myo'],['り','ゃ','rya'],['り','ゅ','ryu'],['り','ょ','ryo'],
  ['て','ぃ','thi|texi|teli'],['で','ぃ','dhi|dexi|deli'],['と','ぅ','twu|toxu|tolu'],
  ['ふ','ぁ','fa|fuxa|fula'],['ふ','ぃ','fi|fuxi|fuli'],['ふ','ぇ','fe|fuxe|fule'],['ふ','ぉ','fo|fuxo|fulo'],
  ['う','ぃ','wi|uxi|uli'],['う','ぇ','we|uxe|ule'],['う','ぉ','who|uxo|ulo'],
  ['し','ぇ','she|sye'],['ち','ぇ','che|tye|cye'],['じ','ぇ','je|zye']
];
for (const [a,b,spelling] of contracted) {
  const aliases=spelling.split('|').map(s => s.trim());
  // Allow the common separate small-kana forms too (ki + xya, shi + lya, etc.).
  for(const base of table.get(a)||[]) for(const small of table.get(b)||[]) aliases.push(base+small);
  table.set(a+b,[...new Set(aliases)]);
}
function parseCanonical(romaji) {
  const source = romaji.toLowerCase().replace(/-/g,'');
  const memo = new Map();
  function parse(i) {
    if (i === source.length) return [];
    if (memo.has(i)) return memo.get(i);
    // A doubled consonant is the usual implicit small-tsu spelling.
    if (i + 1 < source.length && source[i] === source[i+1] && /[bcdfghjklmpqrstvwxyz]/.test(source[i]) && source[i] !== 'n') {
      const rest = parse(i+1); if (rest) { const out = ['っ', ...rest]; memo.set(i,out); return out; }
    }
    // Compare spellings that actually match at this position. Sorting by a
    // kana's longest alias makes を (`wo|o`) outrank お (`o`) when the source
    // starts with `o`, turning `shiowofuru` into を + を instead of お + を.
    const options = [...table.entries()].map(([kana, spellings]) => ({
      kana,
      lengths: [...new Set(spellings.filter(s => s !== '-' && s !== '^' && source.startsWith(s,i)).map(s=>s.length))]
    })).filter(option => option.lengths.length)
      .sort((a,b) => Math.max(...b.lengths)-Math.max(...a.lengths));
    for (const {kana, lengths} of options) {
      for (const n of lengths.sort((a,b)=>b-a)) { const rest=parse(i+n); if(rest){const out=[kana,...rest];memo.set(i,out);return out;} }
    }
    // `n` before a consonant is a moraic n; before a vowel/y it belongs to a syllable.
    if (source[i] === 'n' && i+1<source.length && !/[aiueoyn']/ .test(source[i+1])) {
      const rest=parse(i+1); if(rest){const out=['ん',...rest];memo.set(i,out);return out;}
    }
    memo.set(i,null); return null;
  }
  return parse(0) || [...source].map(c => c);
}

function moraTokens(romaji) {
  const kana = parseCanonical(romaji);
  const tokens=[];
  for(let i=0;i<kana.length;i++) {
    const combined=kana[i]+(kana[i+1]||'');
    if(table.has(combined)){tokens.push({kana:combined, variants:table.get(combined)});i++;}
    else if(table.has(kana[i])) tokens.push({kana:kana[i],variants:table.get(kana[i])});
    else tokens.push({kana:kana[i],variants:[romaji]});
  }
  for(let i=0;i<tokens.length;i++) if(tokens[i].kana==='っ' && tokens[i+1]) {
    const following=tokens[i+1].variants.map(v=>v[0]).find(c=>/[bcdfghjklmpqrstvwxyz]/.test(c));
    tokens[i].variants=[...new Set([...tokens[i].variants,...(following?[following]:[])])];
  }
  return tokens;
}
const SMALL_KANA = /[ぁぃぅぇぉゃゅょゎゕゖ]/;
function normalizeKana(value) {
  return value.normalize('NFKC').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0)-0x60));
}
function tokensFromKana(reading) {
  const kana = [...normalizeKana(reading)];
  const tokens=[];
  for (const character of kana) {
    if (SMALL_KANA.test(character) && tokens.length && table.has(tokens.at(-1).kana + character)) {
      const previous=tokens.pop();
      const combined=previous.kana+character;
      tokens.push({kana:combined,variants:table.get(combined)});
    } else {
      tokens.push({kana:character,variants:table.get(character)||[character]});
    }
  }
  for(let i=0;i<tokens.length;i++) if(tokens[i].kana==='っ' && tokens[i+1]) {
    const following=tokens[i+1].variants.map(v=>v[0]).find(c=>/[bcdfghjklmpqrstvwxyz]/.test(c));
    tokens[i].variants=[...new Set([...tokens[i].variants,...(following?[following]:[])])];
  }
  return tokens;
}
function isKanaText(value) { return /[ぁ-ゖァ-ヶー]/.test(value); }
export function readingFromRomaji(romaji) { return parseCanonical(romaji).join(''); }
export function romajiFromReading(reading) {
  const tokens=tokensFromKana(reading);
  return tokens.map((_,index)=>tokenVariants(tokens,index)[0]||'').join('');
}
function tokenVariants(tokens,index) {
  const token=tokens[index];
  if(token.kana==='ん') {
    const next=tokens[index+1]?.variants[0]?.[0] || '';
    return next && /[aiueoy]/.test(next) ? token.variants.filter(v=>v!=='n') : token.variants;
  }
  return token.variants;
}
export function createTypingSession(romaji) {
  const tokens=isKanaText(romaji) ? tokensFromKana(romaji) : moraTokens(romaji);
  return {
    tokens,
    // Keep accepted input on each viable path so validation and rendering
    // read progress from the same state object.
    states:[{index:0,prefix:'',entered:'',chosen:[]}],
    mode:'roman', kanaEntered:'',
    get typedKana() { return this.mode==='kana' ? this.kanaEntered : undefined; },
    get typed() { return this.states.slice().sort((a,b)=>b.index-a.index || b.prefix.length-a.prefix.length)[0]?.entered || ''; }
  };
}
export function typeRoman(session, character) {
  const ch=character.toLowerCase(); if(!/^[a-z'^-]$/.test(ch)) return false;
  if(session.mode==='kana') {
    const tokens=session.tokens;
    let chars=0, index=0;
    while(index<tokens.length && chars+tokens[index].kana.length<=session.kanaEntered.length) chars+=tokens[index++].kana.length;
    const chosen=tokens.slice(0,index).map((token,i)=>session.kanaSpellings?.[i]||tokenVariants(tokens,i)[0]);
    let prefix='';
    if(chars!==session.kanaEntered.length) {
      // A contracted kana can be split across input methods. Continue its
      // roman spelling after the already-entered base kana (き + xya).
      const partial=session.kanaEntered.slice(chars), token=tokens[index];
      const base=token?.kana[0], small=token?.kana.slice(1);
      if(!token || !token.kana.startsWith(partial) || !(table.get(base)||[]).length || !(table.get(small)||[]).length)return false;
      prefix=table.get(base)[0];
    }
    const entered=chosen.join('')+prefix;
    session.states=[{index,prefix,entered,chosen}]; session.mode='roman';
  }
  const next=[];
  for(const state of session.states) {
    if(state.index>=session.tokens.length) continue;
    const options=tokenVariants(session.tokens,state.index);
    const entered=state.entered+ch;
    for(const spelling of options) {
      const prefix=state.prefix+ch;
      if(spelling.startsWith(prefix)) {
        if(prefix===spelling) next.push({index:state.index+1,prefix:'',entered,chosen:[...(state.chosen||[]),spelling]});
        else next.push({index:state.index,prefix,entered,chosen:state.chosen||[]});
      }
    }
  }
  const unique=[...new Map(next.map(s=>[`${s.index}:${s.prefix}:${s.entered}`,s])).values()];
  if(!unique.length)return false;
  session.states=unique; session.mode='roman'; session.kanaEntered=''; return true;
}
export function typeKana(session, character) {
  const target=normalizeKana(character); const tokens=session.tokens;
  const expected=tokens.map(t=>t.kana).join('');
  if(session.mode!=='kana') {
    const viable=session.states.slice().sort((a,b)=>b.index-a.index || b.prefix.length-a.prefix.length)[0]||{index:0,chosen:[]};
    const committed=tokens.slice(0,viable.index).map(token=>token.kana).join('');
    session.kanaEntered=committed;
    session.kanaSpellings=[...(viable.chosen||[])];
    session.mode='kana';
  }
  if(!expected.startsWith(session.kanaEntered+target))return false;
  session.kanaEntered+=target;
  return true;
}
export function backspace(session) {
  if(session.mode==='kana') { session.kanaEntered=[...session.kanaEntered].slice(0,-1).join(''); return; }
  if(!session.typed)return;
  const typed=session.typed.slice(0,-1); const fresh={tokens:session.tokens,states:[{index:0,prefix:'',entered:'',chosen:[]}],mode:'roman',kanaEntered:''};
  for(const ch of typed) typeRoman(fresh,ch);
  session.states=fresh.states;
}
export function sessionComplete(session) {
  return session.mode==='kana' ? session.kanaEntered===session.tokens.map(t=>t.kana).join('') : session.states.some(s=>s.index===session.tokens.length);
}
export function sessionDisplay(session) {
  if(session.mode==='kana')return session.tokens.map(t=>t.kana).join('');
  const viable=session.states.slice().sort((a,b)=>b.index-a.index || a.prefix.localeCompare(b.prefix))[0];
  if(!viable)return session.tokens.map((_,index)=>tokenVariants(session.tokens,index)[0]).join('');
  // `entered` already contains every accepted key. Append only the unentered
  // tail of the current token and each later token once.
  let remainder='';
  if(viable.index<session.tokens.length) {
    const spelling=tokenVariants(session.tokens,viable.index)
      .find(candidate=>candidate.startsWith(viable.prefix));
    remainder=(spelling||'').slice(viable.prefix.length);
    remainder+=session.tokens.slice(viable.index+1)
      .map((_,offset)=>tokenVariants(session.tokens,viable.index+1+offset)[0]).join('');
  }
  return viable.entered + remainder;
}
export function sessionProgress(session) {
  return session.mode==='kana' ? session.kanaEntered.length : (session.states.slice().sort((a,b)=>b.index-a.index || b.prefix.length-a.prefix.length)[0]?.entered.length||0);
}
