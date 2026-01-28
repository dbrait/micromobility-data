/**
 * BikeBook Adapter
 *
 * Fetches bicycle data from BikeBook.io - an open source bicycle database.
 * https://github.com/bikeindex/bikebook
 *
 * BikeBook contains ~11,000+ bikes with specifications.
 * Data is stored in flat JSON files and accessible via REST API.
 *
 * Note: BikeBook primarily contains traditional bikes. E-bike coverage
 * is limited but growing. Best used to supplement other data sources.
 */

const https = require('https');
const http = require('http');

class BikeBookAdapter {
  constructor(config = {}) {
    // Primary API endpoint
    this.apiHost = config.apiHost || 'bikebook.io';

    // Fallback to GitHub raw content if API is down
    this.githubHost = 'raw.githubusercontent.com';
    this.githubPath = '/bikeindex/bikebook/master';

    this.rateLimit = config.rateLimit || 2; // requests per second
    this.lastRequest = 0;
    this.useGithubFallback = config.useGithubFallback || false;

    // Known e-bike manufacturers in BikeBook (may need updates)
    this.ebikeManufacturers = config.ebikeManufacturers || [
      'Trek',
      'Specialized',
      'Giant',
      'Cannondale',
      'Scott',
      'Bulls',
      'Gazelle',
      'Riese & Muller',
      'Tern',
      'Benno',
      'Yuba',
      'Blix',
      'Batch',
      'Electra',
      'Felt',
      'Fuji',
      'Haibike',
      'Kalkhoff',
      'Kona',
      'Marin',
      'Norco',
      'Orbea',
      'Pivot',
      'Raleigh',
      'Rocky Mountain',
      'Santa Cruz',
      'Schwinn',
      'Stromer',
      'Surly',
      'Xtracycle'
    ];

    // Keywords to identify e-bikes in model names
    this.ebikeKeywords = [
      'e-', 'e+', 'electric', 'powerfly', 'rail', 'fuel ex-e',
      'turbo', 'vado', 'como', 'creo', 'levo', 'kenevo',
      'trance e', 'reign e', 'stance e', 'explore e',
      'moterra', 'topstone neo', 'tesoro neo', 'synapse neo',
      'bosch', 'shimano steps', 'fazua', 'brose',
      'haibike', 'sduro', 'xduro', 'allmtn', 'hardseven',
      'powerfly', 'domane+', 'verve+', 'allant+',
      'stromer', 'st1', 'st2', 'st3', 'st5', 'st7'
    ];
  }

  /**
   * Fetch all available e-bikes
   */
  async fetchAllEbikes(options = {}) {
    const allProducts = [];
    const years = options.years || this._getRecentYears(options.yearsBack || 5);

    console.log('  Fetching from BikeBook...');

    // First, get the manufacturer index
    let manufacturers;
    try {
      manufacturers = await this._fetchManufacturerIndex();
      console.log(`    Found ${Object.keys(manufacturers).length} manufacturers`);
    } catch (error) {
      console.error(`    Error fetching index: ${error.message}`);
      // Fall back to known e-bike manufacturers
      manufacturers = {};
      for (const mfr of this.ebikeManufacturers) {
        manufacturers[mfr.toLowerCase()] = { name: mfr };
      }
    }

    // Filter to e-bike manufacturers or all if specified
    const targetManufacturers = options.allManufacturers
      ? Object.keys(manufacturers)
      : this.ebikeManufacturers;

    for (const manufacturer of targetManufacturers) {
      // Check if manufacturer exists in index
      const mfrKey = manufacturer.toLowerCase().replace(/\s+/g, '_');
      const mfrData = manufacturers[mfrKey] || manufacturers[manufacturer.toLowerCase()];

      if (!mfrData && !options.allManufacturers) {
        continue; // Skip if not in index
      }

      try {
        // Get models for this manufacturer
        const models = await this._fetchModelList(manufacturer);

        if (!models || models.length === 0) {
          continue;
        }

        // Filter for e-bike models
        const ebikeModels = models.filter(model => this._isEbikeModel(model));

        if (ebikeModels.length === 0) {
          continue;
        }

        console.log(`    ${manufacturer}: ${ebikeModels.length} e-bike models`);

        // Fetch details for each e-bike model
        for (const model of ebikeModels) {
          for (const year of years) {
            try {
              const bikeData = await this._fetchBikeDetails(manufacturer, year, model);

              if (bikeData) {
                const transformed = this._transformBike(bikeData, manufacturer, year, model);
                if (transformed) {
                  allProducts.push(transformed);
                }
              }
            } catch (error) {
              // Model might not exist for this year, that's OK
              if (!error.message.includes('404')) {
                console.error(`      Error: ${model} ${year}: ${error.message}`);
              }
            }
          }
        }

      } catch (error) {
        console.error(`    Error with ${manufacturer}: ${error.message}`);
      }
    }

    return allProducts;
  }

