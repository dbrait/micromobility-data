/**
 * AvantLink Affiliate Data Feed Adapter
 *
 * Fetches e-bike product data from AvantLink affiliate network.
 * Requires free affiliate signup at https://www.avantlink.com
 *
 * Setup:
 * 1. Sign up as affiliate at avantlink.com
 * 2. Join e-bike merchant programs (Rad Power, Aventon, etc.)
 * 3. Get your affiliate_id and website_id from dashboard
 * 4. Set environment variables:
 *    - AVANTLINK_AFFILIATE_ID
 *    - AVANTLINK_WEBSITE_ID
 */

const https = require('https');

class AvantLinkAdapter {
  constructor(config = {}) {
    this.affiliateId = config.affiliateId || process.env.AVANTLINK_AFFILIATE_ID;
    this.websiteId = config.websiteId || process.env.AVANTLINK_WEBSITE_ID;
    this.baseUrl = 'classic.avantlink.com';
    this.rateLimit = config.rateLimit || 1; // requests per second (max 3600/hour)
    this.lastRequest = 0;

    // E-bike related search terms
    this.searchTerms = config.searchTerms || [
      'electric bike',
      'ebike',
      'e-bike',
      'electric bicycle'
    ];

    // Known e-bike merchant IDs on AvantLink (update as needed)
    this.ebikeMerchants = config.merchantIds || null; // null = search all
  }

  /**
   * Fetch all e-bike products
   */
  async fetchAllEbikes(options = {}) {
    if (!this.affiliateId || !this.websiteId) {
      throw new Error(
        'AvantLink credentials not configured. Set AVANTLINK_AFFILIATE_ID and AVANTLINK_WEBSITE_ID environment variables.'
      );
    }

    const allProducts = new Map(); // Dedupe by product_id
    const resultsPerPage = options.resultsPerPage || 100;
    const maxResults = options.maxResults || 1000;

    console.log('  Fetching from AvantLink...');

    for (const searchTerm of this.searchTerms) {
      let offset = 0;
      let hasMore = true;

      while (hasMore && offset < maxResults) {
        try {
          const products = await this._searchProducts({
            searchTerm,
            count: resultsPerPage,
            offset,
            ...options
          });

          if (products.length === 0) {
            hasMore = false;
            break;
          }

          for (const product of products) {
            // Filter for actual e-bikes (not accessories)
            if (this._isEbike(product)) {
              const transformed = this._transformProduct(product);
              if (transformed && !allProducts.has(transformed.product_id)) {
                allProducts.set(transformed.product_id, transformed);
              }
            }
          }

          console.log(`    "${searchTerm}" offset ${offset}: ${products.length} results, ${allProducts.size} e-bikes total`);

          if (products.length < resultsPerPage) {
            hasMore = false;
          } else {
            offset += resultsPerPage;
          }

        } catch (error) {
          console.error(`    Error searching "${searchTerm}": ${error.message}`);
          hasMore = false;
        }
      }
    }

    return Array.from(allProducts.values());
  }

  /**
   * Search products via AvantLink API
   */
  async _searchProducts(options) {
    const params = new URLSearchParams({
      module: 'ProductSearch',
      affiliate_id: this.affiliateId,
      website_id: this.websiteId,
      output: 'json',
      search_term: options.searchTerm,
      search_results_count: options.count || 100,
      search_results_base: options.offset || 0,
      search_results_fields: [
        'Merchant Id',
        'Merchant Name',
        'Product Id',
        'Product SKU',
        'Product Name',
        'Brand Name',
        'Retail Price',
        'Sale Price',
        'Description',
        'Short Description',
        'Thumbnail Image',
        'Medium Image',
        'Large Image',
        'Buy URL',
        'Category Name',
        'Subcategory Name',
        'Department Name',
        'Commission',
        'Price Discount Percent'
      ].join('|')
    });

    // Add optional filters
    if (options.minPrice) {
      params.set('search_price_minimum', options.minPrice);
    }
    if (options.maxPrice) {
      params.set('search_price_maximum', options.maxPrice);
    }
    if (options.onSaleOnly) {
      params.set('search_on_sale_only', '1');
    }
    if (this.ebikeMerchants) {
      params.set('merchant_ids', this.ebikeMerchants.join(','));
    }

    const url = `/api.php?${params.toString()}`;
    const response = await this._request(url);

    // Parse JSON response
    try {
      const data = JSON.parse(response);
      return data || [];
    } catch (e) {
      // Response might be empty or error message
      if (response.includes('error') || response.includes('Error')) {
        throw new Error(response);
      }
      return [];
    }
  }

