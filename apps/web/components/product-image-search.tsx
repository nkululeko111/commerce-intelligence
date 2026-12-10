'use client';

import Image from 'next/image';
import { useState } from 'react';

type ImageResult = {
  url: string;
  description: string;
  sourceName: string;
  sourceUrl: string;
};

type Props = {
  productId: string;
  productName: string;
  category: string;
  keywords: string[];
  imageUrl: string | null;
  imageSourceName: string | null;
  imageSourceUrl: string | null;
};

export default function ProductImageSearch({
  productId,
  productName,
  category,
  keywords,
  imageUrl,
  imageSourceName,
  imageSourceUrl,
}: Props) {
  const [results, setResults] = useState<ImageResult[]>([]);
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function request(action: 'search' | 'attach' | 'remove', image?: ImageResult) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/commerce-intelligence/products/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          productId,
          category,
          keywords: keywords.join(', '),
          imageUrl: image?.url,
          sourceName: image?.sourceName,
          sourceUrl: image?.sourceUrl,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Image action failed.');
      if (action === 'search') {
        setResults(result.images || []);
        setWarning(result.warning || '');
      } else {
        window.location.reload();
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Image action failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="commerce-form commerce-form-layout">
      {imageUrl ? (
        <div className="commerce-product-image general large">
          <Image alt={productName} fill unoptimized sizes="168px" src={imageUrl} />
        </div>
      ) : (
        <p className="commerce-form-note">No actual product image or concept image is attached.</p>
      )}
      {imageUrl && (
        <p className="commerce-form-note">
          Image source:{' '}
          {imageSourceUrl ? (
            <a href={imageSourceUrl} rel="noreferrer" target="_blank">
              {imageSourceName || 'View source'} ↗
            </a>
          ) : (
            'Source not recorded'
          )}
        </p>
      )}
      <button
        className="commerce-secondary"
        disabled={busy}
        onClick={() => request('search')}
        type="button"
      >
        Search online for product images
      </button>
      {imageUrl && (
        <button
          className="commerce-secondary"
          disabled={busy}
          onClick={() => request('remove')}
          type="button"
        >
          Remove attached image
        </button>
      )}
      {error && <div className="commerce-alert">{error}</div>}
      {warning && <p className="commerce-form-note">{warning}</p>}
      {results.length > 0 && (
        <div className="commerce-product-grid">
          {results.map((image) => (
            <article className="commerce-product-card" key={image.url}>
              <div className="commerce-product-image">
                <Image alt={image.description} fill unoptimized sizes="220px" src={image.url} />
              </div>
              <div className="commerce-product-body">
                <p>{image.description}</p>
                <a href={image.sourceUrl} rel="noreferrer" target="_blank">
                  {image.sourceName} ↗
                </a>
                <button
                  className="commerce-primary"
                  disabled={busy}
                  onClick={() => request('attach', image)}
                  type="button"
                >
                  Attach image
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