  /**
   * Fetch the manufacturer index
   */
  async _fetchManufacturerIndex() {
    try {
      const data = await this._request('/assets/index.json');
      return JSON.parse(data);
    } catch (error) {
      // Try GitHub fallback
      if (this.useGithubFallback) {
        const data = await this._requestGithub('/assets/index.json');
        return JSON.parse(data);
      }
      throw error;
    }
  }

  /**
   * Fetch model list for a manufacturer
   */
  async _fetchModelList(manufacturer) {
    const encodedMfr = encodeURIComponent(manufacturer);

    try {
      const data = await this._request(`/model_list?manufacturer=${encodedMfr}`);
      return JSON.parse(data);
    } catch (error) {
      // Try GitHub fallback - model_list.json in manufacturer folder
      if (this.useGithubFallback) {
        const mfrPath = manufacturer.toLowerCase().replace(/\s+/g, '_');
        const data = await this._requestGithub(`/bike_data/${mfrPath}/model_list.json`);
        return JSON.parse(data);
      }
      throw error;
    }
  }

  /**
   * Fetch details for a specific bike
   */
  async _fetchBikeDetails(manufacturer, year, model) {
    const params = new URLSearchParams({
      manufacturer: manufacturer,
      year: year.toString(),
      frame_model: model
    });

    try {
      const data = await this._request(`/?${params.toString()}`);
      return JSON.parse(data);
    } catch (error) {
      if (error.message.includes('404')) {
        return null; // Bike doesn't exist for this year
      }
      throw error;
    }
  }

  /**
   * Check if a model name indicates an e-bike
   */
  _isEbikeModel(modelName) {
    const nameLower = modelName.toLowerCase();

    for (const keyword of this.ebikeKeywords) {
      if (nameLower.includes(keyword.toLowerCase())) {
        return true;
      }
    }

    return false;
  }

  /**
   * Transform BikeBook data to our schema
   */
  _transformBike(bikeData, manufacturer, year, model) {
    // BikeBook data structure varies, handle flexibly
    const msrp = this._parsePrice(bikeData.msrp || bikeData.price || bikeData.retail_price);

    // Skip if price is too low (likely not an e-bike or incomplete data)
    if (msrp && msrp < 500) {
      return null;
    }

    return {
      source: 'bikebook',
      source_id: `${this._slugify(manufacturer)}-${this._slugify(model)}-${year}`,

      product_id: this._generateProductId(manufacturer, model, year),

      // Brand info
      brand: manufacturer,
      brand_slug: this._slugify(manufacturer),

      // Model info
      model: model,
      year: year,

      // Category
      category: this._inferCategory(model, bikeData),

      // Pricing
      price: msrp,
      price_currency: 'USD',

      // Frame specs
      frame_material: this._normalizeFrameMaterial(bikeData.frame_material || bikeData.frame),

      // Wheel specs
      wheel_size: this._parseWheelSize(bikeData.wheel_size || bikeData.wheels),

      // Weight
      weight_lbs: this._parseWeight(bikeData.weight),

      // Components (if available)
      fork: bikeData.fork,
      headset: bikeData.headset,
      stem: bikeData.stem,
      handlebars: bikeData.handlebars || bikeData.handlebar,
      grips: bikeData.grips,
      brakes: bikeData.brakes,
      brake_levers: bikeData.brake_levers,
      derailleur_front: bikeData.derailleur_front || bikeData.front_derailleur,
      derailleur_rear: bikeData.derailleur_rear || bikeData.rear_derailleur,
      shifters: bikeData.shifters,
      crankset: bikeData.crankset || bikeData.crank,
      bottom_bracket: bikeData.bottom_bracket,
      chain: bikeData.chain,
      cassette: bikeData.cassette,
      pedals: bikeData.pedals,
      saddle: bikeData.saddle || bikeData.seat,
      seatpost: bikeData.seatpost || bikeData.seat_post,
      hubs: bikeData.hubs,
      rims: bikeData.rims,
      spokes: bikeData.spokes,
      tires: bikeData.tires,

      // E-bike specific (if available)
      motor_brand: bikeData.motor_brand || bikeData.motor,
      motor_model: bikeData.motor_model,
      battery: bikeData.battery,
      display: bikeData.display,
      range_miles: bikeData.range_miles || bikeData.range,

      // Sizes
      sizes_available: bikeData.sizes || bikeData.size,

      // Colors
      colors_available: bikeData.colors || bikeData.color,

      // URLs
      url: bikeData.url || bikeData.product_url,

      // Images
      image_url: bikeData.image || bikeData.image_url,

      // Raw data for reference
      _raw: bikeData
    };
  }

