// The database loader: how a record becomes a date label, a byline, a venue
// line and a set of links. Every renderer goes through these.

import { describe, expect, it } from 'vitest';
import {
  items,
  byType,
  resolve,
  authorPosition,
  venueUrl,
  softwarePapers,
  softwareUsed,
  displayName,
  authors,
  venueLine,
  dateLabel,
  links,
  relKey,
  positionStops,
  money,
  primaryLink,
} from '../src/lib/data.js';

describe('the database', () => {
  it('loads every item', () => {
    expect(items.length).toBeGreaterThan(150);
  });

  it('sorts newest first, with work in preparation ahead of it', () => {
    // The year on an in-preparation paper is a guess, so it does not compete
    // with dates that actually happened.
    const dated = items.filter((i) => i.status !== 'in-prep');
    const starts = dated.map((i) => i.date?.start ?? '');
    expect([...starts].sort().reverse()).toEqual(starts);

    const lastInPrep = items.findLastIndex((i) => i.status === 'in-prep');
    const firstDated = items.findIndex((i) => i.status !== 'in-prep');
    expect(lastInPrep).toBeLessThan(firstDated);
  });

  it('resolves an item by id', () => {
    expect(resolve('mit-postdoc')?.type).toBe('position');
    expect(resolve('no-such-item')).toBeUndefined();
  });
});

describe('dateLabel', () => {
  it('gives the year for a single date', () => {
    expect(dateLabel({ date: { start: '2019' } })).toBe('2019');
    expect(dateLabel({ date: { start: '2024-02' } })).toBe('2024');
  });

  it('spells the month only when asked, and only when there is one', () => {
    expect(dateLabel({ date: { start: '2024-02' } }, { month: true })).toBe('Feb 2024');
    expect(dateLabel({ date: { start: '2019' } }, { month: true })).toBe('2019');
  });

  it('keeps a range to years, even when asked for months', () => {
    const range = { date: { start: '2018-09', end: '2024-06' } };
    expect(dateLabel(range)).toBe('2018 – 2024');
    expect(dateLabel(range, { month: true })).toBe('2018 – 2024');
  });

  it('leaves an open range open', () => {
    expect(dateLabel({ date: { start: '2021', present: true } })).toBe('2021 –');
  });

  it('will not put a year on work in preparation', () => {
    expect(dateLabel({ date: { start: '2026' }, status: 'in-prep' })).toBe('In Prep');
  });
});

describe('authors', () => {
  const paper = {
    authors: [
      { family: 'Wu', given: 'Sirui' },
      { family: 'Starkman', given: 'Nathaniel', me: true },
      { family: 'Pearson', given: 'Sarah' },
    ],
  };

  it('abbreviates given names', () => {
    expect(displayName({ family: 'Starkman', given: 'Nathaniel' })).toBe('N. Starkman');
    expect(displayName({ family: 'Price-Whelan', given: 'Adrian M.' })).toBe('A. M. Price-Whelan');
  });

  it('marks the owner so a renderer can bold them', () => {
    expect(authors(paper).shown.filter((a) => a.me)).toHaveLength(1);
  });

  it('truncates with et al. past the limit', () => {
    expect(authors(paper, 2).shown).toHaveLength(2);
    expect(authors(paper, 2).etal).toBe(true);
    expect(authors(paper, 9).etal).toBe(false);
  });

  it('elides to the owner rather than cutting them off', () => {
    const long = { authors: [...'ABCDE'].map((f) => ({ family: f, given: 'X' })) };
    long.authors.splice(3, 0, { family: 'Starkman', given: 'Nathaniel', me: true });
    const names = (max) => authors(long, max).shown.map((a) => a.name);
    expect(names(2)).toEqual(['X. A', '…', 'N. Starkman']);
    expect(authors(long, 2).etal).toBe(true);           // D and E follow
    expect(names(4)).toEqual(['X. A', 'X. B', 'X. C', 'N. Starkman']);
    expect(names(1)).toEqual(['…', 'N. Starkman']);       // room for mine alone
    const filled = (max) => authors(long, max, { fill: true }).shown.map((a) => a.name);
    expect(filled(3)).toEqual(['X. A', 'X. B', '…', 'N. Starkman']);   // three names, as asked
    expect(filled(2)).toEqual(names(2));
    expect(filled(1)).toEqual(names(1));
    long.authors.splice(4);                              // owner now last
    expect(authors(long, 2).etal).toBe(false);
  });

  it('points a co-author at their ORCID', () => {
    // Jo Bovy, whose ORCID was confirmed from his own claim on this paper.
    const bovy = authors(resolve('pal5-gaia-dr2')).shown.find((a) => a.name.endsWith('Bovy'));
    expect(bovy.url).toBe('https://orcid.org/0000-0001-6855-442X');
  });

  it('does not self-link the owner', () => {
    // His ORCID is in the CV header; a self-link in every byline is noise.
    const me = authors(resolve('pal5-gaia-dr2')).shown.find((a) => a.me);
    expect(me.url).toBeNull();
  });

  it('leaves a co-author with no ORCID unlinked rather than guessing', () => {
    // D. Scott on the Euclid paper: initials too common to identify.
    const scott = authors(resolve('euclid-eggs-pilot'), 20).shown.find((a) => a.name.endsWith('Scott'));
    expect(scott.url).toBeNull();
  });
});