  /**
   * Check if product is an actual e-bike (not accessory)
   */
  _isEbike(product) {
    const name = (product['Product Name'] || '').toLowerCase();
    const category = (product['Category Name'] || '').toLowerCase();
    const subcategory = (product['Subcategory Name'] || '').toLowerCase();
    const department = (product['Department Name'] || '').toLowerCase();
    const description = (product['Description'] || '').toLowerCase();
    const price = parseFloat(product['Retail Price']) || 0;

    // Must be at least $500 to be an e-bike
    if (price < 500) {
      return false;
    }

    // Exclude common accessories
    const accessoryKeywords = [
      'battery', 'charger', 'rack', 'bag', 'basket', 'fender', 'light',
      'lock', 'helmet', 'mirror', 'bell', 'pump', 'tire', 'tube', 'pedal',
      'seat', 'saddle', 'grip', 'handlebar', 'cable', 'chain', 'tool',
      'kit', 'cover', 'case', 'mount', 'holder', 'phone', 'gps', 'apparel',
      'shirt', 'jacket', 'glove', 'jersey', 'shorts', 'replacement', 'part',
      'accessory', 'accessories', 'spare'
    ];

    for (const keyword of accessoryKeywords) {
      if (name.includes(keyword) && !name.includes('bike')) {
        return false;
      }
    }

    // Check for positive e-bike indicators
    const ebikeKeywords = [
      'electric bike', 'ebike', 'e-bike', 'electric bicycle',
      'pedal assist', 'pedelec'
    ];

    const allText = `${name} ${category} ${subcategory} ${department} ${description}`;

    for (const keyword of ebikeKeywords) {
      if (allText.includes(keyword)) {
        return true;
      }
    }

    // Check category
    if (category.includes('bike') || category.includes('bicycle') ||
        subcategory.includes('bike') || department.includes('bike')) {
      // Has bike in category, check if it mentions motor/electric
      if (allText.includes('motor') || allText.includes('watt') ||
          allText.includes('battery') || allText.includes('electric')) {
        return true;
      }
    }

    return false;
  }

  /**
   * Transform AvantLink product to our schema format
   */
  _transformProduct(product) {
    const name = product['Product Name'] || '';
    const brand = product['Brand Name'] || product['Merchant Name'] || '';
    const retailPrice = parseFloat(product['Retail Price']) || 0;
    const salePrice = parseFloat(product['Sale Price']) || null;
    const description = product['Description'] || product['Short Description'] || '';

    // Extract specs from description
    const specs = this._extractSpecsFromDescription(description);

    // Determine category
    const category = this._inferCategory(name, product['Category Name'], product['Subcategory Name']);

    // Clean up model name
    const modelName = this._extractModelName(name, brand);

    return {
      source: 'avantlink',
      source_id: product['Product Id'],
      source_sku: product['Product SKU'],
      merchant_id: product['Merchant Id'],
      merchant_name: product['Merchant Name'],

      product_id: this._generateProductId(brand, modelName),

      // Brand info
      brand: brand,
      brand_slug: this._slugify(brand),

      // Model info
      model: modelName,
      name: name,
      year: new Date().getFullYear(),

      // Category
      category: category,

      // Pricing
      price: retailPrice,
      sale_price: salePrice && salePrice < retailPrice ? salePrice : null,
      price_currency: 'USD',
      discount_percent: parseFloat(product['Price Discount Percent']) || null,

      // Extracted specs
      ...specs,

      // Description
      description: description,
      short_description: product['Short Description'],

      // Images
      images: this._collectImages(product),
      image_url: product['Large Image'] || product['Medium Image'] || product['Thumbnail Image'],

      // Purchase URL (with affiliate tracking)
      url: product['Buy URL'],

      // Commission info
      commission: product['Commission'],

      // Categories from feed
      feed_category: product['Category Name'],
      feed_subcategory: product['Subcategory Name'],
      feed_department: product['Department Name']
    };
  }

