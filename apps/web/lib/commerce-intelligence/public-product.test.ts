import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createPublicProductSlug,
  getProductPageReadiness,
  getPublicProductPageUrl,
  isPublicProductPageData,
} from './public-product.ts';

test('creates a stable ASCII product slug and blocks incomplete publication content', () => {
  assert.equal(
    createPublicProductSlug({
      id: '12345678-1234-1234-1234-123456789abc',
      name: 'Café Family Set',
    }),
    'cafe-family-set-12345678',
  );
  const missing = getProductPageReadiness({
    name: 'Product',
    description: 'Details',
    category: 'Home',
    selling_price_zar: 125,
    image_url: 'https://images.example/product.jpg',
    image_rights_status: 'unverified',
    image_source_url: 'https://images.example',
    image_source_name: 'Image host',
    specifications: { material: 'cotton' },
    variants: [],
  });
  assert.deepEqual(missing, ['authorized image rights']);
});

test('validates public page data and builds permanent URLs from the configured site origin', () => {
  const previous = process.env.COMMERCE_PUBLIC_SITE_URL;
  process.env.COMMERCE_PUBLIC_SITE_URL = 'https://shop.example.com/base';
  try {
    assert.equal(
      getPublicProductPageUrl('product-12345678', 'http://localhost:3000'),
      'https://shop.example.com/p/product-12345678',
    );
    assert.equal(
      isPublicProductPageData({
        name: 'Product',
        description: 'Details',
        category: 'Home',
        market: 'South Africa',
        targetAudience: null,
        specifications: { material: 'cotton' },
        variants: [],
        sellingPriceZar: 125,
        imageUrl: 'https://images.example/product.jpg',
      }),
      true,
    );
    assert.equal(isPublicProductPageData({ name: 'Incomplete' }), false);
  } finally {
    if (previous === undefined) delete process.env.COMMERCE_PUBLIC_SITE_URL;
    else process.env.COMMERCE_PUBLIC_SITE_URL = previous;
  }
});
