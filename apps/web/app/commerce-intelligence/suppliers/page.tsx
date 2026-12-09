import CommerceSidebar from '@/components/commerce-sidebar';
import { isMissingSchemaColumn } from '@/lib/commerce-schema';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type SupplierFormRecord = {
  id?: string;
  name?: string | null;
  country?: string | null;
  website?: string | null;
  contact?: string | null;
  contact_person?: string | null;
  email?: string | null;
  telephone?: string | null;
  product_categories?: string[] | null;
  payment_terms?: string | null;
  certifications?: string[] | null;
  reliability_status?: string | null;
  notes?: string | null;
};

function SupplierFields({ supplier }: { supplier?: SupplierFormRecord }) {
  return (
    <>
      {supplier?.id && <input name="id" type="hidden" value={supplier.id} />}
      <label>
        Company name
        <input defaultValue={supplier?.name ?? ''} maxLength={240} name="name" required />
      </label>
      <label>
        Country
        <input defaultValue={supplier?.country ?? ''} maxLength={120} name="country" />
      </label>
      <label>
        Website
        <input defaultValue={supplier?.website ?? ''} maxLength={2000} name="website" type="url" />
      </label>
      <label>
        Contact person
        <input
          defaultValue={supplier?.contact_person ?? ''}
          maxLength={240}
          name="contact_person"
        />
      </label>
      <label>
        Email
        <input defaultValue={supplier?.email ?? ''} maxLength={320} name="email" type="email" />
      </label>
      <label>
        Telephone
        <input defaultValue={supplier?.telephone ?? ''} maxLength={80} name="telephone" />
      </label>
      <label>
        Product categories (comma separated)
        <input
          defaultValue={supplier?.product_categories?.join(', ') ?? ''}
          maxLength={2000}
          name="product_categories"
        />
      </label>
      <label>
        Payment terms
        <textarea
          defaultValue={supplier?.payment_terms ?? ''}
          maxLength={1000}
          name="payment_terms"
        />
      </label>
      <label>
        Certifications (comma separated)
        <input
          defaultValue={supplier?.certifications?.join(', ') ?? ''}
          maxLength={2000}
          name="certifications"
        />
      </label>
      <label>
        Notes
        <textarea defaultValue={supplier?.notes ?? ''} maxLength={4000} name="notes" />
      </label>
    </>
  );
}

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; review?: string; qualification?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) return <main className="commerce-standalone">Supabase is not configured.</main>;

  const [
    { data: suppliers, error: supplierError },
    { data: products, error: productError },
    { data: offers, error: offerError },
    { data: qualificationReviews, error: qualificationSchemaError },
    { error: schemaError },
    { error: reviewSchemaError },
  ] = await Promise.all([
    supabase.from('commerce_suppliers').select('*').order('created_at', { ascending: false }),
    supabase.from('commerce_products').select('id,name').order('name'),
    supabase
      .from('commerce_supplier_offers')
      .select('*, commerce_products(name)')
      .order('quoted_at', { ascending: false })
      .limit(300),
    supabase
      .from('commerce_supplier_qualification_reviews')
      .select('*')
      .order('reviewed_at', { ascending: false })
      .limit(300),
    supabase
      .from('commerce_suppliers')
      .select(
        'contact_person,email,telephone,product_categories,payment_terms,certifications,notes',
        { head: true },
      )
      .limit(0),
    supabase.from('commerce_verification_reviews').select('id', { head: true }).limit(0),
  ]);
  const error = supplierError || productError || offerError;
  const foundationReady = !schemaError;
  const foundationMissing = isMissingSchemaColumn(schemaError);

  return (
    <main className="commerce-shell discovery-shell">
      <CommerceSidebar active="suppliers" />
      <section className="commerce-content discovery-content">
        <header className="commerce-header">
          <div>
            <p>SOURCING DIRECTORY</p>
            <h1>Suppliers</h1>
          </div>
          {foundationReady && (
            <details className="commerce-create">
              <summary>＋ Add supplier</summary>
              <form
                action="/api/commerce-intelligence/suppliers"
                className="commerce-form"
                method="post"
              >
                <SupplierFields />
                <button className="commerce-primary" type="submit">
                  Save supplier
                </button>
              </form>
            </details>
          )}
        </header>
        {params.saved === '1' && (
          <div className="commerce-alert commerce-success" role="status">
            Supplier information saved.
          </div>
        )}
        {params.saved === 'quote' && (
          <div className="commerce-alert commerce-success" role="status">
            Supplier quote saved as unverified. Confirm its source before relying on the price.
          </div>
        )}
        {params.review === 'updated' && (
          <div className="commerce-alert commerce-success" role="status">
            Supplier quote review saved to the verification history.
          </div>
        )}
        {params.qualification && (
          <div className="commerce-alert commerce-success" role="status">
            {params.qualification === 'qualified'
              ? 'Supplier qualification checklist completed. This is an owner review, not independent certification.'
              : 'Supplier review saved; qualification remains incomplete.'}
          </div>
        )}
        {!foundationReady && (
          <div className="commerce-alert" role="status">
            {foundationMissing
              ? 'Apply the commerce catalogue foundation migration to enable supplier editing and quote entry. Existing supplier and product records remain readable.'
              : 'Could not verify the supplier schema. Supplier editing and quote entry are disabled until the schema check succeeds.'}
          </div>
        )}
        {error ? (
          <div className="commerce-alert" role="alert">
            Supplier data could not be loaded from Supabase. Apply the commerce catalogue foundation
            migration if the new fields are not available.
          </div>
        ) : suppliers?.length ? (
          <div className="commerce-supplier-grid">
            {suppliers.map((supplier) => {
              const supplierOffers =
                offers?.filter((offer) => offer.supplier_id === supplier.id) ?? [];
              return (
                <article key={supplier.id}>
                  <div className="commerce-supplier-heading">
                    <div>
                      <h2>{supplier.name}</h2>
                      <p>{supplier.country || 'Country not recorded'}</p>
                    </div>
                    <span className="commerce-status">
                      {(supplier.reliability_status || 'unverified').replaceAll('_', ' ')}
                    </span>
                  </div>
                  {supplier.contact_person && <p>Contact: {supplier.contact_person}</p>}
                  {supplier.email && <p>Email: {supplier.email}</p>}
                  {supplier.telephone && <p>Telephone: {supplier.telephone}</p>}
                  {supplier.product_categories?.length > 0 && (
                    <p>Categories: {supplier.product_categories.join(', ')}</p>
                  )}
                  {supplier.website && (
                    <a href={supplier.website} target="_blank" rel="noreferrer">
                      Website ↗
                    </a>
                  )}
                  {qualificationSchemaError ? (
                    <p className="commerce-form-note">
                      Apply migration 20261210002000_commerce_public_pages_and_pricing.sql to store
                      supplier qualification history.
                    </p>
                  ) : (
                    <>
                      {qualificationReviews
                        ?.filter((review) => review.supplier_id === supplier.id)
                        .slice(0, 1)
                        .map((review) => (
                          <div className="commerce-form-note" key={review.id}>
                            Latest owner qualification: {review.result.replaceAll('_', ' ')} ·{' '}
                            {new Date(review.reviewed_at).toLocaleDateString('en-ZA')}.{' '}
                            <a href={review.source_url} rel="noreferrer" target="_blank">
                              Review source ↗
                            </a>
                          </div>
                        ))}
                    </>
                  )}
                  {foundationReady && (
                    <>
                      <details className="supplier-record-editor">
                        <summary>Edit supplier</summary>
                        <form
                          action="/api/commerce-intelligence/suppliers"
                          className="commerce-form commerce-form-layout"
                          method="post"
                        >
                          <SupplierFields supplier={supplier} />
                          <button className="commerce-primary" type="submit">
                            Save supplier changes
                          </button>
                        </form>
                      </details>
                      <details className="supplier-record-editor">
                        <summary>Qualify supplier</summary>
                        {qualificationSchemaError ? (
                          <p>
                            Apply the public pages and pricing migration before qualifying
                            suppliers.
                          </p>
                        ) : (
                          <form
                            action="/api/commerce-intelligence/supplier-qualifications"
                            className="commerce-form commerce-form-layout"
                            method="post"
                          >
                            <input name="supplierId" type="hidden" value={supplier.id} />
                            <label>
                              Qualification evidence URL
                              <input
                                defaultValue={supplier.website ?? ''}
                                maxLength={2000}
                                name="sourceUrl"
                                required
                                type="url"
                              />
                            </label>
                            <label>
                              <input name="identityConfirmed" type="checkbox" />
                              Company identity checked against the source
                            </label>
                            <label>
                              <input name="contactConfirmed" type="checkbox" />
                              Contact details checked
                            </label>
                            <label>
                              <input name="productCapabilityConfirmed" type="checkbox" />
                              Product capability checked for the intended category
                            </label>
                            <label>
                              <input name="certificationsReviewed" type="checkbox" />
                              Relevant certifications reviewed (including confirming none are
                              required)
                            </label>
                            <label>
                              <input name="paymentTermsReviewed" type="checkbox" />
                              Payment and commercial terms reviewed
                            </label>
                            <label>
                              Review note
                              <textarea maxLength={1000} name="note" required />
                            </label>
                            <p className="commerce-form-note">
                              All five checks are required for an owner-marked qualification. The
                              review does not independently certify the supplier.
                            </p>
                            <button className="commerce-primary" type="submit">
                              Save qualification review
                            </button>
                          </form>
                        )}
                      </details>
                      <details className="supplier-record-editor">
                        <summary>Record supplier quote</summary>
                        {products?.length ? (
                          <form
                            action="/api/commerce-intelligence/supplier-offers"
                            className="commerce-form commerce-form-layout"
                            method="post"
                          >
                            <input name="supplier_id" type="hidden" value={supplier.id} />
                            <label>
                              Product
                              <select name="product_id" required>
                                <option value="">Select a product</option>
                                {products.map((product) => (
                                  <option key={product.id} value={product.id}>
                                    {product.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label>
                              Unit price
                              <input min="0" name="unit_price" required step="0.01" type="number" />
                            </label>
                            <label>
                              Currency
                              <input defaultValue="ZAR" maxLength={3} name="currency" required />
                            </label>
                            <label>
                              Shipping cost
                              <input min="0" name="shipping_cost" step="0.01" type="number" />
                            </label>
                            <label>
                              Minimum order quantity
                              <input min="1" name="minimum_order_quantity" step="1" type="number" />
                            </label>
                            <label>
                              Lead time (days)
                              <input min="0" name="lead_time_days" step="1" type="number" />
                            </label>
                            <label>
                              Quote valid until
                              <input name="quote_valid_until" type="date" />
                            </label>
                            <label>
                              Payment terms
                              <textarea maxLength={1000} name="payment_terms" />
                            </label>
                            <label>
                              Quote source URL
                              <input maxLength={2000} name="source_url" type="url" />
                            </label>
                            <label>
                              Notes
                              <textarea maxLength={4000} name="notes" />
                            </label>
                            <p className="commerce-form-note">
                              New quotes are saved as unverified. Historical quotes are retained.
                            </p>
                            <button className="commerce-primary" type="submit">
                              Save quote
                            </button>
                          </form>
                        ) : (
                          <p>Add a product before recording a supplier quote.</p>
                        )}
                      </details>
                    </>
                  )}
                  <section className="supplier-quote-history">
                    <h3>Quote history</h3>
                    {supplierOffers.length ? (
                      supplierOffers.map((offer) => (
                        <div className="supplier-quote-row" key={offer.id}>
                          <strong>
                            {offer.currency} {Number(offer.unit_price).toFixed(2)}
                          </strong>
                          <span>{offer.commerce_products?.name || 'Product record'}</span>
                          <small>
                            {offer.verification_status} ·{' '}
                            {new Date(offer.quoted_at).toLocaleDateString('en-ZA')}
                          </small>
                          {offer.shipping_cost != null && (
                            <small>
                              Freight recorded separately: {offer.currency}{' '}
                              {Number(offer.shipping_cost).toFixed(2)}
                            </small>
                          )}
                          {offer.quote_valid_until && (
                            <small>
                              Valid through{' '}
                              {new Date(offer.quote_valid_until).toLocaleDateString('en-ZA')}
                            </small>
                          )}
                          {reviewSchemaError ? (
                            <small>
                              Apply the commerce decision-engine migration to review supplier
                              quotes.
                            </small>
                          ) : offer.verification_status !== 'verified' ? (
                            <form
                              action="/api/commerce-intelligence/reviews/verification"
                              className="commerce-inline-review"
                              method="post"
                            >
                              <input name="recordType" type="hidden" value="supplier_offer" />
                              <input name="recordId" type="hidden" value={offer.id} />
                              <label>
                                Quote source URL
                                <input
                                  defaultValue={offer.source_url ?? ''}
                                  maxLength={2000}
                                  name="sourceUrl"
                                  type="url"
                                />
                              </label>
                              <label>
                                Review note
                                <input maxLength={1000} name="note" required />
                              </label>
                              <select
                                defaultValue="verified"
                                name="status"
                                aria-label="Supplier quote review status"
                              >
                                <option value="verified">Mark quote verified</option>
                                <option value="review_required">Needs further review</option>
                                <option value="unverified">Keep unverified</option>
                              </select>
                              <button className="commerce-secondary" type="submit">
                                Save quote review
                              </button>
                            </form>
                          ) : null}
                        </div>
                      ))
                    ) : (
                      <p>No quote history recorded.</p>
                    )}
                  </section>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="commerce-empty">
            <strong>No suppliers recorded</strong>
            <p>Add suppliers manually and preserve each historical quote against its product.</p>
          </div>
        )}
      </section>
    </main>
  );
}