  /**
   * Extract specifications from product description
   */
  _extractSpecsFromDescription(description) {
    const specs = {};
    if (!description) return specs;

    const text = description.toLowerCase();

    // Motor power
    const motorMatch = text.match(/(\d{3,4})\s*w(?:att)?(?:\s+motor)?/i);
    if (motorMatch) specs.motor_watts = parseInt(motorMatch[1]);

    // Peak motor power
    const peakMatch = text.match(/(\d{3,4})\s*w(?:att)?\s*peak/i);
    if (peakMatch) specs.motor_peak_watts = parseInt(peakMatch[1]);

    // Battery capacity
    const batteryWhMatch = text.match(/(\d{3,4})\s*wh/i);
    if (batteryWhMatch) specs.battery_wh = parseInt(batteryWhMatch[1]);

    // Battery voltage
    const voltageMatch = text.match(/(\d{2,3})\s*v(?:olt)?/i);
    if (voltageMatch) specs.battery_voltage = parseInt(voltageMatch[1]);

    // Range
    const rangeMatch = text.match(/(?:range|up to)\s*(\d{2,3})\+?\s*(?:mi|miles)/i);
    if (rangeMatch) specs.range_max_miles = parseInt(rangeMatch[1]);

    // Top speed
    const speedMatch = text.match(/(\d{2})\+?\s*mph/i);
    if (speedMatch) specs.top_speed_mph = parseInt(speedMatch[1]);

    // Weight
    const weightMatch = text.match(/(?:weight|weighs?)[:\s]*(\d{2,3})\s*(?:lbs?|pounds)/i);
    if (weightMatch) specs.weight_lbs = parseInt(weightMatch[1]);

    // Class
    const classMatch = text.match(/class\s*([123])/i);
    if (classMatch) specs.us_class = parseInt(classMatch[1]);

    // Motor type
    if (text.includes('mid-drive') || text.includes('mid drive') || text.includes('center motor')) {
      specs.motor_type = 'mid_drive';
    } else if (text.includes('hub motor') || text.includes('rear hub') || text.includes('rear motor')) {
      specs.motor_type = 'rear_hub';
    } else if (text.includes('front hub') || text.includes('front motor')) {
      specs.motor_type = 'front_hub';
    }

    // Throttle
    if (text.includes('throttle')) {
      specs.has_throttle = true;
    }

    // Brake type
    if (text.includes('hydraulic') && text.includes('disc')) {
      specs.brake_type = 'hydraulic_disc';
    } else if (text.includes('mechanical') && text.includes('disc')) {
      specs.brake_type = 'mechanical_disc';
    }

    // Gears
    const gearMatch = text.match(/(\d{1,2})\s*speed/i);
    if (gearMatch) specs.gears = parseInt(gearMatch[1]);

    // Wheel size
    const wheelMatch = text.match(/(\d{2})["\s]*(?:inch|")/i);
    if (wheelMatch) specs.wheel_size = parseInt(wheelMatch[1]);

    // Frame material
    if (text.includes('aluminum') || text.includes('alloy')) {
      specs.frame_material = 'aluminum';
    } else if (text.includes('carbon')) {
      specs.frame_material = 'carbon';
    } else if (text.includes('steel')) {
      specs.frame_material = 'steel';
    }

    return specs;
  }