  /**
   * Generate product ID
   */
  _generateProductId(manufacturer, model, year) {
    return `${this._slugify(manufacturer)}-${this._slugify(model)}-${year}`;
  }

  /**
   * Infer category from model name and data
   */
  _inferCategory(model, data) {
    const text = `${model} ${data.category || ''} ${data.type || ''}`.toLowerCase();

    if (text.includes('cargo') || text.includes('utility') || text.includes('longtail')) return 'cargo';
    if (text.includes('mountain') || text.includes('mtb') || text.includes('trail')) return 'mountain';
    if (text.includes('fold')) return 'folding';
    if (text.includes('fat')) return 'fat_tire';
    if (text.includes('road') || text.includes('gravel')) return 'road';
    if (text.includes('cruiser')) return 'cruiser';
    if (text.includes('city') || text.includes('urban')) return 'city';
    if (text.includes('commut')) return 'commuter';

    return 'commuter'; // Default
  }

  /**
   * Parse price from various formats
   */
  _parsePrice(price) {
    if (!price) return null;
    if (typeof price === 'number') return price;

    const cleaned = price.toString().replace(/[$,]/g, '');
    const parsed = parseFloat(cleaned);
    return isNaN(parsed) ? null : parsed;
  }

  /**
   * Parse wheel size
   */
  _parseWheelSize(wheelSize) {
    if (!wheelSize) return null;

    const match = wheelSize.toString().match(/(\d{2})/);
    if (match) {
      return parseInt(match[1]);
    }
    return null;
  }

  /**
   * Parse weight
   */
  _parseWeight(weight) {
    if (!weight) return null;

    const text = weight.toString().toLowerCase();

    // Try to find lbs
    const lbsMatch = text.match(/([\d.]+)\s*(?:lbs?|pounds?)/);
    if (lbsMatch) {
      return parseFloat(lbsMatch[1]);
    }

    // Try kg and convert
    const kgMatch = text.match(/([\d.]+)\s*(?:kg|kilos?)/);
    if (kgMatch) {
      return Math.round(parseFloat(kgMatch[1]) * 2.20462 * 10) / 10;
    }

    return null;
  }

  /**
   * Normalize frame material
   */
  _normalizeFrameMaterial(material) {
    if (!material) return null;

    const text = material.toLowerCase();

    if (text.includes('carbon')) return 'carbon';
    if (text.includes('aluminum') || text.includes('alloy') || text.includes('aluminium')) return 'aluminum';
    if (text.includes('steel') || text.includes('cromoly') || text.includes('hi-ten')) return 'steel';
    if (text.includes('titanium')) return 'titanium';

    return material;
  }

  /**
   * Get array of recent years
   */
  _getRecentYears(count = 5) {
    const currentYear = new Date().getFullYear();
    const years = [];
    for (let i = 0; i < count; i++) {
      years.push(currentYear - i);
    }
    return years;
  }

  /**
   * Make HTTP request to BikeBook API
   */
  async _request(path) {
    await this._rateLimit();

    return new Promise((resolve, reject) => {
      const options = {
        hostname: this.apiHost,
        path: path,
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'EbikeFacts/1.0'
        },
        rejectUnauthorized: false // BikeBook has certificate issues
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          if (res.statusCode === 404) {
            reject(new Error('404 Not Found'));
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode}`));
            return;
          }
          resolve(data);
        });
      });

      req.on('error', (error) => {
        // If HTTPS fails, try enabling GitHub fallback
        this.useGithubFallback = true;
        reject(error);
      });

      req.setTimeout(15000, () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });

      req.end();
    });
  }

  /**
   * Make HTTP request to GitHub raw content (fallback)
   */
  async _requestGithub(path) {
    await this._rateLimit();

    return new Promise((resolve, reject) => {
      const options = {
        hostname: this.githubHost,
        path: this.githubPath + path,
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
          if (res.statusCode === 404) {
            reject(new Error('404 Not Found'));
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode}`));
            return;
          }
          resolve(data);
        });
      });

      req.on('error', reject);
      req.setTimeout(15000, () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });

      req.end();
    });
  }

  /**
   * Rate limiting
   */
  async _rateLimit() {
    const now = Date.now();
    const minInterval = 1000 / this.rateLimit;
    const elapsed = now - this.lastRequest;

    if (elapsed < minInterval) {
      await this._sleep(minInterval - elapsed);
    }

    this.lastRequest = Date.now();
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

module.exports = BikeBookAdapter;
