import Image from 'next/image';
import type { PublicProductPageData } from '@/lib/commerce-intelligence/public-product';

function displayValue(value: unknown) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value === null || value === undefined) return '';
  return JSON.stringify(value);
}

export default function PublicProductPage({ product }: { product: PublicProductPageData }) {
  const publicSpecifications = Object.fromEntries(
    Object.entries(product.specifications).filter(
      ([key]) => key !== 'listingPackage' && key !== 'conceptImage' && key !== 'productDevelopment',
    ),
  );
  return (
    <div className="public-product-page">
      <header className="public-product-brand">
        <strong>ZAR HORIZON</strong>
        <span>Commerce</span>
      </header>
      <section className="public-product-layout">
        <div className="public-product-image">
          {product.imageUrl ? (
            <Image
              alt={product.name}
              fill
              priority
              sizes="(max-width: 760px) 100vw, 50vw"
              src={product.imageUrl}
              unoptimized
            />
          ) : (
            <span>Authorized product image required for publication.</span>
          )}
        </div>
        <article className="public-product-copy">
          <p className="public-product-eyebrow">
            {product.category} · {product.market}
          </p>
          <h1>{product.name}</h1>
          <p className="public-product-description">{product.description}</p>
          {product.targetAudience && <p>Designed for {product.targetAudience}.</p>}
          <strong className="public-product-price">R {product.sellingPriceZar.toFixed(2)}</strong>
          <section className="public-product-section">
            <h2>Specifications</h2>
            <dl>
              {Object.entries(publicSpecifications).map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{displayValue(value)}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="public-product-section">
            <h2>Variations</h2>
            {product.variants.length ? (
              <ul>
                {product.variants.map((variant, index) => (
                  <li key={`${index}-${displayValue(variant)}`}>{displayValue(variant)}</li>
                ))}
              </ul>
            ) : (
              <p>This product is offered without variations.</p>
            )}
          </section>
          <small className="public-product-disclaimer">
            Product information is provided by Zar Horizon. Availability and final terms are
            confirmed at the point of sale.
          </small>
        </article>
      </section>
    </div>
  );
}
