/**
 * E-Bike Product Data Ingestion Pipeline
 *
 * Main orchestration module for ingesting product data from multiple sources,
 * transforming to our schema, validating, and storing.
 */

const fs = require('fs');
const path = require('path');
const config = require('./config');

class IngestionPipeline {
  constructor(options = {}) {
    this.config = { ...config, ...options };
    this.stats = {
      started: null,
      completed: null,
      sources: {},
      total: {
        fetched: 0,
        transformed: 0,
        validated: 0,
        duplicates: 0,
        stored: 0,
        errors: 0
      }
    };
    this.products = new Map(); // product_id -> product data
    this.errors = [];

    this._ensureDirectories();
  }

  _ensureDirectories() {
    const dirs = [
      path.resolve(__dirname, this.config.paths.cacheDir),
      path.resolve(__dirname, this.config.paths.logsDir),
      path.resolve(__dirname, this.config.paths.catalogDir)
    ];

    for (const dir of dirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  /**
   * Run the full ingestion pipeline
   */
  async run(sourceFilter = null) {
    this.stats.started = new Date().toISOString();
    console.log('Starting ingestion pipeline...\n');

    try {
      // 1. Fetch from enabled sources
      await this._fetchFromSources(sourceFilter);

      // 2. Deduplicate
      this._deduplicate();

      // 3. Calculate completeness scores
      this._calculateScores();

      // 4. Store results
      await this._storeProducts();

      // 5. Update index
      await this._updateIndex();

      this.stats.completed = new Date().toISOString();
      this._printSummary();

    } catch (error) {
      this.errors.push({ stage: 'pipeline', error: error.message });
      console.error('Pipeline error:', error);
    }

    return this.stats;
  }

  /**
   * Fetch data from all enabled sources
   */
  async _fetchFromSources(sourceFilter) {
    const sources = this.config.sources;

    // Manual/CSV imports
    if (sources.manual.enabled && (!sourceFilter || sourceFilter === 'manual')) {
      await this._fetchManualImports();
    }

    // Manufacturer scraping
    if (sources.manufacturers.enabled && (!sourceFilter || sourceFilter === 'manufacturers')) {
      await this._fetchManufacturers();
    }

    // 99 Spokes API
    if (sources['99spokes'].enabled && (!sourceFilter || sourceFilter === '99spokes')) {
      await this._fetch99Spokes();
    }

    // BikeBook
    if (sources.bikebook?.enabled && (!sourceFilter || sourceFilter === 'bikebook')) {
      await this._fetchBikeBook();
    }

    // AvantLink API
    if (sources.avantlink?.enabled && (!sourceFilter || sourceFilter === 'avantlink')) {
      await this._fetchAvantLink();
    }

    // Other affiliate feeds
    if (sources.affiliateFeeds.enabled && (!sourceFilter || sourceFilter === 'affiliate')) {
      await this._fetchAffiliateFeeds();
    }

    // Amazon API
    if (sources.amazon.enabled && (!sourceFilter || sourceFilter === 'amazon')) {
      await this._fetchAmazon();
    }
  }

  /**
   * Import from manual CSV/JSON files
   */
  async _fetchManualImports() {
    const importDir = path.resolve(__dirname, this.config.sources.manual.importDir);

    if (!fs.existsSync(importDir)) {
      fs.mkdirSync(importDir, { recursive: true });
      console.log(`Created import directory: ${importDir}`);
      return;
    }

    const files = fs.readdirSync(importDir).filter(f =>
      f.endsWith('.json') || f.endsWith('.csv')
    );

    console.log(`Processing ${files.length} manual import files...`);
    this.stats.sources.manual = { files: 0, products: 0, errors: 0 };

    for (const file of files) {
      try {
        const filePath = path.join(importDir, file);
        let products = [];

        if (file.endsWith('.json')) {
          const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          products = Array.isArray(data) ? data : [data];
        } else if (file.endsWith('.csv')) {
          products = this._parseCSV(filePath);
        }

        for (const product of products) {
          const transformed = this._transformProduct(product, 'manual');
          if (transformed && this._validateProduct(transformed)) {
            this.products.set(transformed.product_id, transformed);
            this.stats.sources.manual.products++;
            this.stats.total.fetched++;
          }
        }

        this.stats.sources.manual.files++;
        console.log(`  Imported ${products.length} products from ${file}`);

      } catch (error) {
        this.stats.sources.manual.errors++;
        this.errors.push({ source: 'manual', file, error: error.message });
        console.error(`  Error importing ${file}:`, error.message);
      }
    }
  }

  /**
   * Parse CSV file to array of objects
   */
  _parseCSV(filePath) {
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split('\n').filter(l => l.trim());

    if (lines.length < 2) return [];

    const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
    const products = [];

    for (let i = 1; i < lines.length; i++) {
      const values = this._parseCSVLine(lines[i]);
      if (values.length === headers.length) {
        const product = {};
        headers.forEach((h, idx) => {
          product[h] = values[idx];
        });
        products.push(product);
      }
    }

    return products;
  }

  _parseCSVLine(line) {
    const values = [];
    let current = '';
    let inQuotes = false;

    for (const char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        values.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    values.push(current.trim());

    return values;
  }

  /**
   * Fetch from manufacturer websites
   */
  async _fetchManufacturers() {
    const Scraper = require('./adapters/manufacturer-scraper');
    const scraper = new Scraper(this.config.sources.manufacturers);

    console.log('Fetching from manufacturer websites...');
    this.stats.sources.manufacturers = { sites: 0, products: 0, errors: 0 };

    const sites = this.config.sources.manufacturers.sites;

    for (const [slug, siteConfig] of Object.entries(sites)) {
      if (!siteConfig.enabled) continue;

      try {
        console.log(`  Scraping ${slug}...`);
        const products = await scraper.scrape(slug, siteConfig);

        for (const product of products) {
          const transformed = this._transformProduct(product, `manufacturer:${slug}`);
          if (transformed && this._validateProduct(transformed)) {
            this.products.set(transformed.product_id, transformed);
            this.stats.sources.manufacturers.products++;
            this.stats.total.fetched++;
          }
        }

        this.stats.sources.manufacturers.sites++;
        console.log(`    Found ${products.length} products`);

        // Rate limiting between sites
        await this._sleep(2000);

      } catch (error) {
        this.stats.sources.manufacturers.errors++;
        this.errors.push({ source: 'manufacturer', site: slug, error: error.message });
        console.error(`    Error scraping ${slug}:`, error.message);
      }
    }
  }

  /**
   * Fetch from 99 Spokes API
   */
  async _fetch99Spokes() {
    if (!this.config.sources['99spokes'].apiKey) {
      console.log('99 Spokes API key not configured, skipping...');
      return;
    }

    const SpokesAdapter = require('./adapters/spokes-adapter');
    const adapter = new SpokesAdapter(this.config.sources['99spokes']);

    console.log('Fetching from 99 Spokes API...');
    this.stats.sources['99spokes'] = { products: 0, errors: 0 };

    try {
      const products = await adapter.fetchAllEbikes();

      for (const product of products) {
        const transformed = this._transformProduct(product, '99spokes');
        if (transformed && this._validateProduct(transformed)) {
          this.products.set(transformed.product_id, transformed);
          this.stats.sources['99spokes'].products++;
          this.stats.total.fetched++;
        }
      }

      console.log(`  Fetched ${products.length} products from 99 Spokes`);

    } catch (error) {
      this.stats.sources['99spokes'].errors++;
      this.errors.push({ source: '99spokes', error: error.message });
      console.error('  Error fetching from 99 Spokes:', error.message);
    }
  }

  /**
   * Fetch from BikeBook.io (open source bike database)
   */
  async _fetchBikeBook() {
    const BikeBookAdapter = require('./adapters/bikebook-adapter');
    const bikebookConfig = this.config.sources.bikebook || {};
    const adapter = new BikeBookAdapter(bikebookConfig);

    console.log('Fetching from BikeBook...');
    this.stats.sources.bikebook = { products: 0, errors: 0 };

    try {
      const products = await adapter.fetchAllEbikes({
        yearsBack: bikebookConfig.yearsBack || 3
      });

      for (const product of products) {
        const transformed = this._transformProduct(product, 'bikebook');
        if (transformed && this._validateProduct(transformed)) {
          this.products.set(transformed.product_id, transformed);
          this.stats.sources.bikebook.products++;
          this.stats.total.fetched++;
        }
      }

      console.log(`  Fetched ${this.stats.sources.bikebook.products} e-bikes from BikeBook`);

    } catch (error) {
      this.stats.sources.bikebook.errors++;
      this.errors.push({ source: 'bikebook', error: error.message });
      console.error('  Error fetching from BikeBook:', error.message);
    }
  }

  /**
   * Fetch from AvantLink affiliate API
   */
  async _fetchAvantLink() {
    const avantlinkConfig = this.config.sources.avantlink;

    if (!avantlinkConfig.affiliateId || !avantlinkConfig.websiteId) {
      console.log('AvantLink credentials not configured, skipping...');
      console.log('  Set AVANTLINK_AFFILIATE_ID and AVANTLINK_WEBSITE_ID environment variables');
      return;
    }

    const AvantLinkAdapter = require('./adapters/avantlink-adapter');
    const adapter = new AvantLinkAdapter(avantlinkConfig);

    console.log('Fetching from AvantLink API...');
    this.stats.sources.avantlink = { products: 0, errors: 0 };

    try {
      const products = await adapter.fetchAllEbikes({
        maxResults: 2000
      });

      for (const product of products) {
        const transformed = this._transformProduct(product, 'avantlink');
        if (transformed && this._validateProduct(transformed)) {
          this.products.set(transformed.product_id, transformed);
          this.stats.sources.avantlink.products++;
          this.stats.total.fetched++;
        }
      }

      console.log(`  Fetched ${this.stats.sources.avantlink.products} e-bikes from AvantLink`);

    } catch (error) {
      this.stats.sources.avantlink.errors++;
      this.errors.push({ source: 'avantlink', error: error.message });
      console.error('  Error fetching from AvantLink:', error.message);
    }
  }

  /**
   * Fetch from affiliate product feeds
   */
  async _fetchAffiliateFeeds() {
    const FeedAdapter = require('./adapters/feed-adapter');
    const adapter = new FeedAdapter();

    console.log('Fetching from affiliate feeds...');
    this.stats.sources.affiliate = { feeds: 0, products: 0, errors: 0 };

    const feeds = this.config.sources.affiliateFeeds.feeds;

    for (const [name, feedConfig] of Object.entries(feeds)) {
      if (!feedConfig.feedUrl) continue;

      try {
        console.log(`  Fetching ${name} feed...`);
        const products = await adapter.fetch(feedConfig);

        for (const product of products) {
          // Filter for e-bikes only
          if (!this._isEbike(product)) continue;

          const transformed = this._transformProduct(product, `affiliate:${name}`);
          if (transformed && this._validateProduct(transformed)) {
            this.products.set(transformed.product_id, transformed);
            this.stats.sources.affiliate.products++;
            this.stats.total.fetched++;
          }
        }

        this.stats.sources.affiliate.feeds++;
        console.log(`    Found ${products.length} products`);

      } catch (error) {
        this.stats.sources.affiliate.errors++;
        this.errors.push({ source: 'affiliate', feed: name, error: error.message });
        console.error(`    Error fetching ${name}:`, error.message);
      }
    }
  }

  /**
   * Fetch from Amazon Product Advertising API
   */
  async _fetchAmazon() {
    if (!this.config.sources.amazon.accessKey) {
      console.log('Amazon API not configured, skipping...');
      return;
    }

    const AmazonAdapter = require('./adapters/amazon-adapter');
    const adapter = new AmazonAdapter(this.config.sources.amazon);

    console.log('Fetching from Amazon API...');
    this.stats.sources.amazon = { products: 0, errors: 0 };

    try {
      // Search for e-bikes
      const searchTerms = ['electric bike', 'e-bike', 'ebike'];

      for (const term of searchTerms) {
        const products = await adapter.search(term, { category: 'SportingGoods' });

        for (const product of products) {
          if (!this._isEbike(product)) continue;

          const transformed = this._transformProduct(product, 'amazon');
          if (transformed && this._validateProduct(transformed)) {
            this.products.set(transformed.product_id, transformed);
            this.stats.sources.amazon.products++;
            this.stats.total.fetched++;
          }
        }

        await this._sleep(1000); // Rate limit
      }

      console.log(`  Fetched ${this.stats.sources.amazon.products} e-bikes from Amazon`);

    } catch (error) {
      this.stats.sources.amazon.errors++;
      this.errors.push({ source: 'amazon', error: error.message });
      console.error('  Error fetching from Amazon:', error.message);
    }
  }

  /**
   * Check if product is an e-bike (not accessory, etc.)
   */
  _isEbike(product) {
    const name = (product.name || product.model || product.title || '').toLowerCase();
    const category = (product.category || product._raw_category || '').toLowerCase();

    // Must have e-bike indicators
    const ebikeKeywords = ['e-bike', 'ebike', 'electric bike', 'electric bicycle', 'pedelec'];
    const hasEbikeKeyword = ebikeKeywords.some(kw =>
      name.includes(kw) || category.includes(kw)
    );

    // Exclude accessories
    const excludeKeywords = ['battery', 'charger', 'helmet', 'lock', 'bag', 'rack', 'light',
                            'tire', 'tube', 'pedal', 'seat', 'handlebar', 'motor kit', 'conversion'];
    const isAccessory = excludeKeywords.some(kw => name.includes(kw) && !name.includes('bike'));

    return hasEbikeKeyword && !isAccessory;
  }

  /**
   * Transform raw product data to our schema
   */
  _transformProduct(raw, source) {
    const Transformer = require('./transformer');
    const transformer = new Transformer(this.config);

    try {
      const product = transformer.transform(raw, source);
      this.stats.total.transformed++;
      return product;
    } catch (error) {
      this.errors.push({ stage: 'transform', source, error: error.message });
      this.stats.total.errors++;
      return null;
    }
  }

  /**
   * Validate product against schema and business rules
   */
  _validateProduct(product) {
    const Validator = require('./validator');
    const validator = new Validator(this.config);

    const result = validator.validate(product);

    if (result.valid) {
      this.stats.total.validated++;
      return true;
    } else {
      if (this.config.validation.strict) {
        this.errors.push({
          stage: 'validation',
          product_id: product.product_id,
          errors: result.errors
        });
        this.stats.total.errors++;
        return false;
      }
      // In non-strict mode, accept with warnings
      this.stats.total.validated++;
      return true;
    }
  }

  /**
   * Remove duplicate products
   */
  _deduplicate() {
    console.log('\nDeduplicating products...');
    const seen = new Map(); // key -> product
    const duplicates = [];

    for (const [id, product] of this.products) {
      const key = this._getDedupeKey(product);

      if (seen.has(key)) {
        const existing = seen.get(key);
        const keeper = this._resolveDuplicate(existing, product);

        if (keeper === product) {
          duplicates.push(existing.product_id);
          seen.set(key, product);
        } else {
          duplicates.push(product.product_id);
        }
      } else {
        seen.set(key, product);
      }
    }

    // Remove duplicates from main map
    for (const id of duplicates) {
      this.products.delete(id);
      this.stats.total.duplicates++;
    }

    console.log(`  Removed ${duplicates.length} duplicates`);
  }

  _getDedupeKey(product) {
    const fields = this.config.deduplication.matchFields;
    return fields.map(f => this._getNestedValue(product, f) || '').join('|').toLowerCase();
  }

  _getNestedValue(obj, path) {
    return path.split('.').reduce((o, k) => (o || {})[k], obj);
  }

  _resolveDuplicate(existing, incoming) {
    const strategy = this.config.deduplication.strategy;

    switch (strategy) {
      case 'keep_newest':
        const existingDate = new Date(existing.metadata?.updated_at || 0);
        const incomingDate = new Date(incoming.metadata?.updated_at || 0);
        return incomingDate > existingDate ? incoming : existing;

      case 'keep_most_complete':
        const existingScore = existing.metadata?.completeness_score || 0;
        const incomingScore = incoming.metadata?.completeness_score || 0;
        return incomingScore > existingScore ? incoming : existing;

      case 'merge':
        return this._mergeProducts(existing, incoming);

      default:
        return existing;
    }
  }

  _mergeProducts(existing, incoming) {
    // Deep merge, preferring non-null values
    const merged = JSON.parse(JSON.stringify(existing));

    const merge = (target, source) => {
      for (const key of Object.keys(source)) {
        if (source[key] === null || source[key] === undefined) continue;

        if (typeof source[key] === 'object' && !Array.isArray(source[key])) {
          target[key] = target[key] || {};
          merge(target[key], source[key]);
        } else if (target[key] === null || target[key] === undefined) {
          target[key] = source[key];
        }
      }
    };

    merge(merged, incoming);
    return merged;
  }

  /**
   * Calculate completeness scores for all products
   */
  _calculateScores() {
    console.log('\nCalculating completeness scores...');
    const Validator = require('./validator');
    const validator = new Validator(this.config);

    for (const [id, product] of this.products) {
      const score = validator.calculateCompletenessScore(product);
      product.metadata = product.metadata || {};
      product.metadata.completeness_score = score;
    }
  }

  /**
   * Store products to disk
   */
  async _storeProducts() {
    console.log('\nStoring products...');
    const catalogDir = path.resolve(__dirname, this.config.paths.catalogDir);

    // Group by category
    const byCategory = {};
    for (const [id, product] of this.products) {
      const cat = product.category || 'other';
      byCategory[cat] = byCategory[cat] || [];
      byCategory[cat].push(product);
    }

    // Write category files
    for (const [category, products] of Object.entries(byCategory)) {
      const categoryDir = path.join(catalogDir, category);
      if (!fs.existsSync(categoryDir)) {
        fs.mkdirSync(categoryDir, { recursive: true });
      }

      // Write individual product files
      for (const product of products) {
        const filePath = path.join(categoryDir, `${product.product_id}.json`);
        fs.writeFileSync(filePath, JSON.stringify(product, null, 2));
        this.stats.total.stored++;
      }

      // Write category index
      const categoryIndex = {
        category,
        count: products.length,
        products: products.map(p => ({
          product_id: p.product_id,
          brand: p.brand?.name,
          model: p.model,
          year: p.year,
          msrp: p.pricing?.msrp
        }))
      };
      fs.writeFileSync(
        path.join(categoryDir, 'index.json'),
        JSON.stringify(categoryIndex, null, 2)
      );
    }

    console.log(`  Stored ${this.stats.total.stored} products in ${Object.keys(byCategory).length} categories`);
  }

  /**
   * Update the main product index
   */
  async _updateIndex() {
    console.log('\nUpdating product index...');
    const indexPath = path.resolve(__dirname, this.config.paths.indexFile);

    // Build statistics
    const stats = {
      total_products: this.products.size,
      total_brands: new Set([...this.products.values()].map(p => p.brand?.slug)).size,
      by_category: {},
      by_price_tier: { budget: 0, mid_range: 0, premium: 0, luxury: 0 },
      by_motor_type: { mid_drive: 0, rear_hub: 0, front_hub: 0 },
      by_class: { class_1: 0, class_2: 0, class_3: 0 },
      price_range: { min_usd: Infinity, max_usd: 0, total: 0 }
    };

    const brands = new Map();
    const productList = [];

    for (const [id, product] of this.products) {
      // Category stats
      const cat = product.category || 'other';
      stats.by_category[cat] = (stats.by_category[cat] || 0) + 1;

      // Price tier
      const tier = product.pricing?.price_tier;
      if (tier && stats.by_price_tier[tier] !== undefined) {
        stats.by_price_tier[tier]++;
      }

      // Motor type
      const motorType = product.motor?.type;
      if (motorType && stats.by_motor_type[motorType] !== undefined) {
        stats.by_motor_type[motorType]++;
      }

      // Class
      const usClass = product.classification?.us_class;
      if (usClass) {
        stats.by_class[`class_${usClass}`]++;
      }

      // Price range
      const msrp = product.pricing?.msrp;
      if (msrp) {
        stats.price_range.min_usd = Math.min(stats.price_range.min_usd, msrp);
        stats.price_range.max_usd = Math.max(stats.price_range.max_usd, msrp);
        stats.price_range.total += msrp;
      }

      // Brand tracking
      const brandSlug = product.brand?.slug;
      if (brandSlug) {
        if (!brands.has(brandSlug)) {
          brands.set(brandSlug, {
            slug: brandSlug,
            name: product.brand.name,
            country: product.brand.country,
            product_count: 0
          });
        }
        brands.get(brandSlug).product_count++;
      }

      // Product list entry
      productList.push({
        product_id: product.product_id,
        brand: product.brand?.name,
        model: product.model,
        year: product.year,
        category: product.category,
        msrp: product.pricing?.msrp,
        class: product.classification?.us_class,
        motor_type: product.motor?.type,
        motor_watts: product.motor?.nominal_watts,
        battery_wh: product.battery?.capacity_wh,
        weight_lbs: product.weight?.bike_lbs,
        rating: product.ratings?.overall_score,
        file: `catalog/${cat}/${product.product_id}.json`
      });
    }

    // Calculate average price
    if (stats.price_range.total > 0) {
      stats.price_range.average_usd = Math.round(stats.price_range.total / this.products.size);
    }
    if (stats.price_range.min_usd === Infinity) {
      stats.price_range.min_usd = 0;
    }
    delete stats.price_range.total;

    // Build index
    const index = {
      name: "E-Bike Product Database",
      description: "Comprehensive database of e-bike models and specifications",
      version: "1.0.0",
      last_updated: new Date().toISOString().split('T')[0],
      schema_version: "1.0.0",
      statistics: stats,
      brands: [...brands.values()].sort((a, b) => b.product_count - a.product_count),
      products: productList.sort((a, b) => (a.brand || '').localeCompare(b.brand || ''))
    };

    fs.writeFileSync(indexPath, JSON.stringify(index, null, 2));
    console.log('  Index updated');
  }

  /**
   * Print pipeline summary
   */
  _printSummary() {
    console.log('\n' + '='.repeat(50));
    console.log('INGESTION PIPELINE SUMMARY');
    console.log('='.repeat(50));
    console.log(`Started:    ${this.stats.started}`);
    console.log(`Completed:  ${this.stats.completed}`);
    console.log('');
    console.log('Totals:');
    console.log(`  Fetched:     ${this.stats.total.fetched}`);
    console.log(`  Transformed: ${this.stats.total.transformed}`);
    console.log(`  Validated:   ${this.stats.total.validated}`);
    console.log(`  Duplicates:  ${this.stats.total.duplicates}`);
    console.log(`  Stored:      ${this.stats.total.stored}`);
    console.log(`  Errors:      ${this.stats.total.errors}`);
    console.log('');

    if (Object.keys(this.stats.sources).length > 0) {
      console.log('By Source:');
      for (const [source, stats] of Object.entries(this.stats.sources)) {
        console.log(`  ${source}: ${stats.products || 0} products`);
      }
    }

    if (this.errors.length > 0) {
      console.log('\nErrors:');
      for (const error of this.errors.slice(0, 10)) {
        console.log(`  - ${error.stage || error.source}: ${error.error}`);
      }
      if (this.errors.length > 10) {
        console.log(`  ... and ${this.errors.length - 10} more`);
      }
    }

    console.log('='.repeat(50));
  }

  _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = IngestionPipeline;
