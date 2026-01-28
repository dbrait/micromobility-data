/**
 * Rebuild product index from existing catalog files
 */
const fs = require('fs');
const path = require('path');

const catalogDir = path.join(__dirname, '../../data/products/catalog');
const indexPath = path.join(__dirname, '../../data/products/index.json');
const categories = ['commuter', 'cargo', 'mountain', 'folding', 'fat_tire', 'road', 'cruiser', 'city', 'moped_style'];

const products = [];
const byCategory = {};
const byBrand = {};

for (const cat of categories) {
  const catPath = path.join(catalogDir, cat);
  if (!fs.existsSync(catPath)) continue;

  const files = fs.readdirSync(catPath).filter(f => f.endsWith('.json') && f !== 'index.json');
  byCategory[cat] = [];

  for (const file of files) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(catPath, file), 'utf8'));
      const productRef = {
        product_id: data.product_id,
        brand: data.brand?.name,
        model: data.model,
        year: data.year,
        category: data.category,
        msrp: data.pricing?.msrp,
        file_path: cat + '/' + file
      };

      products.push(productRef);
      byCategory[cat].push(data.product_id);

      const brandSlug = data.brand?.slug || 'unknown';
      if (!byBrand[brandSlug]) byBrand[brandSlug] = [];
      byBrand[brandSlug].push(data.product_id);
    } catch (e) {
      console.error('Error reading ' + file + ': ' + e.message);
    }
  }
}

// Calculate additional stats
const byPriceTier = {};
const byMotorType = {};
let minPrice = Infinity, maxPrice = 0, totalPrice = 0, priceCount = 0;

for (const cat of categories) {
  const catPath = path.join(catalogDir, cat);
  if (!fs.existsSync(catPath)) continue;

  const files = fs.readdirSync(catPath).filter(f => f.endsWith('.json') && f !== 'index.json');
  for (const file of files) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(catPath, file), 'utf8'));

      // Price tier
      const tier = data.pricing?.price_tier || 'unknown';
      byPriceTier[tier] = (byPriceTier[tier] || 0) + 1;

      // Motor type
      const motorType = data.motor?.type || 'unknown';
      byMotorType[motorType] = (byMotorType[motorType] || 0) + 1;

      // Price range
      if (data.pricing?.msrp) {
        minPrice = Math.min(minPrice, data.pricing.msrp);
        maxPrice = Math.max(maxPrice, data.pricing.msrp);
        totalPrice += data.pricing.msrp;
        priceCount++;
      }
    } catch (e) {
      // Skip errors (already reported)
    }
  }
}

// Build brands list with counts
const brandsList = Object.entries(byBrand).map(([slug, ids]) => ({
  slug: slug,
  name: products.find(p => p.product_id === ids[0])?.brand || slug,
  product_count: ids.length
})).sort((a, b) => b.product_count - a.product_count);

const index = {
  schema_version: '1.0',
  last_updated: new Date().toISOString().split('T')[0],
  statistics: {
    total_products: products.length,
    total_brands: Object.keys(byBrand).length,
    by_category: Object.fromEntries(Object.entries(byCategory).map(([k, v]) => [k, v.length])),
    by_price_tier: byPriceTier,
    by_motor_type: byMotorType,
    price_range: {
      min_usd: minPrice === Infinity ? 0 : minPrice,
      max_usd: maxPrice,
      average_usd: priceCount > 0 ? Math.round(totalPrice / priceCount) : 0
    }
  },
  products: products,
  categories: Object.keys(byCategory).filter(k => byCategory[k].length > 0),
  brands: brandsList
};

fs.writeFileSync(indexPath, JSON.stringify(index, null, 2));
console.log('Rebuilt index with ' + products.length + ' products');
console.log('Categories:', Object.entries(byCategory).filter(([k,v]) => v.length > 0).map(([k,v]) => k + ':' + v.length).join(', '));
console.log('Brands:', Object.entries(byBrand).map(([k,v]) => k + ':' + v.length).join(', '));
