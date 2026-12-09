import Image from 'next/image';
import Link from 'next/link';
import { latestCommerceProfitEstimate, type CommerceProfitEstimate } from '@/lib/commerce-products';

type CommerceProduct = {
  id: string;
  name: string;
  category: string | null;
  market: string;
  source_url: string | null;
  image_url: string | null;
  image_rights_status?: string;
  lifecycle_status: string;
  opportunity_score: number | null;
  confidence_score: number | null;
  is_favorite?: boolean;
  selling_price_zar: number | null;
  commerce_profit_estimates?: CommerceProfitEstimate[];
  commerce_supplier_offers?: Array<{ id: string; verification_status: string }>;
};

function zar(amount: number | null | undefined) {
  return amount == null ? '—' : `R ${Number(amount).toFixed(2)}`;
}

export default function CommerceProductCard({
  product,
  returnTo,
  favoriteAvailable = true,
}: {
  product: CommerceProduct;
  returnTo: string;
  favoriteAvailable?: boolean;
}) {
  const estimate = latestCommerceProfitEstimate(product.commerce_profit_estimates);
  const authorizedImage =
    product.image_url && product.image_rights_status === 'authorized' ? product.image_url : null;
  const verifiedOffers =
    product.commerce_supplier_offers?.filter((offer) => offer.verification_status === 'verified')
      .length ?? 0;
  const imageLabel =
    product.image_rights_status === 'rejected'
      ? 'Image rights rejected'
      : product.image_url
        ? 'Image rights need review'
        : 'No authorized image';

  return (
    <article className="commerce-product-card">
      <div className="commerce-product-image">
        {authorizedImage ? (
          <Image
            alt={product.name}
            fill
            sizes="(max-width: 760px) 90vw, (max-width: 1100px) 45vw, 220px"
            src={authorizedImage}
            unoptimized
          />
        ) : (
          <div className="commerce-image-pending">
            <span aria-hidden="true">◇</span>
            <small>{imageLabel}</small>
          </div>
        )}
        {product.is_favorite && (
          <span className="commerce-favorite-badge" aria-label="Saved to favorites">
            ♥
          </span>
        )}
      </div>
      <div className="commerce-product-body">
        <div className="commerce-card-overline">
          <span className="commerce-status">{product.lifecycle_status.replaceAll('_', ' ')}</span>
          {favoriteAvailable ? (
            <form action="/api/commerce-intelligence/favorites" method="post">
              <input name="product_id" type="hidden" value={product.id} />
              <input name="favorite" type="hidden" value={product.is_favorite ? 'false' : 'true'} />
              <input name="return_to" type="hidden" value={returnTo} />
              <button
                aria-label={
                  product.is_favorite
                    ? `Remove ${product.name} from favorites`
                    : `Add ${product.name} to favorites`
                }
                className={`commerce-favorite-button${product.is_favorite ? ' selected' : ''}`}
                title={product.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
                type="submit"
              >
                {product.is_favorite ? '♥' : '♡'}
              </button>
            </form>
          ) : (
            <span className="commerce-status">Run discovery UI migration</span>
          )}
        </div>
        <Link
          className="commerce-product-title"
          href={`/commerce-intelligence/products/${product.id}`}
        >
          {product.name}
        </Link>
        <p className="commerce-product-market">
          {product.category || 'Category not specified'} · {product.market}
        </p>
        <div className="commerce-product-rating">
          {product.opportunity_score == null
            ? 'Opportunity score pending'
            : `Opportunity ${Number(product.opportunity_score).toFixed(0)}/100`}
          <span aria-hidden="true"> · </span>
          {product.confidence_score == null
            ? 'Confidence pending'
            : `${Number(product.confidence_score).toFixed(0)}% confidence`}
        </div>
        <dl className="commerce-product-economics">
          <div>
            <dt>Supplier cost</dt>
            <dd>{zar(estimate?.supplier_cost_zar)}</dd>
          </div>
          <div>
            <dt>Selling price</dt>
            <dd>{zar(product.selling_price_zar)}</dd>
          </div>
        </dl>
        <div className="commerce-profit-strip">
          <span>{estimate ? 'Estimated contribution' : 'Contribution estimate'}</span>
          <strong>{estimate ? zar(estimate.contribution_zar) : '—'}</strong>
          <b>{estimate ? `${(Number(estimate.contribution_margin) * 100).toFixed(1)}%` : '—'}</b>
        </div>
        <div className="commerce-card-source">
          <span>
            {verifiedOffers > 0
              ? `${verifiedOffers} verified supplier offer${verifiedOffers === 1 ? '' : 's'}`
              : 'No verified supplier offer'}
          </span>
          {product.source_url ? (
            <a href={product.source_url} rel="noreferrer" target="_blank">
              Source ↗
            </a>
          ) : (
            <span>Source pending</span>
          )}
        </div>
      </div>
    </article>
  );
}