describe('venueLine', () => {
  it('joins journal, volume and pages', () => {
    expect(venueLine({ venue: { journal: 'ApJ', volume: '980', pages: '253' } }))
      .toBe('ApJ 980, 253');
  });

  it('copes with a journal alone', () => {
    expect(venueLine({ venue: { journal: 'ApJ' } })).toBe('ApJ');
  });
});

describe('links', () => {
  it('synthesises ADS from a bibcode', () => {
    const out = links({ bibcode: '2022ApJ...935..167A' });
    expect(out.find((l) => l.label === 'ADS').url).toContain('2022ApJ...935..167A');
  });

  it('synthesises the preprint from an arXiv id', () => {
    const out = links({ arxiv: '2410.21174' });
    const pre = out.find((l) => l.rel === 'preprint');
    expect(pre.label).toBe('arXiv:2410.21174');
    expect(pre.url).toBe('https://arxiv.org/abs/2410.21174');
  });

  it('does not invent a second preprint when the record already has one', () => {
    const out = links({
      arxiv: '2410.21174',
      links: [{ rel: 'preprint', url: 'https://example.org', label: 'given' }],
    });
    expect(out.filter((l) => l.rel === 'preprint')).toHaveLength(1);
  });

  it('names a paper link by its DOI, so it is not the bare word "paper"', () => {
    const out = links({
      doi: '10.1093/mnras/stad1166',
      links: [{ rel: 'paper', url: 'https://doi.org/10.1093/mnras/stad1166' }],
    });
    expect(out.find((l) => l.rel === 'paper').label).toBe('10.1093/mnras/stad1166');
  });

  it('leaves an explicit label alone', () => {
    const out = links({ links: [{ rel: 'paper', url: 'https://x.test', label: 'JOSS review' }] });
    expect(out[0].label).toBe('JOSS review');
  });

  it('orders the paper before ADS before the preprint before the code', () => {
    const out = links({
      bibcode: '2022ApJ...935..167A',
      arxiv: '2206.14220',
      links: [{ rel: 'code', url: 'https://github.test' }, { rel: 'paper', url: 'https://journal.test' }],
    });
    expect(out.map(relKey)).toEqual(['paper', 'ads', 'preprint', 'code']);
  });
});

describe('byType', () => {
  it('filters, and every type in the database is one the schema allows', () => {
    expect(byType('publication').every((i) => i.type === 'publication')).toBe(true);
    expect(byType('publication', 'software').length)
      .toBe(byType('publication').length + byType('software').length);
  });
});

describe('authorPosition', () => {
  it('derives from where the owner sits in the author list', () => {
    expect(authorPosition(resolve('pal5-gaia-dr2'))).toBe(1);
    expect(authorPosition(resolve('pinns-mnras'))).toBe(2);
    expect(authorPosition(resolve('galactic-amnesia'))).toBe(4);
  });

  it('counts the Euclid paper as first-author', () => {
    // The motivating case. It prints as "Euclid Collaboration, N. Starkman, …",
    // but `collaboration` is its own field and takes no author slot, so the
    // derivation is right without an override.
    const euclid = resolve('euclid-eggs-pilot');
    expect(euclid.collaboration).toBeTruthy();
    expect(euclid.authorPosition).toBeUndefined();
    expect(authorPosition(euclid)).toBe(1);
  });

  it('lets a record override the derivation by name', () => {
    for (const [name, n] of [['first', 1], ['second', 2], ['third', 3], ['fourth', 4]]) {
      expect(authorPosition({ authorPosition: name, authors: [{}, {}, { me: true }] })).toBe(n);
    }
  });

  it('takes a number beyond the fourth', () => {
    expect(authorPosition({ authorPosition: 9, authors: [{ me: true }] })).toBe(9);
  });

  it('is null when the owner is not an author', () => {
    expect(authorPosition({ authors: [{ family: 'Someone' }] })).toBeNull();
    expect(authorPosition({})).toBeNull();
  });
});

