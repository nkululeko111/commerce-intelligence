import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getConceptImage,
  getListingPackage,
  mergeConceptImage,
  mergeListingPackage,
} from './product-package.ts';

test('reads and merges listing and concept-image package values', () => {
  const listingPackage = {
    title: 'Practical travel organiser',
    description: 'An evidence-backed product description.',
    keySellingPoints: ['Keeps items separated', 'Easy to clean'],
    specifications: 'Water-resistant textile',
    keywords: ['travel organiser', 'family travel'],
    category: 'Travel accessories',
    suggestedPriceZar: 499,
    intendedUse: 'Organising family travel items.',
    listingContent: 'Listing-ready content.',
  };
  const merged = mergeListingPackage({ existingField: 'preserved' }, listingPackage);
  assert.equal(getListingPackage(merged)?.title, listingPackage.title);
  assert.equal((merged as Record<string, unknown>).existingField, 'preserved');

  const concept = mergeConceptImage(merged, {
    url: 'https://images.example/concept.png',
    note: 'AI-generated concept only.',
    sourceName: 'Concept generator',
    sourceUrl: 'https://generator.example',
  });
  assert.equal(getConceptImage(concept)?.url, 'https://images.example/concept.png');
  assert.equal(getListingPackage(concept)?.title, listingPackage.title);
});
