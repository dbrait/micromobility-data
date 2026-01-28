/**
 * Manufacturer Website Scraper
 *
 * Respectfully scrapes e-bike product data from manufacturer websites.
 * Follows robots.txt, rate limits, and best practices.
 */

const https = require('https');
const http = require('http');
const { URL } = require('url');

class ManufacturerScraper {
  constructor(config) {
    this.config = config;
    this.userAgent = config.userAgent || 'EbikeFacts/1.0';
    this.rateLimit = config.rateLimit || 0.2; // requests per second
    this.lastRequest = 0;
  }

  /**
   * Scrape products from a manufacturer site
   */
  async scrape(brandSlug, siteConfig) {
    const { baseUrl, productsPath } = siteConfig;

    // Check robots.txt first
    if (this.config.respectRobotsTxt) {
      const allowed = await this._checkRobotsTxt(baseUrl, productsPath);
      if (!allowed) {
        console.log(`    Robots.txt disallows scraping ${productsPath}`);
        return [];
      }
    }

    // Scrape based on brand
    switch (brandSlug) {
      case 'rad-power-bikes':
        return this._scrapeRadPower(baseUrl, productsPath);
      case 'lectric':
        return this._scrapeLectric(baseUrl, productsPath);
      case 'aventon':
        return this._scrapeAventon(baseUrl, productsPath);
      default:
        return this._scrapeGeneric(baseUrl, productsPath, brandSlug);
    }
  }

  /**
   * Check robots.txt
   */
  async _checkRobotsTxt(baseUrl, path) {
    try {
      const robotsUrl = new URL('/robots.txt', baseUrl).href;
      const robotsTxt = await this._fetch(robotsUrl);

      // Simple robots.txt parsing
      const lines = robotsTxt.split('\n');
      let inUserAgentBlock = false;

      for (const line of lines) {
        const trimmed = line.trim().toLowerCase();

        if (trimmed.startsWith('user-agent:')) {
          const agent = trimmed.split(':')[1].trim();
          inUserAgentBlock = (agent === '*' || agent === 'ebikefacts');
        }

        if (inUserAgentBlock && trimmed.startsWith('disallow:')) {
          const disallowed = trimmed.split(':')[1].trim();
          if (disallowed && path.startsWith(disallowed)) {
            return false;
          }
        }
      }

      return true;
    } catch (error) {
      // If no robots.txt, assume allowed
      return true;
    }
  }

  /**
   * Scrape Rad Power Bikes using Shopify products.json API
   */
  async _scrapeRadPower(baseUrl, productsPath) {
    const products = [];

    try {
      // Shopify stores expose products.json endpoint
      const url = `${baseUrl}/products.json?limit=250`;
      const response = await this._fetch(url);
      const data = JSON.parse(response);

      if (data.products && Array.isArray(data.products)) {
        for (const item of data.products) {
          // Use positive identification - must be an e-bike and not an accessory
          if (this._isAccessory(item) || !this._isEbike(item)) {
            continue;
          }

          products.push(this._parseShopifyProduct(item, baseUrl, 'Rad Power Bikes'));
        }
      }

    } catch (error) {
      console.error(`Error scraping Rad Power: ${error.message}`);
      // Fallback to collection page scraping
      return this._scrapeShopifyCollection(baseUrl, productsPath, 'Rad Power Bikes');
    }

    return products;
  }

  /**
   * Scrape Lectric eBikes using Shopify products.json API
   */
  async _scrapeLectric(baseUrl, productsPath) {
    const products = [];

    try {
      const url = `${baseUrl}/products.json?limit=250`;
      const response = await this._fetch(url);
      const data = JSON.parse(response);

      if (data.products && Array.isArray(data.products)) {
        for (const item of data.products) {
          // Use positive identification - must be an e-bike and not an accessory
          if (this._isAccessory(item) || !this._isEbike(item)) {
            continue;
          }

          products.push(this._parseShopifyProduct(item, baseUrl, 'Lectric eBikes'));
        }
      }

    } catch (error) {
      console.error(`Error scraping Lectric: ${error.message}`);
      return this._scrapeShopifyCollection(baseUrl, productsPath, 'Lectric eBikes');
    }

    return products;
  }

