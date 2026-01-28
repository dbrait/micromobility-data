/**
 * Data Transformer
 *
 * Transforms raw product data from various sources into our standardized schema.
 */

class Transformer {
  constructor(config) {
    this.config = config;
    this.categoryMappings = config.categoryMappings || {};
  }

  /**
   * Transform raw product data to our schema
   */
  transform(raw, source) {
    // Select transformation method based on source
    let product;

    if (source === 'manual') {
      product = this._transformManual(raw);
    } else if (source === '99spokes') {
      product = this._transform99Spokes(raw);
    } else if (source === 'avantlink') {
      product = this._transformAvantLink(raw);
    } else if (source === 'bikebook') {
      product = this._transformBikeBook(raw);
    } else if (source.startsWith('manufacturer:')) {
      product = this._transformManufacturer(raw, source.split(':')[1]);
    } else if (source.startsWith('affiliate:')) {
      product = this._transformAffiliate(raw, source.split(':')[1]);
    } else if (source === 'amazon') {
      product = this._transformAmazon(raw);
    } else {
      product = this._transformGeneric(raw);
    }

    // Add metadata
    product.metadata = product.metadata || {};
    product.metadata.created_at = product.metadata.created_at || new Date().toISOString();
    product.metadata.updated_at = new Date().toISOString();
    product.metadata.data_sources = product.metadata.data_sources || [];

    if (!product.metadata.data_sources.find(s => s.name === source)) {
      product.metadata.data_sources.push({
        name: source,
        last_verified: new Date().toISOString().split('T')[0]
      });
    }

    return product;
  }

  /**
   * Transform manually imported data (CSV or simple JSON)
   */
  _transformManual(raw) {
    // Check if already in schema format (has nested pricing object)
    if (raw.pricing?.msrp !== undefined) {
      // Already structured, just validate and fill gaps
      const product = { ...raw };
      if (!product.product_id) {
        product.product_id = this._generateProductId(product);
      }
      if (typeof product.brand === 'string') {
        product.brand = { name: product.brand, slug: this._slugify(product.brand) };
      }
      if (product.category) {
        product.category = this._normalizeCategory(product.category);
      }
      if (product.pricing?.msrp && !product.pricing.price_tier) {
        product.pricing.price_tier = this._determinePriceTier(product.pricing.msrp);
      }
      return product;
    }

    // Flat format (CSV import) - transform to schema structure
    const msrp = this._parsePrice(raw.price || raw.msrp);

    return {
      product_id: raw.product_id || this._generateProductId({
        brand: { name: raw.brand },
        model: raw.model,
        year: raw.year || new Date().getFullYear()
      }),
      brand: {
        name: raw.brand,
        slug: this._slugify(raw.brand)
      },
      model: raw.model,
      year: parseInt(raw.year, 10) || new Date().getFullYear(),
      category: this._normalizeCategory(raw.category),

      pricing: {
        msrp: msrp,
        msrp_currency: 'USD',
        price_tier: this._determinePriceTier(msrp)
      },

      classification: {
        us_class: this._parseClass(raw.class || raw.ebike_class)
      },

      motor: {
        type: this._normalizeMotorType(raw.motor_type),
        brand: raw.motor_brand,
        model: raw.motor_model,
        nominal_watts: this._parseNumber(raw.motor_watts),
        peak_watts: this._parseNumber(raw.peak_watts),
        torque_nm: this._parseNumber(raw.torque_nm || raw.torque)
      },

      throttle: {
        equipped: raw.has_throttle === 'yes' || raw.has_throttle === true ||
                  raw.throttle === 'yes' || raw.throttle === true
      },

      battery: {
        brand: raw.battery_brand,
        capacity_wh: this._parseNumber(raw.battery_wh || raw.battery_capacity),
        voltage: this._parseNumber(raw.battery_voltage || raw.voltage),
        removable: raw.removable_battery === 'yes' || raw.removable_battery === true
      },

      range: {
        claimed_min_miles: this._parseNumber(raw.range_min),
        claimed_max_miles: this._parseNumber(raw.range_max || raw.range)
      },

      speed: {
        top_assisted_mph: this._parseNumber(raw.top_speed || raw.max_speed)
      },

      frame: {
        material: raw.frame_material?.toLowerCase(),
        style: this._normalizeFrameStyle(raw.frame_style || raw.frame_type),
        max_rider_weight_lbs: this._parseNumber(raw.max_weight)
      },

      weight: {
        bike_lbs: this._parseNumber(raw.weight || raw.bike_weight)
      },

      wheels: {
        size_inches: this._parseNumber(raw.wheel_size)
      },

      tires: raw.tire_size ? {
        size_designation: raw.tire_size
      } : undefined,

      brakes: {
        type: this._normalizeBrakeType(raw.brake_type || raw.brakes)
      },

      drivetrain: {
        speeds: this._parseNumber(raw.speeds || raw.gears)
      },

      display: {
        equipped: raw.has_display !== 'no' && raw.has_display !== false
      },

      media: {
        images: raw.image ? [{ url: raw.image, type: 'hero' }] :
                raw.images ? (Array.isArray(raw.images) ? raw.images.map((url, i) => ({
                  url, type: i === 0 ? 'hero' : 'detail'
                })) : []) : []
      },

      availability: {
        status: raw.in_stock === 'no' || raw.in_stock === false ? 'out_of_stock' : 'in_stock',
        direct_purchase_url: raw.url || raw.product_url,
        regions: ['US']
      }
    };
  }