  /**
   * Infer category from product info
   */
  _inferCategory(name, category, subcategory) {
    const text = `${name} ${category} ${subcategory}`.toLowerCase();

    if (text.includes('cargo') || text.includes('utility')) return 'cargo';
    if (text.includes('mountain') || text.includes('mtb')) return 'mountain';
    if (text.includes('fold')) return 'folding';
    if (text.includes('fat') || text.includes('all-terrain')) return 'fat_tire';
    if (text.includes('road')) return 'road';
    if (text.includes('cruiser')) return 'cruiser';
    if (text.includes('city') || text.includes('urban')) return 'city';
    if (text.includes('commut')) return 'commuter';
    if (text.includes('trike') || text.includes('tricycle')) return 'cargo';
    if (text.includes('moped')) return 'moped_style';

    return 'commuter'; // Default
  }

  /**
   * Extract clean model name from product name
   */
  _extractModelName(name, brand) {
    let model = name;

    // Remove brand from start
    if (brand && model.toLowerCase().startsWith(brand.toLowerCase())) {
      model = model.substring(brand.length).trim();
    }

    // Remove common suffixes
    model = model
      .replace(/\s*-\s*electric\s*(bike|bicycle).*$/i, '')
      .replace(/\s*electric\s*(bike|bicycle).*$/i, '')
      .replace(/\s*e-?bike.*$/i, '')
      .replace(/\s*\([^)]*\)\s*$/i, '')
      .replace(/\s*-\s*\d{4}$/i, '') // Remove year
      .trim();

    // Remove color if at end
    const colors = ['black', 'white', 'red', 'blue', 'green', 'gray', 'grey', 'silver', 'orange'];
    for (const color of colors) {
      const colorRegex = new RegExp(`\\s*-?\\s*${color}\\s*$`, 'i');
      model = model.replace(colorRegex, '');
    }

    return model.trim() || name;
  }

  /**
   * Generate product ID
   */
  _generateProductId(brand, model) {
    const brandSlug = this._slugify(brand);
    const modelSlug = this._slugify(model);
    const year = new Date().getFullYear();
    return `${brandSlug}-${modelSlug}-${year}`;
  }

  /**
   * Collect all available images
   */
  _collectImages(product) {
    const images = [];

    if (product['Large Image']) {
      images.push({ url: product['Large Image'], type: 'large' });
    }
    if (product['Medium Image']) {
      images.push({ url: product['Medium Image'], type: 'medium' });
    }
    if (product['Thumbnail Image']) {
      images.push({ url: product['Thumbnail Image'], type: 'thumbnail' });
    }

    return images;
  }

  /**
   * Make HTTP request with rate limiting
   */
  async _request(path) {
    // Rate limiting
    const now = Date.now();
    const minInterval = 1000 / this.rateLimit;
    const elapsed = now - this.lastRequest;

    if (elapsed < minInterval) {
      await this._sleep(minInterval - elapsed);
    }

    this.lastRequest = Date.now();

    return new Promise((resolve, reject) => {
      const options = {
        hostname: this.baseUrl,
        path: path,
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'EbikeFacts/1.0'
        }
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          if (res.statusCode === 401 || res.statusCode === 403) {
            reject(new Error('Authentication failed - check affiliate credentials'));
            return;
          }
          if (res.statusCode === 429) {
            reject(new Error('Rate limited - try again later'));
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode}: ${data.substring(0, 200)}`));
            return;
          }
          resolve(data);
        });
      });

      req.on('error', reject);
      req.setTimeout(30000, () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });

      req.end();
    });
  }

  _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  _slugify(text) {
    if (!text) return '';
    return text
      .toString()
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }
}

module.exports = AvantLinkAdapter;