  /**
   * Scrape Aventon using Shopify products.json API
   */
  async _scrapeAventon(baseUrl, productsPath) {
    const products = [];

    try {
      const url = `${baseUrl}/products.json?limit=250`;
      const response = await this._fetch(url, 60000); // Longer timeout for Aventon
      const data = JSON.parse(response);

      if (data.products && Array.isArray(data.products)) {
        for (const item of data.products) {
          // Use positive identification - must be an e-bike and not an accessory
          if (this._isAccessory(item) || !this._isEbike(item)) {
            continue;
          }

          products.push(this._parseShopifyProduct(item, baseUrl, 'Aventon'));
        }
      }

    } catch (error) {
      console.error(`Error scraping Aventon: ${error.message}`);
      return this._scrapeShopifyCollection(baseUrl, productsPath, 'Aventon');
    }

    return products;
  }

  /**
   * Parse Shopify product JSON into our format
   */
  _parseShopifyProduct(item, baseUrl, brandName) {
    const variant = item.variants?.[0] || {};
    const price = parseFloat(variant.price) || 0;

    // Extract specs from body_html if available
    const specs = this._extractSpecsFromHtml(item.body_html || '');

    // Try to determine category from tags or title
    const tags = item.tags || [];
    const title = item.title || '';
    const cleanedName = this._cleanProductName(title);
    const modelName = this._extractModelName(cleanedName, brandName);

    return {
      product_id: `${this._slugify(brandName)}-${this._slugify(modelName)}-${new Date().getFullYear()}`,
      name: modelName,
      price: price,
      sale_price: variant.compare_at_price ? parseFloat(variant.compare_at_price) : null,
      url: `${baseUrl}/products/${item.handle}`,
      image: item.images?.[0]?.src || item.image?.src,
      images: item.images?.map(img => img.src) || [],
      category: this._inferCategory(title, tags),
      brand: brandName,
      in_stock: variant.available !== false,
      sku: variant.sku,
      weight: variant.weight ? variant.weight * 2.205 : null, // Convert kg to lbs if present
      ...specs // Merge extracted specs
    };
  }

  /**
   * Extract specifications from product HTML description
   */
  _extractSpecsFromHtml(html) {
    const specs = {};

    if (!html) return specs;

    // Remove HTML tags for easier parsing
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

    // Motor power
    const motorMatch = text.match(/(\d{3,4})\s*[Ww](?:att)?(?:\s+motor)?/i);
    if (motorMatch) specs.motor_watts = parseInt(motorMatch[1]);

    // Battery capacity
    const batteryMatch = text.match(/(\d{3,4})\s*[Ww]h/i);
    if (batteryMatch) specs.battery_wh = parseInt(batteryMatch[1]);

    // Voltage
    const voltageMatch = text.match(/(\d{2})[Vv](?:olt)?/i);
    if (voltageMatch) specs.voltage = parseInt(voltageMatch[1]);

    // Range
    const rangeMatch = text.match(/(?:range|up to)\s*(\d{2,3})\+?\s*(?:mi|miles)/i);
    if (rangeMatch) specs.range_max = parseInt(rangeMatch[1]);

    // Top speed
    const speedMatch = text.match(/(\d{2})\+?\s*(?:mph|miles per hour)/i);
    if (speedMatch) specs.top_speed = parseInt(speedMatch[1]);

    // Weight
    const weightMatch = text.match(/(?:weight|weighs?)[\s:]*(\d{2,3})\s*(?:lbs?|pounds)/i);
    if (weightMatch) specs.weight = parseInt(weightMatch[1]);

    // Class
    const classMatch = text.match(/class\s*([123])/i);
    if (classMatch) specs.class = parseInt(classMatch[1]);

    // Motor type
    if (text.match(/mid[- ]?drive/i)) specs.motor_type = 'mid_drive';
    else if (text.match(/hub\s*motor|rear\s*hub/i)) specs.motor_type = 'rear_hub';

    // Throttle
    if (text.match(/throttle/i)) specs.has_throttle = true;

    return specs;
  }

  /**
   * Fallback: Scrape Shopify collection page
   */
  async _scrapeShopifyCollection(baseUrl, productsPath, brandName) {
    const products = [];

    try {
      // Try collection JSON endpoint
      const collectionUrl = `${baseUrl}${productsPath}.json`;
      const response = await this._fetch(collectionUrl);
      const data = JSON.parse(response);

      if (data.products) {
        for (const item of data.products) {
          products.push(this._parseShopifyProduct(item, baseUrl, brandName));
        }
      }
    } catch (error) {
      // Collection JSON not available
      console.log(`    Collection JSON not available for ${brandName}`);
    }

    return products;
  }