  /**
   * Transform 99 Spokes API data
   */
  _transform99Spokes(raw) {
    return {
      product_id: this._generateProductId({
        brand: { name: raw.manufacturer },
        model: raw.model,
        year: raw.year
      }),
      brand: {
        name: raw.manufacturer,
        slug: this._slugify(raw.manufacturer),
        website: raw.manufacturer_url
      },
      model: raw.model,
      model_variant: raw.variant || null,
      year: raw.year,
      category: this._normalizeCategory(raw.category),
      subcategory: raw.subcategory || null,

      pricing: {
        msrp: raw.msrp,
        msrp_currency: raw.currency || 'USD',
        price_tier: this._determinePriceTier(raw.msrp)
      },

      classification: {
        us_class: raw.ebike_class || null
      },

      motor: raw.motor ? {
        type: this._normalizeMotorType(raw.motor.type),
        brand: raw.motor.brand,
        model: raw.motor.model,
        nominal_watts: raw.motor.power_watts,
        torque_nm: raw.motor.torque_nm,
        torque_sensor: raw.motor.torque_sensor
      } : undefined,

      battery: raw.battery ? {
        brand: raw.battery.brand,
        capacity_wh: raw.battery.capacity_wh,
        voltage: raw.battery.voltage,
        removable: raw.battery.removable,
        integrated: raw.battery.integrated
      } : undefined,

      range: {
        claimed_max_miles: raw.range_miles
      },

      speed: {
        top_assisted_mph: raw.max_speed_mph
      },

      frame: {
        material: raw.frame_material?.toLowerCase(),
        sizes_available: raw.sizes
      },

      weight: {
        bike_lbs: raw.weight_lbs,
        bike_kg: raw.weight_kg
      },

      wheels: raw.wheel_size ? {
        size_inches: raw.wheel_size
      } : undefined,

      brakes: raw.brakes ? {
        type: this._normalizeBrakeType(raw.brakes.type),
        brand: raw.brakes.brand
      } : undefined,

      drivetrain: raw.drivetrain ? {
        type: raw.drivetrain.type,
        brand: raw.drivetrain.brand,
        speeds: raw.drivetrain.speeds
      } : undefined,

      suspension: {
        front: {
          equipped: !!raw.fork_travel_mm,
          travel_mm: raw.fork_travel_mm
        },
        rear: {
          equipped: !!raw.rear_travel_mm,
          travel_mm: raw.rear_travel_mm
        }
      },

      media: {
        images: raw.images?.map((url, i) => ({
          url,
          type: i === 0 ? 'hero' : 'detail'
        })) || []
      },

      availability: {
        direct_purchase_url: raw.url
      }
    };
  }

