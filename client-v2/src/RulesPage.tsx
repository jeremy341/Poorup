interface RulesIndexItem {
  readonly id: string;
  readonly label: string;
  readonly number: string;
}

interface TurnButton {
  readonly id: string;
  readonly label: string;
  readonly disabled: boolean;
}

interface ActiveChapter {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly number: string;
  readonly boardNote: string | null;
  /** Version-controlled book HTML only. The projector never interpolates player, server or route data here. */
  readonly officialRulesHtml: string;
}

export interface RulesPageModel {
  readonly core: readonly RulesIndexItem[];
  readonly more: readonly RulesIndexItem[];
  readonly indexExpanded: boolean;
  readonly chapter: ActiveChapter | null;
  readonly previous: TurnButton;
  readonly next: TurnButton;
}

function ChapterLink({ entry, active }: { entry: RulesIndexItem; active: string | undefined }) {
  const selected = entry.id === active;
  return <button className={'rules-index-link' + (selected ? ' is-active' : '')}
    type="button" data-rules-section={entry.id} aria-current={selected ? 'page' : undefined}>
    <span className="rules-index-number">{entry.number}</span><span>{entry.label}</span>
  </button>;
}

function ChapterTurn({ turn, direction }: { turn: TurnButton; direction: 'previous' | 'next' }) {
  return <button className="btn-dark rules-page-turn" type="button" data-rules-section={turn.id} disabled={turn.disabled}>
    <span aria-hidden="true">{direction === 'previous' ? '‹' : '›'}</span><span className="t-label f11">{turn.label}</span>
  </button>;
}

function EmptyChapter() {
  return <article className="rules-book-page"><div className="rules-book-page-scroll">
    <div className="rules-empty"><span className="t-micro g400">NO MATCH IN THIS MANUAL</span>
      <strong className="t-label f13 g100">Try another phrase.</strong></div>
  </div></article>;
}

export function RulesPage({core, more, indexExpanded, chapter, previous, next}: RulesPageModel) {
  const id = chapter?.id;
  const count = core.length + more.length;
  const moreOpen = more.some(entry => entry.id === id);
  // Changing chapters or folding the index retires the previous controller-owned
  // focus, scroll and transient notice nodes, just like a fresh legacy chapter.
  return <div className="rules-shell" key={String(id) + ':' + indexExpanded}>
    <div className="rules-intro panel noise">
      <div className="rules-intro-icon"><img src="/assets/rules-book.svg" alt="" width="36" height="36" /></div>
      <div className="rules-intro-copy"><h1 className="t-section g100" id="rules-page-title">How to play Poorup</h1>
        <p className="t-body ink-2">Plain rules, one short chapter at a time.</p></div>
      <div className="rules-toolbar"><span className="t-micro ink-3">{count} CHAPTERS</span></div>
    </div>
    <div className="rules-book-spread">
      <aside className={'rules-index panel noise' + (indexExpanded ? ' is-index-open' : '')} aria-label="Rules sections">
        <div className="rules-index-head"><span className="t-micro g400">CONTENTS</span>
          <button className="btn-dark rules-chapters-toggle" type="button" data-rules-chapters-toggle=""
            aria-controls="rules-index-nav" aria-expanded={indexExpanded}>
            <span className="t-label f11">{indexExpanded ? 'CLOSE CHAPTERS' : 'CHAPTERS'}</span>
            <span className="t-micro ink-3">{count}</span></button></div>
        <nav className="rules-index-nav" id="rules-index-nav" aria-label="Rules chapters">
          {core.map(entry => <ChapterLink key={entry.id} entry={entry} active={id} />)}
          <details className="rules-more" open={moreOpen}>
            <summary className="t-label f11">MORE SYSTEMS · {more.length}</summary>
            {more.map(entry => <ChapterLink key={entry.id} entry={entry} active={id} />)}
          </details>
        </nav>
      </aside>
      {chapter ? <article className="rules-book-page noise" aria-labelledby="rules-book-page-heading">
        <div className="rules-book-page-scroll thin-scroll" id="rules-book-page-scroll">
          <span id={'rules-' + chapter.id} />
          <div className="rules-article-head"><div><h2 className="t-section g100" id="rules-book-page-heading" tabIndex={-1}>{chapter.title}</h2>
            <p className="t-body ink-2 rules-article-summary">{chapter.summary}</p></div></div>
          {chapter.boardNote && <div className="rules-inline-note"><span className="t-micro g400">ACTIVE BOARD</span><span className="t-body ink-2">{chapter.boardNote}</span></div>}
          {/* Trusted, in-repo editorial HTML shared with the crawlable no-JS edition.
              The dynamic board name, URL selection and other state are rendered as ordinary text. */}
          <div className="rules-article-body" dangerouslySetInnerHTML={{__html:chapter.officialRulesHtml}} />
        </div>
        <footer className="rules-book-page-footer"><ChapterTurn turn={previous} direction="previous" />
          <span className="t-micro ink-3">{chapter.number} / {String(count).padStart(2, '0')}</span>
          <ChapterTurn turn={next} direction="next" /></footer>
      </article> : <EmptyChapter />}
    </div>
  </div>;
}
