'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { icons } from './Icons';

const NAV = [
  { href: '/', label: 'Dashboard', icon: icons.dashboard },
  { href: '/products', label: 'Products', icon: icons.products },
  { href: '/ads', label: 'Ad Library', icon: icons.ads },
  { href: '/trends', label: 'Trends', icon: icons.trends },
  { href: '/search', label: 'Search', icon: icons.search },
  { href: '/alerts', label: 'Alerts', icon: icons.alerts },
];

export function Sidebar() {
  const path = usePathname();
  return (
    <nav className="sidebar">
      <div className="brand">
        <div className="brand-mark">◆</div>
        Product Finder
      </div>
      {NAV.map((n) => {
        const active = n.href === '/' ? path === '/' : path.startsWith(n.href);
        return (
          <Link key={n.href} href={n.href} className={`nav-link${active ? ' active' : ''}`}>
            {n.icon}
            <span>{n.label}</span>
          </Link>
        );
      })}
      <div className="sidebar-foot">
        <a className="muted small" href="/api/logout">
          Log out
        </a>
      </div>
    </nav>
  );
}