  /**
   * Transform BikeBook data
   */
  _transformBikeBook(raw) {
    const msrp = raw.price || 0;

    return {
      product_id: raw.product_id || this._generateProductId({
        brand: { name: raw.brand },
        model: raw.model,
        year: raw.year || new Date().getFullYear()
      }),
      brand: {
        name: raw.brand,
        slug: raw.brand_slug || this._slugify(raw.brand)
      },
      model: raw.model,
      model_variant: null,
      year: raw.year || new Date().getFullYear(),
      category: this._normalizeCategory(raw.category),

      pricing: {
        msrp: msrp,
        msrp_currency: raw.price_currency || 'USD',
        price_tier: this._determinePriceTier(msrp)
      },

      motor: {
        brand: raw.motor_brand || null,
        model: raw.motor_model || null
      },

      battery: {
        capacity_wh: null // BikeBook typically doesn't have this
      },

      range: {
        claimed_max_miles: raw.range_miles || null
      },

      frame: {
        material: raw.frame_material || null,
        sizes_available: raw.sizes_available || null
      },

      weight: {
        bike_lbs: raw.weight_lbs || null
      },

      wheels: {
        size_inches: raw.wheel_size || null
      },

      brakes: {
        type: this._normalizeBrakeType(raw.brakes)
      },

      drivetrain: {
        crankset: raw.crankset,
        cassette: raw.cassette,
        derailleur_front: raw.derailleur_front,
        derailleur_rear: raw.derailleur_rear,
        shifters: raw.shifters
      },

      components: {
        fork: raw.fork,
        headset: raw.headset,
        stem: raw.stem,
        handlebars: raw.handlebars,
        grips: raw.grips,
        saddle: raw.saddle,
        seatpost: raw.seatpost,
        pedals: raw.pedals,
        hubs: raw.hubs,
        rims: raw.rims,
        spokes: raw.spokes,
        tires: raw.tires
      },

      display: {
        equipped: !!raw.display,
        type: raw.display || null
      },

      media: {
        images: raw.image_url ? [{ url: raw.image_url, type: 'hero' }] : []
      },

      availability: {
        direct_purchase_url: raw.url,
        colors_available: raw.colors_available
      }
    };
  }

  /**
   * Transform AvantLink API data
   */
  _transformAvantLink(raw) {
    const msrp = raw.price || 0;

    return {
      product_id: raw.product_id || this._generateProductId({
        brand: { name: raw.brand },
        model: raw.model,
        year: raw.year || new Date().getFullYear()
      }),
      brand: {
        name: raw.brand,
        slug: raw.brand_slug || this._slugify(raw.brand)
      },
      model: raw.model,
      model_variant: null,
      year: raw.year || new Date().getFullYear(),
      category: this._normalizeCategory(raw.category),

      pricing: {
        msrp: msrp,
        sale_price: raw.sale_price,
        msrp_currency: raw.price_currency || 'USD',
        price_tier: this._determinePriceTier(msrp)
      },

      classification: {
        us_class: raw.us_class || null
      },

      motor: {
        type: raw.motor_type || null,
        nominal_watts: raw.motor_watts || null,
        peak_watts: raw.motor_peak_watts || null
      },

      throttle: {
        equipped: raw.has_throttle || false
      },

      battery: {
        capacity_wh: raw.battery_wh || null,
        voltage: raw.battery_voltage || null
      },

      range: {
        claimed_max_miles: raw.range_max_miles || null
      },

      speed: {
        top_assisted_mph: raw.top_speed_mph || null
      },

      frame: {
        material: raw.frame_material || null
      },

      weight: {
        bike_lbs: raw.weight_lbs || null
      },

      wheels: {
        size_inches: raw.wheel_size || null
      },

      brakes: {
        type: raw.brake_type || null
      },

      drivetrain: {
        speeds: raw.gears || null
      },

      display: {
        equipped: true
      },

      media: {
        images: raw.images || (raw.image_url ? [{ url: raw.image_url, type: 'hero' }] : [])
      },

      availability: {
        status: 'in_stock',
        direct_purchase_url: raw.url,
        regions: ['US']
      },

      // Store affiliate info for tracking
      _affiliate: {
        source: 'avantlink',
        merchant_id: raw.merchant_id,
        merchant_name: raw.merchant_name,
        source_id: raw.source_id,
        source_sku: raw.source_sku,
        commission: raw.commission
      }
    };
  }

