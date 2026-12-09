import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import CommerceSidebar from '@/components/commerce-sidebar';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) return <main className="commerce-standalone">Supabase is not configured.</main>;
  const [{ data: product }, { data: evidence }, { data: profit }, { data: offers }] =
    await Promise.all([
      supabase.from('commerce_products').select('*').eq('id', id).single(),
      supabase
        .from('commerce_research_evidence')
        .select('*')
        .eq('product_id', id)
        .order('observed_at', { ascending: false }),
      supabase
        .from('commerce_profit_estimates')
        .select('*')
        .eq('product_id', id)
        .order('calculated_at', { ascending: false })
        .limit(1),
      supabase
        .from('commerce_supplier_offers')
        .select('*')
        .eq('product_id', id)
        .order('quoted_at', { ascending: false }),
    ]);
  if (!product) notFound();

  const estimate = profit?.[0];
  const authorizedImage =
    product.image_url && product.image_rights_status === 'authorized' ? product.image_url : null;
  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="search" />
      <section className="commerce-content discovery-content discovery-detail">
        <header className="commerce-detail-header">
          <Link href="/commerce-intelligence">← Back to product search</Link>
          <span className="commerce-status">{product.lifecycle_status.replaceAll('_', ' ')}</span>
        </header>
        <div className="commerce-detail-grid">
          <section className="commerce-detail-main">
            <div className="commerce-detail-title">
              <div className="commerce-product-image general large">
                {authorizedImage ? (
                  <Image src={authorizedImage} alt={product.name} fill unoptimized sizes="168px" />
                ) : (
                  <div className="commerce-image-pending">
                    <span aria-hidden="true">◇</span>
                    <small>
                      {product.image_rights_status === 'rejected'
                        ? 'Image rights rejected'
                        : product.image_url
                          ? 'Image rights need review'
                          : 'No authorized image'}
                    </small>
                  </div>
                )}
              </div>
              <div>
                <p>
                  {product.category || 'Category not specified'} · {product.market}
                </p>
                <h1>{product.name}</h1>
                <p>{product.description || 'No verified description recorded.'}</p>
                {product.image_source_url && (
                  <p>
                    Image source:{' '}
                    <a href={product.image_source_url} rel="noreferrer" target="_blank">
                      {product.image_source_name || 'View provenance'} ↗
                    </a>{' '}
                    · {product.image_rights_status?.replaceAll('_', ' ') || 'unverified'}
                  </p>
                )}
              </div>
            </div>
            <section className="commerce-panel">
              <div className="commerce-panel-heading">
                <div>
                  <p>COMMERCIAL VIEW</p>
                  <h2>Evidence and profitability</h2>
                </div>
              </div>
              {estimate ? (
                <div className="commerce-profit-grid">
                  <article>
                    <span>Estimated contribution</span>
                    <strong>R {Number(estimate.contribution_zar).toFixed(2)}</strong>
                  </article>
                  <article>
                    <span>Contribution margin</span>
                    <strong>{(Number(estimate.contribution_margin) * 100).toFixed(1)}%</strong>
                  </article>
                  <article>
                    <span>Selling price</span>
                    <strong>R {Number(estimate.selling_price_zar).toFixed(2)}</strong>
                  </article>
                </div>
              ) : (
                <div className="commerce-empty compact">
                  <p>No deterministic profit estimate has been recorded.</p>
                </div>
              )}
              {evidence?.length ? (
                <div className="commerce-evidence">
                  {evidence.map((item) => (
                    <article key={item.id}>
                      <div>
                        <strong>{item.source_name}</strong>
                        <small>
                          {item.source_type} · {item.geography || 'Geography not specified'}
                        </small>
                      </div>
                      <p>{item.observation}</p>
                      <span>
                        {item.confidence == null
                          ? 'Confidence pending'
                          : `${item.confidence}% confidence`}
                      </span>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="commerce-empty compact">
                  <p>No evidence observations have been recorded.</p>
                </div>
              )}
            </section>
          </section>
          <aside className="commerce-detail-aside">
            <section className="commerce-panel">
              <p>OPPORTUNITY SCORE</p>
              <strong className="commerce-score">
                {product.opportunity_score == null ? '—' : product.opportunity_score}
              </strong>
              <small>
                {product.confidence_score == null
                  ? 'Confidence pending'
                  : `${product.confidence_score}% confidence`}
              </small>
            </section>
            <section className="commerce-panel">
              <div className="commerce-panel-heading">
                <div>
                  <p>SUPPLIER OFFERS</p>
                  <h2>Verified sourcing</h2>
                </div>
              </div>
              {offers?.length ? (
                offers.map((offer) => (
                  <div className="commerce-offer" key={offer.id}>
                    <strong>
                      {offer.currency} {Number(offer.unit_price).toFixed(2)}
                    </strong>
                    <small>
                      {offer.verification_status} ·{' '}
                      {offer.lead_time_days == null
                        ? 'Lead time pending'
                        : `${offer.lead_time_days} days`}
                    </small>
                  </div>
                ))
              ) : (
                <div className="commerce-empty compact">
                  <p>No supplier offers recorded.</p>
                </div>
              )}
            </section>
          </aside>
        </div>
      </section>
    </main>
  );
}
