'use client';

import { useState } from 'react';

type Props = {
  productName: string;
  title: string;
  description: string;
  category: string;
  keywords: string[];
  specifications: string;
  sellingPoints: string[];
  publicUrl: string;
};

export default function ProductSalesTools({
  productName,
  title,
  description,
  category,
  keywords,
  specifications,
  sellingPoints,
  publicUrl,
}: Props) {
  const [copied, setCopied] = useState(false);

  async function copyUrl() {
    if (!publicUrl) return;
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
  }

  function downloadListingCsv() {
    const row = [
      ['Field', 'Value'],
      ['Product name', productName],
      ['Listing title', title],
      ['Description', description],
      ['Category', category],
      ['Keywords', keywords.join('; ')],
      ['Specifications', specifications],
      ['Selling points', sellingPoints.join('; ')],
      ['Zar Horizon public URL', publicUrl],
      [
        'Amazon submission note',
        'Manual sales channel: paste the public URL only when Amazon Seller Central requires a URL.',
      ],
    ];
    const csv = row
      .map((item) =>
        item
          .map(
            (value) =>
              `"${String(value).replaceAll('"', '""').replaceAll('\r', ' ').replaceAll('\n', ' ')}"`,
          )
          .join(','),
      )
      .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${title || productName || 'product'}-listing.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="commerce-form commerce-form-layout">
      {publicUrl ? (
        <>
          <p className="commerce-form-note">
            Public Zar Horizon product URL:
            <br />
            <a href={publicUrl} rel="noreferrer" target="_blank">
              {publicUrl}
            </a>
          </p>
          <button className="commerce-secondary" onClick={copyUrl} type="button">
            {copied ? 'Copied' : 'Copy public URL'}
          </button>
        </>
      ) : (
        <p className="commerce-form-note">
          Publish the public product page to create a shareable Zar Horizon URL.
        </p>
      )}
      <button
        className="commerce-secondary"
        disabled={!title}
        onClick={downloadListingCsv}
        type="button"
      >
        Download listing CSV
      </button>
      <p className="commerce-form-note">
        This CSV supports your manual Amazon Seller Central workflow. It does not create or submit
        an Amazon listing.
      </p>
    </div>
  );
}