describe('venueUrl', () => {
  it('points a published paper at its article', () => {
    // The curated `paper` link wins: it is the publisher's own reader.
    expect(venueUrl(resolve('stream-members-only')))
      .toBe('https://iopscience.iop.org/article/10.3847/1538-4357/ad94f2');
  });

  it('falls back to the DOI when there is no curated link', () => {
    expect(venueUrl(resolve('astropy-v5-paper'))).toBe('https://doi.org/10.3847/1538-4357/ac7c74');
  });

  it('gives an unpublished paper no article link, because there is no article', () => {
    expect(venueUrl(resolve('pinns-mnras'))).toBeNull();
  });

  it('never points a venue at an arXiv DOI', () => {
    // euclid-eggs-pilot carries 10.48550/arXiv.… — a preprint DOI. Linking the
    // journal name to it would assert a publication that has not happened.
    const euclid = resolve('euclid-eggs-pilot');
    expect(euclid.doi).toMatch(/^10\.48550\//);
    expect(venueUrl(euclid)).toBeNull();
  });

  it('does not send a venue to ADS, which is a record about the paper', () => {
    for (const p of byType('publication')) {
      expect(venueUrl(p) ?? '').not.toContain('adsabs');
    }
  });

  it('links every published paper that names a venue', () => {
    const missing = byType('publication')
      .filter((p) => p.status === 'published' && (p.venue?.journal || p.venue?.booktitle))
      .filter((p) => !venueUrl(p));
    expect(missing.map((p) => p.id)).toEqual([]);
  });
});

describe('softwareUsed', () => {
  it('lists the packages the papers used, most-used first', () => {
    const used = softwareUsed(['potamides-apj', 'pinns-mnras'].map(resolve)).map((s) => s.id);
    // galax and unxt in both; potamides, coordinax and galactoPINNs in one.
    expect(used.slice(0, 2)).toEqual(['galax', 'unxt']);
    expect(new Set(used)).toEqual(new Set(['galax', 'unxt', 'potamides', 'coordinax', 'galactopinns']));
  });

  it('leads with a paper\'s main package, the one it names first', () => {
    expect(softwareUsed([resolve('potamides-apj')]).map((s) => s.id)).toEqual(['potamides', 'galax', 'coordinax', 'unxt']);
    expect(softwareUsed([resolve('pinns-mnras')])[0].id).toBe('galactopinns');
  });

  it('skips a ref that is not software', () => {
    expect(softwareUsed([{ refs: ['potamides-apj'] }, {}])).toEqual([]);
  });
});

describe('softwarePapers', () => {
  it('follows a package\'s ref to its paper', () => {
    for (const id of ['unxt', 'astropy', 'trackstream', 'macro-lightning-code']) {
      expect(softwarePapers(resolve(id)), id).not.toEqual([]);
    }
  });

  it('prefers the article at the journal over ADS or the preprint', () => {
    // This used to send Astropy to ADS and macro_lightning to arXiv.
    expect(softwarePapers(resolve('astropy'))[0].url).toBe('https://doi.org/10.3847/1538-4357/ac7c74');
    expect(softwarePapers(resolve('macro-lightning-code'))[0].url).toContain('journals.aps.org');
  });

  it('falls back to what exists when the paper is not published', () => {
    const [p] = softwarePapers(resolve('phasecurvefit'));
    expect(p.status).toBe('submitted');
    expect(p.url).toBeTruthy();
  });

  it('does not call a package published because it refs another package', () => {
    // coordinax refs unxt — a sibling, not a paper.
    const coordinax = resolve('coordinax');
    expect(coordinax.refs).toContain('unxt');
    expect(softwarePapers(coordinax)).toEqual([]);
  });

  it('is empty for a package with no refs at all', () => {
    expect(softwarePapers(resolve('quax'))).toEqual([]);
    expect(softwarePapers({})).toEqual([]);
  });

  it('finds exactly the packages that have one', () => {
    const withPaper = byType('software').filter((s) => softwarePapers(s).length).map((s) => s.id).sort();
    expect(withPaper).toEqual(
      ['astropy', 'galactopinns', 'macro-lightning-code', 'phasecurvefit', 'potamides', 'trackstream', 'unxt'],
    );
  });

  it('dates each paper by its own year, apart from the repository', () => {
    // The package's date is when the repo started; the paper's is its own.
    const [p] = softwarePapers(resolve('macro-lightning-code'));
    expect(p.year).toBe(String(resolve('macro-lightning').date.start).slice(0, 4));
    expect(p.label).toBe(`paper ${p.year}`);
  });

  it('lists every paper a package refs, oldest first', () => {
    const sw = { refs: ['unxt-joss', 'macro-lightning'] };
    expect(softwarePapers(sw).map((p) => p.id)).toEqual(['macro-lightning', 'unxt-joss']);
  });
});

describe('positionStops', () => {
  const at = (...ns) => ns.map((n) => ({ authorPosition: n }));

  it('keeps only stops that cut the list', () => {
    // 1 and 2 each admit more papers; 3 admits nothing new; 4 admits them all.
    expect(positionStops(at(1, 2, 2, 4)).map((s) => s.n)).toEqual([1, 2]);
  });

  it('counts what each stop admits', () => {
    expect(positionStops(at(1, 1, 3, 9))).toEqual([{ n: 1, count: 2 }, { n: 3, count: 3 }]);
  });

  it('offers nothing when every paper is first-author, or there are none', () => {
    expect(positionStops(at(1, 1))).toEqual([]);
    expect(positionStops([])).toEqual([]);
  });

  it('ignores items with no position', () => {
    expect(positionStops([...at(1, 2), {}, { authors: [] }]).map((s) => s.n)).toEqual([1]);
  });
});

describe('money', () => {
  it('formats a figure, a range and an annual amount', () => {
    expect(money({ currency: 'USD', value: 120000 })).toBe('USD 120,000');
    expect(money({ currency: 'CAD', value: 20000, valueMax: 30000, perAnnum: true }))
      .toBe('CAD 20,000\u201330,000 p.a.');
  });

  it('formats unit-bearing allocations after the value', () => {
    expect(money({ unit: 'hours', value: 13.6 })).toBe('13.6 hours');
    expect(money({ unit: 'hours', value: 13.6 }, 'us')).toBe('13.6 hours');
  });

  it('writes the currency as asked: US$ and CA$, or $ and CA$, a code where there is no sign', () => {
    const usd = { currency: 'USD', value: 360000 };
    const cad = { currency: 'CAD', value: 20000, valueMax: 30000, perAnnum: true };
    expect(money(usd, 'us')).toBe('US$360,000');
    expect(money(cad, 'us')).toBe('CA$20,000\u201330,000 p.a.');
    expect(money(usd, 'dollar')).toBe('$360,000');
    expect(money(cad, 'dollar')).toBe('CA$20,000\u201330,000 p.a.');
    expect(money({ currency: 'EUR', value: 5 }, 'us')).toBe('EUR 5');
    expect(money(usd, 'nope')).toBe('USD 360,000');
    expect(money(usd)).toBe('USD 360,000');
  });

  it('is null when there is no amount', () => {
    expect(money(undefined)).toBeNull();
  });
});

describe('primaryLink', () => {
  it('prefers the article, then the preprint', () => {
    const both = { links: [{ rel: 'code', url: 'c' }, { rel: 'preprint', url: 'p' }, { rel: 'paper', url: 'a' }] };
    expect(primaryLink(both).url).toBe('a');
    expect(primaryLink({ arxiv: '2401.00001' }).rel).toBe('preprint');
  });

  it('never takes the ADS record ahead of the article or the preprint', () => {
    const bib = '2026arXiv260618386M';
    expect(primaryLink({ status: 'submitted', bibcode: bib, arxiv: '2606.18386' }).rel).toBe('preprint');
    expect(primaryLink({ status: 'published', bibcode: bib, doi: '10.3847/x' }).url).toBe('https://doi.org/10.3847/x');
    expect(primaryLink({ status: 'submitted', bibcode: bib }).label).toBe('ADS');
    expect(softwarePapers(resolve('galactopinns'))[0].url).not.toMatch(/adsabs/);
  });

  it('will not fall back to code', () => {
    expect(primaryLink({ links: [{ rel: 'code', url: 'c' }] })).toBeNull();
  });
});

describe('venueLine, short', () => {
  it('names every journal in data/ short, and keeps the rest of the line', () => {
    const withVenue = items.filter((i) => i.venue?.journal || i.venue?.booktitle);
    for (const i of withVenue) expect(venueLine(i, { short: true }), i.id).not.toBe(venueLine(i));
    const apj = { venue: { journal: 'The Astrophysical Journal', volume: '979', pages: '155' } };
    expect(venueLine(apj, { short: true })).toBe('ApJ 979, 155');
    expect(venueLine({ venue: { journal: 'Unheard Of' } }, { short: true })).toBe('Unheard Of');
  });
});