  /**
   * Transform manufacturer-scraped data
   */
  _transformManufacturer(raw, brandSlug) {
    const brandNames = {
      'rad-power-bikes': 'Rad Power Bikes',
      'lectric': 'Lectric eBikes',
      'aventon': 'Aventon',
      'trek': 'Trek',
      'specialized': 'Specialized'
    };

    return {
      product_id: raw.product_id || this._generateProductId({
        brand: { name: brandNames[brandSlug] },
        model: raw.name || raw.model,
        year: raw.year || new Date().getFullYear()
      }),
      brand: {
        name: brandNames[brandSlug] || raw.brand,
        slug: brandSlug,
        website: raw.brand_url
      },
      model: raw.name || raw.model,
      model_variant: raw.variant || null,
      year: raw.year || new Date().getFullYear(),
      category: this._normalizeCategory(raw.category),

      pricing: {
        msrp: this._parsePrice(raw.price),
        msrp_currency: 'USD',
        sale_price: this._parsePrice(raw.sale_price),
        price_tier: this._determinePriceTier(this._parsePrice(raw.price))
      },

      classification: {
        us_class: this._parseClass(raw.class || raw.ebike_class)
      },

      motor: {
        type: this._normalizeMotorType(raw.motor_type),
        brand: raw.motor_brand,
        model: raw.motor_model,
        nominal_watts: this._parseNumber(raw.motor_watts || raw.motor_power),
        peak_watts: this._parseNumber(raw.peak_watts),
        torque_nm: this._parseNumber(raw.torque)
      },

      throttle: {
        equipped: raw.has_throttle === true || raw.throttle === 'yes' ||
                  (raw.class && raw.class.toString() === '2')
      },

      battery: {
        capacity_wh: this._parseNumber(raw.battery_wh || raw.battery_capacity),
        voltage: this._parseNumber(raw.voltage),
        removable: raw.removable_battery
      },

      range: {
        claimed_min_miles: this._parseNumber(raw.range_min),
        claimed_max_miles: this._parseNumber(raw.range_max || raw.range)
      },

      speed: {
        top_assisted_mph: this._parseNumber(raw.top_speed || raw.max_speed)
      },

      frame: {
        material: raw.frame_material?.toLowerCase(),
        style: this._normalizeFrameStyle(raw.frame_style || raw.frame_type),
        max_rider_weight_lbs: this._parseNumber(raw.max_weight || raw.weight_capacity)
      },

      weight: {
        bike_lbs: this._parseNumber(raw.weight)
      },

      wheels: {
        size_inches: this._parseNumber(raw.wheel_size)
      },

      tires: raw.tire_size ? {
        size_designation: raw.tire_size
      } : undefined,

      brakes: {
        type: this._normalizeBrakeType(raw.brake_type || raw.brakes)
      },

      drivetrain: {
        speeds: this._parseNumber(raw.gears || raw.speeds)
      },

      display: {
        equipped: raw.has_display !== false
      },

      lights: {
        front: { included: raw.has_lights === true || raw.front_light === true },
        rear: { included: raw.has_lights === true || raw.rear_light === true }
      },

      cargo: {
        rear_rack_included: raw.has_rack === true
      },

      media: {
        images: raw.images?.map((url, i) => ({
          url,
          type: i === 0 ? 'hero' : 'detail'
        })) || (raw.image ? [{ url: raw.image, type: 'hero' }] : [])
      },

      availability: {
        status: raw.in_stock === false ? 'out_of_stock' : 'in_stock',
        direct_purchase_url: raw.url || raw.product_url,
        regions: ['US']
      }
    };
  }

