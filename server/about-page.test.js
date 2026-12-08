// The /about page is plain server-rendered HTML that explains the game, carries
// the FAQ as structured data only when indexing is configured, and never claims
// to be (or to be affiliated with) the brands it is compared to.
import assert from 'node:assert/strict';
import { renderAboutPage, ABOUT_FAQ } from './aboutPage.js';
import { renderAboutContent } from '../public/clientAboutContent.js';
import { aboutMarkdown } from './seoFiles.js';

const live = renderAboutPage({ origin: 'https://play.example' });
assert.match(live, /id="view-about"/, 'About belongs to the application shell');
assert.match(live, /id="about-page-content"/, 'the public reading surface contains server-rendered content');
assert.match(live, /<h1[^>]*>About Poorup<\/h1>/, 'the heading identifies the project');
assert.match(live, /Monopoly-style/, 'the game genre stays explained');
assert.match(live, /<title>About Poorup/, 'its own title');
assert.match(live, /rel="canonical" href="https:\/\/play\.example\/about"/);
assert.match(live, /name="robots" content="index,follow[^"]*"/);
assert.match(live, /og:image" content="https:\/\/play\.example\/assets\/social\/poorup-og-1200x630\.png"/);
assert.match(live, /href="\/rules"/, 'links to the rules');
assert.match(live, /href="\/"[^>]*data-play-now[^>]*>Play Now</, 'links to the game and opens Join Room');
assert.ok(live.includes(renderAboutContent()), 'the public page contains the shared content without client rendering');
for (const id of ['about-heading', 'about-project', 'about-project-title', 'about-features', 'about-features-title', 'about-credits', 'about-credits-title', 'about-faq', 'about-faq-title']) {
  assert.equal([...live.matchAll(new RegExp(`id="${id}"`, 'g'))].length, 1, `${id} remains a unique anchor`);
}
for (const id of ['about-project', 'about-features', 'about-credits', 'about-faq']) {
  // Exactly one link per section: browser tests target `a[href="#id"]` with strict locators.
  assert.equal([...live.matchAll(new RegExp(`href="#${id}"`, 'g'))].length, 1, `${id} has exactly one link, in the section navigation`);
}
assert.match(live, /<a href="\/llms\.txt">AI summary \(llms\.txt\)<\/a>/, 'the AI summary remains a visible link');
assert.match(live, /<noscript><p class="about-static-note">/, 'the static page explains the JavaScript requirement for play');

// How to get started is explained once, on the admission ticket in the masthead: the
// project text no longer repeats it and there is no pull quote. The ledger keeps a
// column shape its ruled rows can hold.
assert.doesNotMatch(live, /about-pull/, 'the page carries no pull quote repeating the project text');
assert.equal((live.match(/a name and a room code/gi) || []).length, 1, 'the start instruction is written once');
assert.doesNotMatch(live, /enough to start/i, 'the project text does not repeat the start instruction');
assert.match(live, /<p class="about-rider">Know Monopoly or Richup\.io\?/, 'the ledger keeps its closing line of small print');
const ledgerRows = (live.match(/<ul class="about-feature-list"[^>]*>([\s\S]*?)<\/ul>/)?.[1].match(/<li>/g) || []).length;
assert.ok(ledgerRows >= 1 && ledgerRows <= 8, `the feature ledger holds ${ledgerRows} rows within its column shape`);

// The admission ticket is the accessible home of the start instructions: a labelled
// section with a heading and a plain list, free of links and focus stops. Only its
// printed furniture (the head, the stub code, the dice) is hidden from assistive
// technology, and every claim other than the start requirement is backed by visible
// copy elsewhere on the page.
const content = renderAboutContent();
const tickets = [...content.matchAll(/<section class="about-ticket" aria-labelledby="about-ticket-title">([\s\S]*?)<\/section>/g)];
assert.equal(tickets.length, 1, 'the page has one admission ticket');
const [ticketHtml, ticketBody] = tickets[0];
assert.doesNotMatch(content.match(/<section class="about-ticket"[^>]*>/)[0], /aria-hidden/, 'the ticket itself is exposed to assistive technology');
assert.match(ticketBody, /^<h2 id="about-ticket-title" class="sr-only">How to get started<\/h2>/, 'the ticket is named by a heading');
assert.doesNotMatch(ticketBody, /<(a|button|input|summary)\b|tabindex|href=/i, 'the ticket holds nothing focusable or navigable');
assert.doesNotMatch(ticketBody, /<div/i, 'the ticket nests no div');
const hidden = [...ticketBody.matchAll(/<(p|svg)\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g)].map(match => match[0]);
assert.equal(hidden.length, 3, 'only the head, the stub and the dice are hidden from assistive technology');
const exposed = hidden.reduce((html, part) => html.replace(part, ''), ticketBody);
for (const text of ['ADMIT ONE', 'ROOM CODE']) assert.ok(hidden.some(part => part.includes(text)) && !exposed.includes(text), `"${text}" is decoration`);
for (const fact of ['FREE', 'In your browser. Nothing to download.', '2–4 players, 6 on Metro', 'A name and a room code', 'Optional', 'Computer players']) {
  assert.ok(exposed.includes(fact), `"${fact}" is read by assistive technology`);
}
assert.match(exposed, /<span>To start<\/span> <strong>A name and a room code<\/strong>/, 'each fact keeps a space between label and value');
const ticketClaims = new Map([
  ['FREE', [/free property-trading board game/]],
  ['In your browser. Nothing to download.', [/runs in your browser|play in your browser/, /nothing to download/i]],
  ['2–4 players, 6 on Metro', [/two to four players/i, /up to six on the larger Metro board/i]],
  ['Optional', [/an account is optional/i]],
  ['Computer players', [/filled with computer players/i]]
]);
const withoutTicket = content.replace(ticketHtml, '');
for (const [claim, patterns] of ticketClaims) {
  for (const pattern of patterns) assert.match(withoutTicket, pattern, `"${claim}" is backed by visible copy outside the ticket`);
}

// The turn track shows the five beats of a turn in plain sight, under its own h3,
// and the heading outline never skips a level.
assert.match(content, /<h3 id="about-how-title">How a game of Poorup plays<\/h3>\s*<ol class="about-steps" role="list" aria-labelledby="about-how-title">/, 'the turn track is a visible, labelled list');
const beats = content.split('<ol class="about-steps"')[1]?.split('</ol>')[0].match(/<li><strong>[^<]+\.<\/strong> <span>[^<]+<\/span><\/li>/g) || [];
assert.equal(beats.length, 5, 'the turn track holds five beats');
assert.doesNotMatch(content, /<details[^>]*>\s*<summary>How a game/, 'the turn track is no longer tucked into a disclosure');
const levels = [...content.matchAll(/<h([1-6])\b/g)].map(match => Number(match[1]));
assert.equal(levels.filter(level => level === 1).length, 1, 'one h1');
levels.reduce((previous, level) => {
  assert.ok(level <= previous + 1, `an h${level} may not follow h${previous}`);
  return level;
}, 0);

// The Markdown copy keeps the ticket's start instructions, drops its printed furniture
// and keeps the turn track as a numbered list.
const markdown = aboutMarkdown();
assert.doesNotMatch(markdown, /ADMIT ONE|ROOM CODE/, 'the ticket furniture stays out of the Markdown copy');
assert.match(markdown, /## How to get started\n\n\*\*FREE\*\*[\s\S]*- To start \*\*A name and a room code\*\*/, 'the Markdown copy keeps how to get started');
assert.match(markdown, /### How a game of Poorup plays\n\n1\. \*\*Roll and move\.\*\* On your turn/, 'the turn track becomes a numbered list');

// FAQ: every visible answer is in the structured data, and vice versa.
const ld = [...live.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)].map(match => JSON.parse(match[1]));
const faq = ld.find(entry => entry['@type'] === 'FAQPage');
assert.ok(faq, 'FAQPage structured data');
assert.equal(faq.mainEntity.length, ABOUT_FAQ.length);
for (const item of ABOUT_FAQ) {
  assert.ok(live.includes(item.question.replace(/&/g, '&amp;')), `the page shows "${item.question}"`);
  const escapedAnswer = item.answer.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  assert.ok(live.includes(escapedAnswer), `the page contains the answer to "${item.question}"`);
  assert.ok(faq.mainEntity.some(entry => entry.name === item.question && entry.acceptedAnswer.text === item.answer));
}

// Honest about other brands.
assert.match(live, /not affiliated with Hasbro/i);
assert.match(live, /Richup\.io/);
assert.doesNotMatch(live, /official|licensed|the real Monopoly/i, 'no claim of being the real thing');

// Unconfigured deploys stay out of search and send no structured data.
const dark = renderAboutPage({});
assert.match(dark, /name="robots" content="noindex,nofollow"/);
assert.doesNotMatch(dark, /application\/ld\+json/);
assert.doesNotMatch(dark, /rel="canonical"/);

// Untrusted text never lands unescaped.
assert.doesNotMatch(renderAboutPage({ origin: 'https://play.example', description: '<script>alert(1)</script>' }).replace(/<script type="application\/ld\+json">[^<]*<\/script>/g, ''), /<script>alert/);

// Operator text with replacement patterns ($&, $') is copied verbatim, in the page and the FAQ data.
{
  const odd = renderAboutPage({ origin: 'https://play.example', description: "Win $& pay $' rent" });
  assert.equal(odd.match(/<\/head>/gi).length, 1, 'the page is not spliced into the description');
  assert.match(odd, /content="Win \$&amp; pay \$' rent"/);
  const stub = renderAboutPage({ origin: 'https://play.example', indexHtml: '<html><head><title>T</title></head><body><!-- about-content --></body></html>' });
  assert.match(stub, /FAQPage/);
}

console.log('about page: passed');
