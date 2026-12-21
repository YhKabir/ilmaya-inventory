import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { money } from '../utils';

export function PublicCatalogPage() {
  const { T, catalogProducts, firebaseUser, currentProfile } = useApp();
  const [search, setSearch] = useState('');

  const filtered = catalogProducts.filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return [p.name, p.category, p.colors, p.sizes].join(' ').toLowerCase().includes(q);
  });

  const name = currentProfile?.name || firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || '';
  const heading = firebaseUser ? `Welcome to ILMAYA! ${name}` : 'Welcome to ILMAYA!';

  return (
    <div>
      <div className="public-hero">
        <div>
          <h1>{heading}</h1>
          <p>{T('আমাদের সর্বশেষ কালেকশন ও পণ্যসমূহ দেখুন', 'Explore our latest fashion collection & products')}</p>
        </div>
        <span className="public-badge">
          {catalogProducts.length} {T('টি পণ্য', 'Products')}
        </span>
      </div>

      <div className="toolbar">
        <input
          className="field search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={T('পণ্যের নাম খুঁজুন...', 'Search products...')}
        />
      </div>

      {filtered.length ? (
        <div className="product-card-grid">
          {filtered.map((p) => (
            <article className="product-card" key={p.id}>
              <div className="product-card-media">
                {p.image ? (
                  <img className="product-card-image" src={p.image} alt={p.name} />
                ) : (
                  <div className="product-card-placeholder">
                    <span>ILMAYA</span>
                  </div>
                )}
              </div>
              <div className="product-card-body">
                <h3 className="product-card-title">{p.name}</h3>
                {p.colors ? (
                  <div className="mini" style={{ marginBottom: 4 }}>
                    {T('রং', 'Color')}: {p.colors}
                  </div>
                ) : null}
                {p.sizes ? (
                  <div className="mini" style={{ marginBottom: 8 }}>
                    {T('সাইজ', 'Size')}: {p.sizes}
                  </div>
                ) : null}
                <div className="product-card-prices">
                  <div>
                    <small>{T('মূল্য', 'Price')}</small>
                    <strong>{p.sellingPrice > 0 ? money(p.sellingPrice) : T('যোগাযোগ করুন', 'Contact for price')}</strong>
                  </div>
                </div>
                <div className="product-card-stock">
                  <span>{T('অবস্থা', 'Availability')}</span>
                  {p.inStock ? (
                    <b style={{ color: '#28734b' }}>{T('স্টকে আছে', 'In Stock')}</b>
                  ) : (
                    <b style={{ color: '#b42318' }}>{T('স্টক শেষ', 'Out of Stock')}</b>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">{T('এখনো কোনো পণ্য প্রকাশিত হয়নি', 'No products available right now')}</div>
      )}
    </div>
  );
}