  /**
   * Transform affiliate feed data
   */
  _transformAffiliate(raw, feedName) {
    const mappings = this.config.fieldMappings?.affiliateFeed || {};

    // Apply field mappings
    const mapped = {};
    for (const [sourceField, targetPath] of Object.entries(mappings)) {
      if (raw[sourceField] !== undefined) {
        this._setNestedValue(mapped, targetPath, raw[sourceField]);
      }
    }

    // Extract brand from name if not separate
    let brandName = mapped.brand?.name || raw.brand;
    let modelName = mapped.model || raw.name || raw.title;

    if (!brandName && modelName) {
      // Try to extract brand from start of model name
      const knownBrands = ['Rad Power', 'Trek', 'Specialized', 'Aventon', 'Lectric',
                          'Giant', 'Cannondale', 'Gazelle', 'Bulls', 'Riese & Muller'];
      for (const brand of knownBrands) {
        if (modelName.toLowerCase().startsWith(brand.toLowerCase())) {
          brandName = brand;
          modelName = modelName.substring(brand.length).trim();
          break;
        }
      }
    }

    return {
      product_id: this._generateProductId({
        brand: { name: brandName },
        model: modelName,
        year: raw.year || new Date().getFullYear()
      }),
      brand: {
        name: brandName,
        slug: this._slugify(brandName)
      },
      model: modelName,
      year: raw.year || new Date().getFullYear(),
      category: this._normalizeCategory(raw.category || raw._raw_category),

      pricing: {
        msrp: this._parsePrice(raw.price || mapped.pricing?.msrp),
        sale_price: this._parsePrice(raw.sale_price || mapped.pricing?.sale_price),
        msrp_currency: 'USD',
        price_tier: this._determinePriceTier(this._parsePrice(raw.price))
      },

      media: {
        images: raw.image_url ? [{ url: raw.image_url, type: 'hero' }] : []
      },

      availability: {
        status: raw.in_stock === 'yes' || raw.in_stock === true ? 'in_stock' : 'out_of_stock',
        direct_purchase_url: raw.product_url || raw.link
      },

      metadata: {
        data_sources: [{
          name: `affiliate:${feedName}`,
          url: raw.product_url,
          last_verified: new Date().toISOString().split('T')[0]
        }]
      }
    };
  }

  /**
   * Transform Amazon API data
   */
  _transformAmazon(raw) {
    return {
      product_id: `amazon-${raw.ASIN}`,
      brand: {
        name: raw.ItemInfo?.ByLineInfo?.Brand?.DisplayValue,
        slug: this._slugify(raw.ItemInfo?.ByLineInfo?.Brand?.DisplayValue)
      },
      model: raw.ItemInfo?.Title?.DisplayValue,
      year: new Date().getFullYear(),
      category: this._normalizeCategory(raw.ItemInfo?.Classifications?.ProductGroup?.DisplayValue),

      pricing: {
        msrp: raw.Offers?.Listings?.[0]?.Price?.Amount,
        msrp_currency: raw.Offers?.Listings?.[0]?.Price?.Currency || 'USD',
        price_tier: this._determinePriceTier(raw.Offers?.Listings?.[0]?.Price?.Amount)
      },

      ratings: raw.CustomerReviews ? {
        overall_score: raw.CustomerReviews.StarRating?.Value,
        total_reviews: raw.CustomerReviews.Count,
        review_sources: [{
          source: 'Amazon',
          score: raw.CustomerReviews.StarRating?.Value,
          count: raw.CustomerReviews.Count,
          url: raw.DetailPageURL
        }]
      } : undefined,

      media: {
        images: raw.Images?.Primary ? [{
          url: raw.Images.Primary.Large?.URL,
          type: 'hero'
        }] : []
      },

      availability: {
        status: raw.Offers?.Listings?.[0]?.Availability?.Type === 'Now' ? 'in_stock' : 'out_of_stock',
        direct_purchase_url: raw.DetailPageURL,
        retailers: [{
          name: 'Amazon',
          url: raw.DetailPageURL,
          price: raw.Offers?.Listings?.[0]?.Price?.Amount,
          in_stock: raw.Offers?.Listings?.[0]?.Availability?.Type === 'Now'
        }]
      }
    };
  }

  /**
   * Transform generic/unknown format
   */
  _transformGeneric(raw) {
    return {
      product_id: raw.product_id || raw.id || raw.sku || this._generateProductId(raw),
      brand: typeof raw.brand === 'object' ? raw.brand : {
        name: raw.brand,
        slug: this._slugify(raw.brand)
      },
      model: raw.model || raw.name || raw.title,
      year: raw.year || new Date().getFullYear(),
      category: this._normalizeCategory(raw.category),
      pricing: {
        msrp: this._parsePrice(raw.price || raw.msrp),
        price_tier: this._determinePriceTier(this._parsePrice(raw.price || raw.msrp))
      }
    };
  }

  // ==================== Helper Methods ====================

  _generateProductId(product) {
    const brand = product.brand?.name || product.brand || 'unknown';
    const model = product.model || product.name || 'unknown';
    const year = product.year || new Date().getFullYear();

    return `${this._slugify(brand)}-${this._slugify(model)}-${year}`;
  }

  _slugify(text) {
    if (!text) return 'unknown';
    return text
      .toString()
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }

