import Link from 'next/link';

const navigation = [
  { key: 'search', label: 'Product Search', href: '/commerce-intelligence', icon: '⌕' },
  { key: 'dashboard', label: 'Dashboard', href: '/commerce-intelligence/dashboard', icon: '▦' },
  { key: 'watchlist', label: 'Watchlist', href: '/commerce-intelligence/watchlist', icon: '◷' },
  { key: 'suppliers', label: 'Suppliers', href: '/commerce-intelligence/suppliers', icon: '♧' },
  {
    key: 'insights',
    label: 'Research Evidence',
    href: '/commerce-intelligence/research',
    icon: '✳',
  },
  { key: 'favorites', label: 'Favorites', href: '/commerce-intelligence/favorites', icon: '♡' },
  { key: 'settings', label: 'Settings', href: '/commerce-intelligence/settings', icon: '⚙' },
];

export default function CommerceSidebar({ active }: { active: string }) {
  return (
    <aside className="commerce-sidebar">
      <Link className="commerce-brand" href="/commerce-intelligence">
        <span className="brand-glyph" aria-hidden="true">
          ◇
        </span>
        <span>
          <strong>ZAR HORIZON</strong>
          <small>COMMERCE INTELLIGENCE ENGINE</small>
        </span>
      </Link>
      <nav aria-label="Commerce navigation">
        {navigation.map((item) => (
          <Link
            aria-current={active === item.key ? 'page' : undefined}
            className={`commerce-nav${active === item.key ? ' active' : ''}`}
            href={item.href}
            key={item.key}
          >
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </Link>
        ))}
      </nav>
      <nav className="commerce-nav-bottom" aria-label="Account navigation">
        <form action="/auth/logout" method="post">
          <button className="commerce-nav commerce-nav-button" type="submit">
            <span aria-hidden="true">↪</span>
            Sign out
          </button>
        </form>
      </nav>
    </aside>
  );
}