  /**
   * Generic scraper for unknown sites
   */
  async _scrapeGeneric(baseUrl, productsPath, brandSlug) {
    const products = [];

    try {
      const url = `${baseUrl}${productsPath}`;
      const html = await this._fetch(url);

      // Try to find JSON-LD structured data
      const jsonLdMatch = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);

      if (jsonLdMatch) {
        for (const script of jsonLdMatch) {
          try {
            const jsonContent = script.match(/<script[^>]*>([\s\S]*?)<\/script>/i)[1];
            const data = JSON.parse(jsonContent);

            if (data['@type'] === 'Product' || (Array.isArray(data) && data[0]?.['@type'] === 'Product')) {
              const items = Array.isArray(data) ? data : [data];
              for (const item of items) {
                if (item['@type'] === 'Product') {
                  products.push({
                    name: item.name,
                    price: item.offers?.price,
                    url: item.url || `${baseUrl}${productsPath}`,
                    image: item.image,
                    brand: item.brand?.name || brandSlug
                  });
                }
              }
            }
          } catch (e) {
            // Invalid JSON, continue
          }
        }
      }

    } catch (error) {
      console.error(`Error scraping ${brandSlug}: ${error.message}`);
    }

    return products;
  }

  /**
   * Check if a product is an accessory (not an e-bike)
   */
  _isAccessory(item) {
    const title = (item.title || '').toLowerCase();
    const type = (item.product_type || '').toLowerCase();
    const tags = (item.tags || []).join(' ').toLowerCase();

    // Common accessory keywords
    const accessoryKeywords = [
      'battery', 'charger', 'rack', 'bag', 'basket', 'fender', 'light',
      'lock', 'helmet', 'mirror', 'bell', 'pump', 'tire', 'tube', 'pedal',
      'seat', 'saddle', 'grip', 'handlebar', 'cable', 'brake pad', 'chain',
      'tool', 'kit', 'cover', 'case', 'mount', 'holder', 'phone', 'gps',
      'decal', 'sticker', 'apparel', 'shirt', 't-shirt', 'jacket', 'glove',
      'upgrade', 'accessory', 'accessories', 'spare', 'replacement', 'part',
      'child seat', 'kid seat', 'trailer', 'cargo box', 'panniers',
      'headlight', 'taillight', 'kickstand', 'running board', 'deckpad',
      'console', 'caboose', 'display', 'key', 'keys', 'rotor', 'inflator',
      'cushion', 'package', 'bundle', 'family kit', 'starter kit', 'shield',
      'local bike shop', 'service', 'protection plan', 'warranty'
    ];

    // Check title and type
    for (const keyword of accessoryKeywords) {
      if (title.includes(keyword) || type.includes(keyword)) {
        return true;
      }
    }

    // Check tags
    if (tags.includes('accessory') || tags.includes('accessories') ||
        tags.includes('parts') || tags.includes('spare')) {
      return true;
    }

    return false;
  }

  /**
   * Check if a product is actually an e-bike (positive identification)
   */
  _isEbike(item) {
    const title = (item.title || '').toLowerCase();
    const type = (item.product_type || '').toLowerCase();
    const tags = (item.tags || []).join(' ').toLowerCase();
    const price = parseFloat(item.variants?.[0]?.price) || 0;

    // Price must be reasonable for an e-bike ($700+)
    if (price < 700) {
      return false;
    }

    // Check product type
    if (type.includes('bike') || type.includes('ebike') || type === 'electric bikes') {
      return true;
    }

    // Check tags
    if (tags.includes('ebike') || tags.includes('electric bike') ||
        tags.includes('e-bike') || tags.includes('bicycle')) {
      return true;
    }

    // Check for common e-bike model patterns in title
    // Rad Power models
    if (title.match(/rad(runner|wagon|rover|expand|mission|mini|city|trike|kick|ster)/i)) {
      return true;
    }

    // Lectric models
    if (title.match(/^xp\s|^xp[0-9]|xpedition|xplorer|xpress|xpeak|xpremium/i)) {
      return true;
    }

    // Aventon models
    if (title.match(/aventure|pace|level|soltera|abound|sinch|ramblas/i)) {
      return true;
    }

    return false;
  }

  /**
   * Clean up product name (remove promotional text)
   */
  _cleanProductName(name) {
    if (!name) return name;

    // Remove promotional suffixes and color/variant info
    let cleaned = name
      // Remove FREE offers
      .replace(/\s*\+\s*FREE.*$/i, '')
      .replace(/\s*\(.*FREE.*\)$/i, '')
      .replace(/\s*-\s*FREE.*$/i, '')
      // Remove price values
      .replace(/\s*\$\d+(\.\d+)?.*value.*$/i, '')
      .replace(/\s*\d+\s*value.*$/i, '')
      // Remove special offers
      .replace(/\s*special\s*offer.*$/i, '')
      .replace(/\s*\|\s*.*$/i, '')
      .replace(/\s*–\s*.*sale.*$/i, '')
      // Normalize eBike suffix
      .replace(/\s+e-?bike$/i, '')
      .trim();

    return cleaned;
  }

  /**
   * Deduplicate product name to create a cleaner model name
   * E.g., "XPedition2 Stratus White Long Range Dual Battery" -> "XPedition2"
   */
  _extractModelName(name, brandName) {
    if (!name) return name;

    // Map of brand -> known model patterns
    const modelPatterns = {
      'Rad Power Bikes': [
        /^(RadRunner™?\s*\d*\s*Max)/i,
        /^(RadRunner™?\s*\d*\s*Plus)/i,
        /^(RadRunner™?\s*\d*)/i,
        /^(RadWagon\s*\d*)/i,
        /^(RadRover\s*\d*\s*Plus)/i,
        /^(RadRover\s*\d*)/i,
        /^(RadExpand™?\s*\d*\s*Plus)/i,
        /^(RadExpand™?\s*\d*)/i,
        /^(RadMission\s*\d*)/i,
        /^(RadMini\s*\d*)/i,
        /^(RadCity\s*\d*\s*Plus)/i,
        /^(RadCity\s*\d*)/i,
        /^(RadTrike\s*\d*)/i,
        /^(Radster\s*\d*)/i,
        /^(RadKick\s*\d*)/i
      ],
      'Lectric eBikes': [
        /^(XP\s*\d*\.?\d*)/i,
        /^(XP\s*Lite\s*\d*\.?\d*)/i,
        /^(XPedition\s*\d*)/i,
        /^(XPlorer)/i,
        /^(XPress\s*\d*)/i,
        /^(XPeak\s*\d*)/i,
        /^(XP\s*Trike\s*\d*)/i,
        /^(XPremium)/i
      ],
      'Aventon': [
        /^(Aventure\s*\d*)/i,
        /^(Pace\s*\d*)/i,
        /^(Level\.?\d*)/i,
        /^(Soltera\.?\d*)/i,
        /^(Abound)/i,
        /^(Sinch\.?\d*)/i,
        /^(Ramblas)/i
      ]
    };

    const patterns = modelPatterns[brandName] || [];
    for (const pattern of patterns) {
      const match = name.match(pattern);
      if (match) {
        return match[1].trim();
      }
    }

    // Fallback: just return the cleaned name
    return this._cleanProductName(name);
  }

  /**
   * Infer category from product name
   */
  _inferCategory(name, tags = []) {
    const text = `${name} ${tags.join(' ')}`.toLowerCase();

    if (text.includes('cargo') || text.includes('utility')) return 'cargo';
    if (text.includes('mountain') || text.includes('mtb')) return 'mountain';
    if (text.includes('fold')) return 'folding';
    if (text.includes('fat') || text.includes('all-terrain')) return 'fat_tire';
    if (text.includes('road')) return 'road';
    if (text.includes('cruiser')) return 'cruiser';
    if (text.includes('commut')) return 'commuter';
    if (text.includes('city')) return 'city';

    return 'commuter'; // Default
  }

  /**
   * Make HTTP request with rate limiting
   */
  async _fetch(url, timeout = 30000) {
    // Rate limiting
    const now = Date.now();
    const minInterval = 1000 / this.rateLimit;
    const elapsed = now - this.lastRequest;

    if (elapsed < minInterval) {
      await this._sleep(minInterval - elapsed);
    }

    this.lastRequest = Date.now();

    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(url);
      const protocol = parsedUrl.protocol === 'https:' ? https : http;

      const options = {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port,
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'GET',
        headers: {
          'User-Agent': this.userAgent,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5'
        }
      };

      const req = protocol.request(options, (res) => {
        // Handle redirects
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          const redirectUrl = new URL(res.headers.location, url).href;
          this._fetch(redirectUrl, timeout).then(resolve).catch(reject);
          return;
        }

        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }

        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => resolve(data));
      });

      req.on('error', reject);
      req.setTimeout(timeout || 60000, () => {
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
    return text
      .toString()
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }
}

module.exports = ManufacturerScraper;
