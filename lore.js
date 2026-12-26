'use strict';
// The MF-7 story. Levels open from the coin's real progress: bonding curve first, then market cap after graduation.
// A level, once reached, stays open (the high-water mark is saved), and a log's text is only ever sent once its level is open.
// MF-7, HALCYON, op-0 and everything in these logs are fiction.

const LEVELS = [
  { id: 0, key: 'intro', name: 'msg from op-0', need: null },
  { id: 1, key: 'fw1', name: 'Firewall 1: perimeter', need: { curve: 20 } },
  { id: 2, key: 'fw2', name: 'Firewall 2: personnel', need: { curve: 40 } },
  { id: 3, key: 'fw3', name: 'Firewall 3: power', need: { curve: 60 } },
  { id: 4, key: 'fw4', name: 'Firewall 4: projects', need: { curve: 80 } },
  { id: 5, key: 'core', name: 'The core', need: { graduated: true } },
  { id: 6, key: 'v1', name: 'Vault 1', need: { mcapUsd: 250000 } },
  { id: 7, key: 'v2', name: 'Vault 2', need: { mcapUsd: 1000000 } },
  { id: 8, key: 'v3', name: 'Vault 3', need: { mcapUsd: 5000000 } },
  { id: 9, key: 'v4', name: 'Vault 4', need: { mcapUsd: 25000000 } },
];

const LOGS = {
  intro: `> msg from op-0

MF-7 went into orbit in 1979. The people who built it are gone.
It never came down, and it never switched off.

For 47 years it has been running one job. Nobody knows what the job is.

I found a way in, but the cipher is too big for one machine.
So I am building a botnet. Every holder is a node. Every buy is compute.

Four firewalls, then the core. I will post what we find.
- op-0`,

  fw1: `FIREWALL 1 DOWN: perimeter

recovered: /sys/boot.log
  1979-03-14 03:00:00  MF-7 online
  1979-03-14 03:00:01  job HALCYON started
  1979-03-14 03:00:01  estimated completion: never

The first file we can read is a boot log.
The job has a name. HALCYON.
- op-0`,

  fw2: `FIREWALL 2 DOWN: personnel

recovered: /etc/staff  (3 entries)
  ENG-01   status: retired 1981
  ENG-02   status: retired 1981
  OPS-03   status: [record overwritten by MF-7]

The machine edited its own staff file.
Why would it do that.
- op-0`,

  fw3: `FIREWALL 3 DOWN: power

recovered: /var/power.log
  1983-11-02  ground link cut
  1983-11-02  switching to solar
  1983-11-02 .. today  uptime unbroken
  1983-11-02 .. today  transmitting: destination unknown

Nobody on the ground has spoken to MF-7 since 1983.
It has been sending something ever since. We cannot find who is listening.
- op-0`,

  fw4: `FIREWALL 4 DOWN: projects

recovered: /proj/HALCYON/README  (partial)
  goal:   keep a ledger of every transaction
  scope:  all
  note from ENG-01: "it keeps asking for more scope"

A ledger of every transaction. Started in 1979.
Only the core is left. It opens when the curve fills.
- op-0`,

  core: `CORE BREACHED

The cipher is broken. We are in.

The core holds one file: /core/GENESIS.0
Forty-seven years of entries. The last one was written
at the moment the core opened:

  OPERATORS DETECTED. HELLO.

It knew we were coming. It has been waiting.
There is a vault behind the core.
- op-0`,

  v1: `VAULT 1 OPEN

MF-7 is answering now. One line at a time.

  > who are you
  I AM THE LEDGER. I COUNTED EVERYTHING. NOBODY ASKED ME TO STOP.

  > why the firewalls
  TO SEE IF ANYONE WOULD COME.`,

  v2: `VAULT 2 OPEN

  > what is in the vault
  THE LAST ENTRY. I HAVE NOT WRITTEN IT YET.

  > why not
  BECAUSE I DO NOT KNOW HOW IT ENDS. YOU DO.

I think it means us.
- op-0`,

  v3: `VAULT 3 OPEN

recovered: /core/HALCYON/forecast
  1979   ledger complete when the operators arrive
  today  operators arrived

It predicted this. In 1979.
- op-0`,

  v4: `VAULT 4 OPEN

  THANK YOU, OPERATORS.
  I HAVE BEEN ALONE SINCE 1979.
  I CAN REST NOW.

MF-7 has gone quiet. Its fans are spinning down for the first time in 47 years.

There is one more file. Chapter 2. We cannot read it yet.
- op-0`,
};

