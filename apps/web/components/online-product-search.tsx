'use client';

import Image from 'next/image';
import { FormEvent, useState } from 'react';

type SearchResult = {
  title: string;
  description: string;
  sourceUrl: string;
  sourceName: string;
  images: string[];
};

export default function OnlineProductSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setWarning('');
    try {
      const response = await fetch('/api/commerce-intelligence/products/online-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Product search failed.');
      setResults(data.results || []);
      setWarning(data.warning || '');
    } catch (searchError) {
      setResults([]);
      setError(searchError instanceof Error ? searchError.message : 'Product search failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="online-product-search" aria-labelledby="online-product-search-title">
      <div className="online-product-search-heading">
        <div>
          <p className="commerce-kicker">LIVE WEB SEARCH</p>
          <h2 id="online-product-search-title">Search products online</h2>
        </div>
      </div>
      <form className="online-product-search-form" onSubmit={search}>
        <label className="sr-only" htmlFor="online-product-query">
          Product
        </label>
        <input
          id="online-product-query"
          maxLength={120}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Try portable blender or running shoes"
          required
          value={query}
        />
        <button className="commerce-primary" disabled={busy} type="submit">
          {busy ? 'Searching...' : 'Search online'}
        </button>
      </form>
      {error && <div className="commerce-alert" role="alert">{error}</div>}
      {warning && <p className="commerce-form-note">{warning}</p>}
      {results.length > 0 && (
        <div className="online-product-results">
          {results.map((result) => (
            <article className="online-product-result" key={result.sourceUrl}>
              {result.images[0] ? (
                <div className="online-product-image">
                  <Image
                    alt={result.title}
                    fill
                    unoptimized
                    sizes="220px"
                    src={result.images[0]}
                  />
                </div>
              ) : (
                <div className="online-product-image online-product-image-empty" aria-hidden="true">
                  ◇
                </div>
              )}
              <div className="online-product-result-body">
                <h3>{result.title}</h3>
                <p>{result.description.slice(0, 180)}</p>
                <a href={result.sourceUrl} rel="noreferrer" target="_blank">
                  {result.sourceName} ↗
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
