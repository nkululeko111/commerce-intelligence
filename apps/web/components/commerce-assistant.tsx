'use client';

import Image from 'next/image';
import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import type {
  AssistantAction,
  CommerceOpportunity,
} from '@/lib/commerce-intelligence/assistant';

type Conversation = { id: string; title: string; updated_at: string };
type SavedProduct = { id: string; name: string; category: string | null; image_url: string | null };
type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  payload?: { products?: CommerceOpportunity[] };
};

const suggestions = [
  'What should I sell in South Africa this month?',
  'Find five profitable school products.',
  'What cleaning products can I sell?',
  'Find affordable products for January.',
];

export default function CommerceAssistant({ email }: { email: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [savedProducts, setSavedProducts] = useState<SavedProduct[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [selected, setSelected] = useState<CommerceOpportunity | null>(null);

  async function refreshSidebar() {
    const response = await fetch('/api/commerce-intelligence/assistant');
    const data = await response.json();
    if (response.ok) {
      setConversations(data.conversations || []);
      setSavedProducts(data.products || []);
      setWarning(data.warning || '');
    }
  }

  useEffect(() => {
    void refreshSidebar();
  }, []);

  async function openConversation(id: string) {
    setError('');
    setBusy(true);
    try {
      const response = await fetch(
        `/api/commerce-intelligence/assistant?conversationId=${encodeURIComponent(id)}`,
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Conversation could not be loaded.');
      setConversationId(id);
      setMessages(data.messages || []);
      setSelected(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Conversation could not be loaded.');
    } finally {
      setBusy(false);
    }
  }

  async function send(event?: FormEvent, action?: AssistantAction, product?: CommerceOpportunity) {
    event?.preventDefault();
    const message = input.trim();
    if (!message && !action) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/commerce-intelligence/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'message',
          message: message || actionLabel(action),
          action,
          conversationId,
          product: product || selected,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'The assistant request failed.');
      setConversationId(data.conversationId || conversationId);
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: 'user', content: message || actionLabel(action) },
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: data.reply,
          payload: { products: data.products || [] },
        },
      ]);
      setInput('');
      setWarning(data.warning || '');
      void refreshSidebar();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'The assistant request failed.');
    } finally {
      setBusy(false);
    }
  }

  function newConversation() {
    setConversationId(null);
    setMessages([]);
    setSelected(null);
    setError('');
  }

  async function saveProduct(product: CommerceOpportunity) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/commerce-intelligence/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'save', product }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Product could not be saved.');
      setWarning(data.warning || data.imageWarning || 'Product saved.');
      void refreshSidebar();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Product could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  async function saveAll(products: CommerceOpportunity[]) {
    if (products.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/commerce-intelligence/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'save-all', products }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Products could not be saved.');
      setWarning(`${data.savedCount ?? products.length} products saved to the catalogue.`);
      void refreshSidebar();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Products could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  function exportPackage(product: CommerceOpportunity, format: 'json' | 'markdown') {
    const content =
      format === 'json'
        ? JSON.stringify(product, null, 2)
        : packageMarkdown(product);
    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${product.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-package.${format === 'json' ? 'json' : 'md'}`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="zh-chat-shell">
      <aside className="zh-sidebar">
        <div className="zh-brand">
          <span aria-hidden="true">ZH</span>
          <div><strong>ZAR HORIZON</strong><small>Commerce Intelligence</small></div>
        </div>
        <Link className="zh-catalogue-link" href="/commerce-intelligence/catalogue">
          View product dashboard
        </Link>
        <button className="zh-new-chat" onClick={newConversation} type="button">＋ New conversation</button>
        <nav className="zh-history" aria-label="Conversation history">
          <p>Conversations</p>
          {conversations.map((conversation) => (
            <button
              className={conversation.id === conversationId ? 'active' : ''}
              key={conversation.id}
              onClick={() => void openConversation(conversation.id)}
              type="button"
            >
              {conversation.title}
            </button>
          ))}
        </nav>
        <nav className="zh-saved" aria-label="Saved products">
          <p>Saved products</p>
          {savedProducts.map((product) => (
            <button key={product.id} type="button" title={product.name}>
              {product.image_url ? (
                <Image alt="" height={28} unoptimized width={28} src={product.image_url} />
              ) : (
                <span aria-hidden="true">◇</span>
              )}
              {product.name}
            </button>
          ))}
        </nav>
        <form action="/auth/logout" method="post" className="zh-account">
          <span title={email}>{email.slice(0, 1).toUpperCase()}</span>
          <button type="submit">Sign out</button>
        </form>
      </aside>

      <section className="zh-chat">
        <header className="zh-mobile-header">
          <strong>ZAR HORIZON</strong>
          <div>
            <Link href="/commerce-intelligence/catalogue">Dashboard</Link>
            <button onClick={newConversation} type="button">＋ New</button>
          </div>
        </header>
        <div className="zh-messages">
          {messages.length === 0 ? (
            <div className="zh-welcome">
              <div className="zh-welcome-mark">ZH</div>
              <p className="commerce-kicker">ASK · RESEARCH · SOURCE · CALCULATE · SELL</p>
              <h1>What can I help you sell?</h1>
              <p>Find real products, suppliers, prices and a practical selling package.</p>
              <div className="zh-suggestions">
                {suggestions.map((suggestion) => (
                  <button key={suggestion} onClick={() => setInput(suggestion)} type="button">{suggestion}</button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <article className={`zh-message ${message.role}`} key={message.id}>
                <div className="zh-avatar">{message.role === 'assistant' ? 'ZH' : email.slice(0, 1).toUpperCase()}</div>
                <div className="zh-message-content">
                  <strong>{message.role === 'assistant' ? 'Zar Horizon' : 'You'}</strong>
                  <p>{message.content}</p>
                  {message.payload?.products?.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onOpen={setSelected}
                      onSave={saveProduct}
                      onAction={(action, chosen) => {
                        setSelected(chosen);
                        setInput(actionLabel(action));
                      }}
                    />
                  ))}
                </div>
              </article>
            ))
          )}
        </div>
        {messages.length > 0 &&
          messages
            .slice()
            .reverse()
            .find((message) => message.payload?.products?.length)?.payload?.products?.length && (
            <div className="zh-save-all">
              <span>
                {(messages
                  .slice()
                  .reverse()
                  .find((message) => message.payload?.products?.length)?.payload?.products || []).length}{' '}
                research results
              </span>
              <button
                disabled={busy}
                onClick={() =>
                  saveAll(
                    messages
                      .slice()
                      .reverse()
                      .find((message) => message.payload?.products?.length)?.payload?.products || [],
                  )
                }
                type="button"
              >
                Save all to product table
              </button>
            </div>
          )}

        {selected && (
          <ProductPackage
            product={selected}
            onClose={() => setSelected(null)}
            onExport={exportPackage}
            onSave={saveProduct}
          />
        )}

        {(error || warning) && (
          <div className="zh-status">
            {error && <div role="alert">{error}</div>}
            {!error && warning && <div>{warning}</div>}
          </div>
        )}
        <form className="zh-composer" onSubmit={(event) => void send(event)}>
          <textarea
            aria-label="Message Zar Horizon"
            onChange={(event) => setInput(event.target.value)}
            placeholder={selected ? `Continue with ${selected.name}...` : 'Ask for products, suppliers, prices or a selling plan...'}
            rows={1}
            value={input}
          />
          <button disabled={busy || (!input.trim() && !selected)} type="submit">
            {busy ? '...' : '↑'}
          </button>
        </form>
      </section>
    </main>
  );
}

function actionLabel(action?: AssistantAction) {
  const labels: Partial<Record<AssistantAction, string>> = {
    find_cheaper: 'Find this product cheaper',
    compare_suppliers: 'Compare suppliers',
    develop: 'Develop this product',
    bundle: 'Create a bundle',
    listing: 'Prepare a complete listing',
    open: 'Open complete product package',
  };
  return action ? labels[action] || 'Continue' : '';
}

function ProductCard({
  product,
  onOpen,
  onSave,
  onAction,
}: {
  product: CommerceOpportunity;
  onOpen: (product: CommerceOpportunity) => void;
  onSave: (product: CommerceOpportunity) => void;
  onAction: (action: AssistantAction, product: CommerceOpportunity) => void;
}) {
  const image = product.images[0];
  const profit = product.economics?.contributionProfitZar;
  return (
    <article className="zh-product-card">
      {image ? (
        <div className="zh-product-image">
          <Image alt={product.name} fill unoptimized sizes="(max-width:760px) 100vw, 280px" src={image.url} />
          <span>Research reference</span>
        </div>
      ) : (
        <div className="zh-product-image zh-product-image-empty">◇</div>
      )}
      <div className="zh-product-body">
        <p className="zh-category">{product.category}</p>
        <h2>{product.name}</h2>
        <p>{product.description}</p>
        <div className="zh-commercial">
          <div><small>Sourcing</small><strong>{formatMoney(product.sourcingCost.amount, product.sourcingCost.currency)}</strong></div>
          <div><small>Selling</small><strong>{formatZar(product.sellingPriceZar)}</strong></div>
          <div><small>Est. profit</small><strong>{profit == null ? 'Not established' : formatZar(profit)}</strong></div>
        </div>
        <div className="zh-card-actions">
          <button onClick={() => onOpen(product)} type="button">Open package</button>
          <button onClick={() => onAction('find_cheaper', product)} type="button">Find cheaper</button>
          <button onClick={() => onAction('compare_suppliers', product)} type="button">Compare suppliers</button>
          <button onClick={() => onAction('bundle', product)} type="button">Bundle</button>
          <button onClick={() => onSave(product)} type="button">Save</button>
        </div>
      </div>
    </article>
  );
}

function ProductPackage({
  product,
  onClose,
  onExport,
  onSave,
}: {
  product: CommerceOpportunity;
  onClose: () => void;
  onExport: (product: CommerceOpportunity, format: 'json' | 'markdown') => void;
  onSave: (product: CommerceOpportunity) => void;
}) {
  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
  }
  return (
    <aside className="zh-package">
      <header><strong>{product.name}</strong><button onClick={onClose} type="button">×</button></header>
      <div className="zh-package-scroll">
        {product.images.length > 0 && (
          <div className="zh-package-images">
            {product.images.map((image, index) => (
              <div className={`zh-package-image${index === 0 ? ' main' : ''}`} key={image.url}>
                <Image alt={`${product.name} reference ${index + 1}`} fill unoptimized sizes="420px" src={image.url} />
              </div>
            ))}
          </div>
        )}
        <section className="zh-listing-section">
          <div className="zh-copy-row"><h2>Listing title</h2><button onClick={() => void copy(product.listing.title || product.name)} type="button">Copy</button></div>
          <p>{product.listing.title || product.name}</p>
        </section>
        <section className="zh-listing-section">
          <div className="zh-copy-row"><h2>Commercial summary</h2></div>
          <dl className="zh-listing-facts">
            <div><dt>Category</dt><dd>{product.category}</dd></div>
            <div><dt>Subcategory</dt><dd>{product.subcategory}</dd></div>
            <div><dt>Brand</dt><dd>{product.brand}</dd></div>
            <div><dt>Package quantity</dt><dd>{product.packageQuantity}</dd></div>
            <div><dt>Selling price</dt><dd>{formatZar(product.sellingPriceZar)}</dd></div>
            <div><dt>Purchase cost</dt><dd>{formatMoney(product.sourcingCost.amount, product.sourcingCost.currency)}</dd></div>
            <div><dt>Estimated profit</dt><dd>{formatZar(product.economics?.contributionProfitZar ?? null)}</dd></div>
          </dl>
        </section>
        <section className="zh-listing-section">
          <div className="zh-copy-row"><h2>Description</h2><button onClick={() => void copy(product.listing.description)} type="button">Copy</button></div>
          <p>{product.listing.description || product.description}</p>
        </section>
        <section className="zh-listing-section">
          <div className="zh-copy-row"><h2>Key features</h2><button onClick={() => void copy(product.listing.keySellingPoints.join('\n'))} type="button">Copy</button></div>
          <ul>{product.listing.keySellingPoints.map((point) => <li key={point}>{point}</li>)}</ul>
        </section>
        <section className="zh-listing-section">
          <div className="zh-copy-row"><h2>Attributes & specifications</h2></div>
          <dl className="zh-spec-list">
            {Object.entries(product.specifications).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
            {product.listing.attributes.map((attribute) => <div key={attribute}><dt>Attribute</dt><dd>{attribute}</dd></div>)}
            {product.variations.map((variation) => <div key={variation}><dt>Variation</dt><dd>{variation}</dd></div>)}
          </dl>
        </section>
        <section className="zh-listing-section">
          <div className="zh-copy-row"><h2>Search keywords</h2><button onClick={() => void copy(product.listing.keywords.join(', '))} type="button">Copy</button></div>
          <p>{product.listing.keywords.join(', ') || 'Not stated'}</p>
        </section>
        <section className="zh-listing-section"><h2>Suppliers & sourcing</h2>{product.suppliers.map((supplier) => (
          <a href={supplier.url} key={`${supplier.name}-${supplier.url}`} rel="noreferrer" target="_blank">
            <strong>{supplier.name}</strong><span>{supplier.country}</span>
            <span>{formatMoney(supplier.listedPrice, supplier.currency)} · {supplier.verification}</span>
          </a>
        ))}<p>{product.cheapestNote}</p></section>
        <details className="zh-research-sources">
          <summary>Research & Sources</summary>
          {product.sources.map((source) => <a href={source.url} key={source.url} rel="noreferrer" target="_blank">{source.title} ↗</a>)}
          {product.missingInformation.length > 0 && <ul>{product.missingInformation.map((item) => <li key={item}>{item}</li>)}</ul>}
        </details>
        <div className="zh-package-actions">
          <button onClick={() => onSave(product)} type="button">Save product</button>
          <button onClick={() => onExport(product, 'json')} type="button">Export JSON</button>
          <button onClick={() => onExport(product, 'markdown')} type="button">Export Markdown</button>
        </div>
      </div>
    </aside>
  );
}

function formatZar(value: number | null) {
  return value == null ? 'Not established' : `R ${value.toLocaleString('en-ZA', { maximumFractionDigits: 2 })}`;
}

function formatMoney(value: number | null, currency: string | null) {
  return value == null ? 'Price not stated' : `${currency || ''} ${value.toLocaleString('en-ZA', { maximumFractionDigits: 2 })}`;
}

function packageMarkdown(product: CommerceOpportunity) {
  return `# ${product.name}\n\n${product.description}\n\n## Opportunity\n${product.whySell}\n\n## Suppliers\n${product.suppliers.map((supplier) => `- [${supplier.name}](${supplier.url}) — ${formatMoney(supplier.listedPrice, supplier.currency)}`).join('\n')}\n\n## Selling strategy\n${product.positioning}\n\n## Listing\n${product.listing.title}\n\n${product.listing.description}\n\n## Sources\n${product.sources.map((source) => `- [${source.title}](${source.url})`).join('\n')}\n`;
}