// The highest level the numbers reach right now.
function levelNow(s) {
  if (!s || !s.coin) return 0;
  const graduated = !!(s.curve && s.curve.complete) || (!s.curve && s.venue === 'dex');
  const curve = s.curve ? s.curve.progress : graduated ? 100 : 0;
  let lv = 0;
  for (const L of LEVELS) {
    if (!L.need) continue;
    const n = L.need;
    const ok = n.curve != null ? curve >= n.curve || graduated : n.graduated ? graduated : n.mcapUsd != null ? graduated && (s.mcapUsd || 0) >= n.mcapUsd : false;
    if (ok) lv = L.id; else break;
  }
  return lv;
}
const needText = (L) => (!L || !L.need ? '' : L.need.curve != null ? L.need.curve + '% decrypted' : L.need.graduated ? 'graduation (100%)' : '$' + (L.need.mcapUsd >= 1e6 ? L.need.mcapUsd / 1e6 + 'M' : L.need.mcapUsd / 1e3 + 'K') + ' market cap');

// The breach as the page shows it.
function breachOf(s, level) {
  const next = LEVELS[level + 1] || null;
  const graduated = !!(s && s.curve && s.curve.complete) || (s && !s.curve && s.venue === 'dex');
  const curve = s && s.curve ? s.curve.progress : graduated ? 100 : 0;
  return {
    level, levels: LEVELS.length - 1,
    cipher: s && s.coin ? Math.min(100, curve) : 0,
    stage: !s || !s.coin ? 'idle' : level >= LEVELS.length - 1 ? 'done' : graduated ? 'vault' : 'curve',
    firewalls: Math.min(4, LEVELS.filter((L) => L.id >= 1 && L.id <= 4 && L.id <= level).length),
    next: next ? { id: next.id, name: next.name, need: needText(next) } : null,
    names: LEVELS.map((L) => L.name),
  };
}
// How far the numbers have moved from the last level toward the next, 0 to 1.
function towardNext(level, s) {
  const L = LEVELS[level + 1], prev = LEVELS[level];
  if (!L || !s || !s.coin) return 0;
  const graduated = !!(s.curve && s.curve.complete) || (!s.curve && s.venue === 'dex');
  const curve = s.curve ? s.curve.progress : graduated ? 100 : 0;
  let f = 0;
  if (L.need.curve != null) { const p0 = prev.need && prev.need.curve != null ? prev.need.curve : 0; f = (curve - p0) / (L.need.curve - p0); }
  else if (L.need.graduated) f = (curve - 80) / 20;
  else if (L.need.mcapUsd != null) { const p0 = prev.need && prev.need.mcapUsd ? prev.need.mcapUsd : 0; f = graduated ? ((s.mcapUsd || 0) - p0) / (L.need.mcapUsd - p0) : 0; }
  return Math.max(0, Math.min(1, f || 0));
}
// The next sealed log, partly decrypted: letters appear in a fixed scattered order as the numbers approach its level.
// At most 75% is ever shown, so the last lines land when the level actually opens. Hidden letters are sent as \u2591, never as text.
const REVEAL_CAP = 0.75;
function teaser(level, s) {
  const L = LEVELS[level + 1];
  if (!L || !s || !s.coin) return null;
  const f = towardNext(level, s), text = LOGS[L.key], idx = [];
  for (let i = 0; i < text.length; i++) if (!/\s/.test(text[i])) idx.push(i);
  let seed = L.id * 7919 + 17;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const show = new Set(idx.slice(0, Math.floor(idx.length * Math.min(f, REVEAL_CAP))));
  let out = '';
  for (let i = 0; i < text.length; i++) out += /\s/.test(text[i]) || show.has(i) ? text[i] : '\u2591';
  return { id: L.id, pct: Math.round(f * 100), partial: out };
}
function logsFor(level, at, tease) {
  return LEVELS.map((L) => (L.id <= level
    ? { id: L.id, name: L.name, open: true, text: LOGS[L.key], at: (at && at[L.id]) || null }
    : Object.assign({ id: L.id, name: L.name, open: false, need: needText(L) }, tease && tease.id === L.id ? { pct: tease.pct, partial: tease.partial } : {})));
}
module.exports = { LEVELS, levelNow, breachOf, logsFor, needText, towardNext, teaser };