  _normalizeCategory(category) {
    if (!category) return 'other';

    const normalized = category.toLowerCase().trim();

    // Check mappings
    if (this.categoryMappings[normalized]) {
      return this.categoryMappings[normalized];
    }

    // Check if it's already a valid category
    const validCategories = [
      'commuter', 'city', 'cruiser', 'cargo', 'mountain', 'road', 'gravel',
      'folding', 'fat_tire', 'hunting', 'trike', 'tandem', 'kids',
      'speed_pedelec', 'moped_style', 'other'
    ];

    if (validCategories.includes(normalized)) {
      return normalized;
    }

    // Fuzzy matching
    for (const [key, value] of Object.entries(this.categoryMappings)) {
      if (normalized.includes(key) || key.includes(normalized)) {
        return value;
      }
    }

    return 'other';
  }

  _normalizeMotorType(type) {
    if (!type) return null;
    const normalized = type.toLowerCase().trim();

    if (normalized.includes('mid') || normalized.includes('crank') || normalized.includes('central')) {
      return 'mid_drive';
    }
    if (normalized.includes('rear') || normalized.includes('back')) {
      return 'rear_hub';
    }
    if (normalized.includes('front')) {
      return 'front_hub';
    }
    if (normalized.includes('hub')) {
      return 'rear_hub'; // Default hub to rear
    }

    return null;
  }

  _normalizeBrakeType(type) {
    if (!type) return null;
    const normalized = type.toLowerCase().trim();

    if (normalized.includes('hydraulic') && normalized.includes('disc')) {
      return 'hydraulic_disc';
    }
    if (normalized.includes('mechanical') && normalized.includes('disc')) {
      return 'mechanical_disc';
    }
    if (normalized.includes('disc')) {
      return 'hydraulic_disc'; // Default disc to hydraulic
    }
    if (normalized.includes('rim') || normalized.includes('v-brake')) {
      return 'rim';
    }

    return null;
  }

  _normalizeFrameStyle(style) {
    if (!style) return null;
    const normalized = style.toLowerCase().trim();

    if (normalized.includes('step-thru') || normalized.includes('step through') || normalized.includes('low step')) {
      return 'step_through';
    }
    if (normalized.includes('step-over') || normalized.includes('high step') || normalized.includes('diamond')) {
      return 'diamond';
    }
    if (normalized.includes('fold')) {
      return 'folding';
    }

    return null;
  }

  _determinePriceTier(price) {
    if (!price) return null;
    if (price < 1500) return 'budget';
    if (price < 3000) return 'mid_range';
    if (price < 7000) return 'premium';
    return 'luxury';
  }

  _parsePrice(value) {
    if (!value) return null;
    if (typeof value === 'number') return value;

    // Remove currency symbols and commas
    const cleaned = value.toString().replace(/[$,€£]/g, '').trim();
    const parsed = parseFloat(cleaned);
    return isNaN(parsed) ? null : parsed;
  }

  _parseNumber(value) {
    if (!value) return null;
    if (typeof value === 'number') return value;

    // Extract first number from string
    const match = value.toString().match(/[\d.]+/);
    if (match) {
      const parsed = parseFloat(match[0]);
      return isNaN(parsed) ? null : parsed;
    }
    return null;
  }

  _parseClass(value) {
    if (!value) return null;
    const str = value.toString().toLowerCase();

    if (str.includes('1') || str.includes('one')) return 1;
    if (str.includes('2') || str.includes('two')) return 2;
    if (str.includes('3') || str.includes('three')) return 3;

    return null;
  }

  _setNestedValue(obj, path, value) {
    if (path.startsWith('_')) return; // Skip internal fields

    const parts = path.split('.');
    let current = obj;

    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      // Handle array notation like images[0]
      const arrayMatch = part.match(/(\w+)\[(\d+)\]/);
      if (arrayMatch) {
        const [, arrName, index] = arrayMatch;
        current[arrName] = current[arrName] || [];
        current[arrName][index] = current[arrName][index] || {};
        current = current[arrName][index];
      } else {
        current[part] = current[part] || {};
        current = current[part];
      }
    }

    const lastPart = parts[parts.length - 1];
    const arrayMatch = lastPart.match(/(\w+)\[(\d+)\]/);
    if (arrayMatch) {
      const [, arrName, index] = arrayMatch;
      current[arrName] = current[arrName] || [];
      current[arrName][index] = value;
    } else {
      current[lastPart] = value;
    }
  }
}

module.exports = Transformer;
