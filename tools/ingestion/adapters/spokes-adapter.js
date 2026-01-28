/**
 * 99 Spokes API Adapter
 *
 * Fetches comprehensive e-bike data from 99spokes.com API.
 * Requires API subscription: https://99spokes.com/api
 */

const https = require('https');

class NinetyNineSpokesAdapter {
  constructor(config) {
    this.apiKey = config.apiKey || process.env.SPOKES_API_KEY;
    this.baseUrl = 'api.99spokes.com';
    this.rateLimit = config.rateLimit || 1; // requests per second
    this.lastRequest = 0;
  }

  /**
   * Fetch all e-bikes from 99 Spokes API (alias for pipeline compatibility)
   */
  async fetchAllEbikes(options = {}) {
    return this.fetch(options);
  }

  /**
   * Fetch e-bikes from 99 Spokes API
   */
  async fetch(options = {}) {
    if (!this.apiKey) {
      throw new Error('99 Spokes API key not configured. Set SPOKES_API_KEY environment variable.');
    }

    const products = [];
    let page = 1;
    const perPage = options.perPage || 100;
    const maxPages = options.maxPages || 50;

    console.log('  Fetching from 99 Spokes API...');

    while (page <= maxPages) {
      try {
        const params = new URLSearchParams({
          page: page.toString(),
          per_page: perPage.toString(),
          type: 'ebike',
          year: options.year || new Date().getFullYear().toString(),
          ...options.filters
        });

        const data = await this._apiRequest(`/v1/bikes?${params}`);

        if (!data.bikes || data.bikes.length === 0) {
          break;
        }

        for (const bike of data.bikes) {
          products.push(this._transformBike(bike));
        }

        console.log(`    Page ${page}: ${data.bikes.length} bikes`);

        if (data.bikes.length < perPage) {
          break;
        }

        page++;
      } catch (error) {
        console.error(`  Error fetching page ${page}: ${error.message}`);
        break;
      }
    }

    return products;
  }

  /**
   * Fetch a single bike by ID
   */
  async fetchById(bikeId) {
    if (!this.apiKey) {
      throw new Error('99 Spokes API key not configured.');
    }

    const data = await this._apiRequest(`/v1/bikes/${bikeId}`);
    return this._transformBike(data.bike);
  }

  /**
   * Search bikes by query
   */
  async search(query, options = {}) {
    if (!this.apiKey) {
      throw new Error('99 Spokes API key not configured.');
    }

    const params = new URLSearchParams({
      q: query,
      type: 'ebike',
      per_page: (options.limit || 50).toString()
    });

    const data = await this._apiRequest(`/v1/bikes/search?${params}`);
    return (data.bikes || []).map(bike => this._transformBike(bike));
  }

  /**
   * Transform 99 Spokes bike data to our schema
   */
  _transformBike(bike) {
    const year = bike.year || new Date().getFullYear();

    return {
      source: '99spokes',
      source_id: bike.id,
      product_id: this._generateProductId(bike),

      // Brand info
      brand: bike.brand?.name,
      brand_slug: this._slugify(bike.brand?.name || 'unknown'),

      // Model info
      model: bike.model,
      model_variant: bike.variant,
      year: year,

      // Category
      category: this._mapCategory(bike.category, bike.subcategory),

      // Pricing
      price: bike.msrp,
      price_currency: bike.msrp_currency || 'USD',

      // Classification
      us_class: bike.class,

      // Motor specs
      motor_type: this._mapMotorType(bike.motor?.position),
      motor_brand: bike.motor?.brand,
      motor_model: bike.motor?.model,
      motor_watts: bike.motor?.power_w,
      motor_peak_watts: bike.motor?.peak_power_w,
      motor_torque_nm: bike.motor?.torque_nm,

      // Battery specs
      battery_wh: bike.battery?.capacity_wh,
      battery_voltage: bike.battery?.voltage,
      battery_ah: bike.battery?.capacity_ah,
      battery_brand: bike.battery?.brand,
      battery_removable: bike.battery?.removable,
      battery_integrated: bike.battery?.integrated,

      // Range and speed
      range_min_miles: bike.range?.min_km ? Math.round(bike.range.min_km * 0.621371) : null,
      range_max_miles: bike.range?.max_km ? Math.round(bike.range.max_km * 0.621371) : null,
      top_speed_mph: bike.top_speed_kmh ? Math.round(bike.top_speed_kmh * 0.621371) : null,

      // Throttle
      has_throttle: bike.throttle,
      throttle_type: bike.throttle_type,

      // Frame specs
      frame_material: this._mapFrameMaterial(bike.frame?.material),
      frame_style: this._mapFrameStyle(bike.frame?.style),
      max_rider_weight_lbs: bike.max_rider_weight_kg
        ? Math.round(bike.max_rider_weight_kg * 2.20462)
        : null,

      // Weight
      weight_lbs: bike.weight_kg ? Math.round(bike.weight_kg * 2.20462 * 10) / 10 : null,

      // Wheels
      wheel_size: bike.wheels?.size,
      tire_width: bike.wheels?.tire_width,

      // Brakes
      brake_type: this._mapBrakeType(bike.brakes?.type),
      brake_brand: bike.brakes?.brand,

      // Drivetrain
      gears: bike.drivetrain?.speeds,
      drivetrain_type: bike.drivetrain?.type,
      derailleur_brand: bike.drivetrain?.brand,

      // Suspension
      front_suspension: bike.suspension?.front,
      rear_suspension: bike.suspension?.rear,
      suspension_travel_mm: bike.suspension?.travel_mm,

      // Display
      has_display: bike.display !== false,
      display_type: bike.display?.type,

      // Lights
      has_front_light: bike.lights?.front,
      has_rear_light: bike.lights?.rear,

      // Cargo
      has_rear_rack: bike.accessories?.rear_rack,
      has_fenders: bike.accessories?.fenders,

      // Media
      images: bike.images || [],
      image_url: bike.images?.[0]?.url,

      // URLs
      url: bike.url,
      manufacturer_url: bike.manufacturer_url,

      // Metadata
      _raw: bike
    };
  }

