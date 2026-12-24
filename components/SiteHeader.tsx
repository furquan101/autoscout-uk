import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import BrandLogo from './BrandLogo';

const NAV_LINKS = [
  { label: 'All Cars',        href: '/cars' },
  { label: 'Budgets',         href: '/budget-recommendations' },
  { label: 'Top Used Cars',   href: '/#top-used-cars' },
  { label: 'Poor Performers', href: '/#cars-to-avoid' },
  { label: 'Top Electric',    href: '/#top-electric' },
  { label: 'Best Value',      href: '/#best-value' },
  { label: 'Buying Guides',   href: '/#buying-guides' },
];

const SiteHeader: React.FC = () => {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      {/* Spacer so fixed header doesn't overlap page content */}
      <div className="h-[49px]" aria-hidden="true" />
      <header className="bg-white border-b border-gray-200 fixed top-0 left-0 right-0 z-50">
        <div className="max-w-[1600px] mx-auto px-4 md:px-6 py-3 flex items-center gap-6">
          {/* Logo */}
          <BrandLogo size="sm" className="shrink-0" onClick={() => navigate('/')} />

          {/* Desktop nav links */}
          <nav className="hidden md:flex items-center gap-1">
            {NAV_LINKS.map(({ label, href }) => (
              <a
                key={href}
                href={href}
                className="px-3 py-1.5 text-sm text-gray-600 hover:text-[#1c3c95] hover:bg-gray-50 rounded-lg transition-colors whitespace-nowrap"
              >
                {label}
              </a>
            ))}
          </nav>

          {/* Hamburger — mobile only */}
          <button
            onClick={() => setMenuOpen(v => !v)}
            className="md:hidden ml-auto p-1 text-gray-700"
            aria-label="Menu"
          >
            {menuOpen ? <X size={22} /> : (
              <div className="flex flex-col gap-[5px]">
                <span className="block w-6 h-[2px] bg-gray-700 rounded" />
                <span className="block w-6 h-[2px] bg-gray-700 rounded" />
                <span className="block w-6 h-[2px] bg-gray-700 rounded" />
              </div>
            )}
          </button>
        </div>
      </header>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-white pt-16">
          <div className="px-6 pt-4 flex flex-col gap-4">
            <a href="/" className="text-lg font-semibold text-gray-900 py-2 border-b border-gray-100"
              onClick={() => setMenuOpen(false)}>Home</a>
            {NAV_LINKS.map(({ label, href }) => (
              <a
                key={href}
                href={href}
                className="text-lg font-semibold text-gray-900 py-2 border-b border-gray-100"
                onClick={() => setMenuOpen(false)}
              >
                {label}
              </a>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

export default SiteHeader;