  /**
   * Generate product ID
   */
  _generateProductId(bike) {
    const brand = this._slugify(bike.brand?.name || 'unknown');
    const model = this._slugify(bike.model || 'unknown');
    const variant = bike.variant ? `-${this._slugify(bike.variant)}` : '';
    const year = bike.year || new Date().getFullYear();
    return `${brand}-${model}${variant}-${year}`;
  }

  /**
   * Map 99 Spokes category to our categories
   */
  _mapCategory(category, subcategory) {
    const cat = (category || '').toLowerCase();
    const subcat = (subcategory || '').toLowerCase();

    if (cat.includes('cargo') || subcat.includes('cargo')) return 'cargo';
    if (cat.includes('mountain') || subcat.includes('mtb')) return 'mountain';
    if (cat.includes('fold')) return 'folding';
    if (cat.includes('fat') || subcat.includes('fat')) return 'fat_tire';
    if (cat.includes('road') || subcat.includes('road')) return 'road';
    if (cat.includes('cruiser')) return 'cruiser';
    if (cat.includes('city') || cat.includes('urban')) return 'city';
    if (cat.includes('moped') || subcat.includes('moped')) return 'moped_style';
    if (cat.includes('commut')) return 'commuter';

    return 'commuter'; // Default
  }

  /**
   * Map motor position to motor type
   */
  _mapMotorType(position) {
    if (!position) return null;
    const pos = position.toLowerCase();
    if (pos.includes('mid') || pos.includes('center')) return 'mid_drive';
    if (pos.includes('rear') || pos.includes('hub')) return 'rear_hub';
    if (pos.includes('front')) return 'front_hub';
    return null;
  }

  /**
   * Map frame material
   */
  _mapFrameMaterial(material) {
    if (!material) return null;
    const mat = material.toLowerCase();
    if (mat.includes('aluminum') || mat.includes('alloy')) return 'aluminum';
    if (mat.includes('carbon')) return 'carbon';
    if (mat.includes('steel')) return 'steel';
    if (mat.includes('titanium')) return 'titanium';
    return material;
  }

  /**
   * Map frame style
   */
  _mapFrameStyle(style) {
    if (!style) return null;
    const s = style.toLowerCase();
    if (s.includes('step') && s.includes('through')) return 'step_through';
    if (s.includes('step') && s.includes('over')) return 'step_over';
    if (s.includes('diamond')) return 'diamond';
    if (s.includes('fold')) return 'folding';
    return style;
  }

  /**
   * Map brake type
   */
  _mapBrakeType(type) {
    if (!type) return null;
    const t = type.toLowerCase();
    if (t.includes('hydraulic') && t.includes('disc')) return 'hydraulic_disc';
    if (t.includes('mechanical') && t.includes('disc')) return 'mechanical_disc';
    if (t.includes('disc')) return 'disc';
    if (t.includes('rim') || t.includes('v-brake')) return 'rim';
    return type;
  }

  /**
   * Make API request with rate limiting
   */
  async _apiRequest(endpoint) {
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
        path: endpoint,
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Accept': 'application/json',
          'User-Agent': 'EbikeFacts/1.0'
        }
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          if (res.statusCode === 401) {
            reject(new Error('Invalid API key'));
            return;
          }
          if (res.statusCode === 429) {
            reject(new Error('Rate limited - try again later'));
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`API error: HTTP ${res.statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error('Invalid JSON response'));
          }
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

module.exports = NinetyNineSpokesAdapter;
