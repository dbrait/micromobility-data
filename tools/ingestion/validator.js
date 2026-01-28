/**
 * Product Data Validator
 *
 * Validates products against schema and business rules.
 * Calculates completeness scores.
 */

const fs = require('fs');
const path = require('path');

class Validator {
  constructor(config) {
    this.config = config;
    this.schema = this._loadSchema();
  }

  _loadSchema() {
    try {
      const schemaPath = path.resolve(__dirname, this.config.paths.schemaFile);
      return JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
    } catch (error) {
      console.warn('Could not load schema, using basic validation');
      return null;
    }
  }

  /**
   * Validate a product
   * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
   */
  validate(product) {
    const errors = [];
    const warnings = [];

    // Required fields check
    for (const field of this.config.validation.requiredFields) {
      const value = this._getNestedValue(product, field);
      if (value === undefined || value === null || value === '') {
        errors.push(`Missing required field: ${field}`);
      }
    }

    // Product ID format
    if (product.product_id && !/^[a-z0-9-]+$/.test(product.product_id)) {
      errors.push('product_id must be lowercase alphanumeric with hyphens');
    }

    // Year validation
    if (product.year) {
      const year = parseInt(product.year, 10);
      if (year < 2010 || year > 2030) {
        warnings.push(`Year ${year} seems unusual`);
      }
    }

    // Price validation
    if (product.pricing?.msrp) {
      if (product.pricing.msrp < 200 || product.pricing.msrp > 50000) {
        warnings.push(`MSRP ${product.pricing.msrp} seems unusual for an e-bike`);
      }
    }

    // Motor power validation
    if (product.motor?.nominal_watts) {
      if (product.motor.nominal_watts < 200 || product.motor.nominal_watts > 3000) {
        warnings.push(`Motor power ${product.motor.nominal_watts}W seems unusual`);
      }
    }

    // Battery capacity validation
    if (product.battery?.capacity_wh) {
      if (product.battery.capacity_wh < 100 || product.battery.capacity_wh > 2000) {
        warnings.push(`Battery ${product.battery.capacity_wh}Wh seems unusual`);
      }
    }

    // Category validation
    const validCategories = [
      'commuter', 'city', 'cruiser', 'cargo', 'mountain', 'road', 'gravel',
      'folding', 'fat_tire', 'hunting', 'trike', 'tandem', 'kids',
      'speed_pedelec', 'moped_style', 'other'
    ];
    if (product.category && !validCategories.includes(product.category)) {
      errors.push(`Invalid category: ${product.category}`);
    }

    // Motor type validation
    const validMotorTypes = ['mid_drive', 'rear_hub', 'front_hub', 'dual', 'friction'];
    if (product.motor?.type && !validMotorTypes.includes(product.motor.type)) {
      errors.push(`Invalid motor type: ${product.motor.type}`);
    }

    // US class validation
    if (product.classification?.us_class) {
      if (![1, 2, 3].includes(product.classification.us_class)) {
        errors.push(`Invalid US class: ${product.classification.us_class}`);
      }
    }

    // Class consistency checks
    if (product.classification?.us_class === 2 && product.throttle?.equipped === false) {
      warnings.push('Class 2 bikes should have throttle');
    }
    if (product.classification?.us_class === 1 && product.throttle?.equipped === true) {
      warnings.push('Class 1 bikes should not have throttle');
    }

    // Speed consistency
    if (product.speed?.top_assisted_mph) {
      if (product.classification?.us_class === 3 && product.speed.top_assisted_mph < 25) {
        warnings.push('Class 3 bikes typically have 28mph top speed');
      }
      if ([1, 2].includes(product.classification?.us_class) && product.speed.top_assisted_mph > 22) {
        warnings.push('Class 1/2 bikes should not exceed 20mph');
      }
    }

    // Completeness score check
    const completenessScore = this.calculateCompletenessScore(product);
    if (completenessScore < this.config.validation.minCompletenessScore) {
      errors.push(`Completeness score ${completenessScore} below minimum ${this.config.validation.minCompletenessScore}`);
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      completenessScore
    };
  }

  /**
   * Calculate completeness score (0-100)
   */
  calculateCompletenessScore(product) {
    const fieldWeights = {
      // Core identity (25 points)
      'product_id': 5,
      'brand.name': 5,
      'model': 5,
      'year': 3,
      'category': 4,
      'subcategory': 3,

      // Pricing (10 points)
      'pricing.msrp': 7,
      'pricing.price_tier': 3,

      // Classification (5 points)
      'classification.us_class': 5,

      // Motor (15 points)
      'motor.type': 5,
      'motor.brand': 3,
      'motor.nominal_watts': 4,
      'motor.torque_nm': 3,

      // Battery (12 points)
      'battery.capacity_wh': 6,
      'battery.voltage': 2,
      'battery.removable': 2,
      'battery.charge_time_hours': 2,

      // Range & Speed (8 points)
      'range.claimed_max_miles': 4,
      'speed.top_assisted_mph': 4,

      // Frame & Weight (10 points)
      'frame.material': 3,
      'frame.style': 2,
      'frame.sizes_available': 2,
      'weight.bike_lbs': 3,

      // Components (8 points)
      'wheels.size_inches': 2,
      'brakes.type': 3,
      'drivetrain.speeds': 3,

      // Media (5 points)
      'media.images': 5,

      // Availability (2 points)
      'availability.direct_purchase_url': 2
    };

    let earned = 0;
    let total = 0;

    for (const [field, weight] of Object.entries(fieldWeights)) {
      total += weight;

      const value = this._getNestedValue(product, field);

      if (field === 'media.images') {
        // Special handling for arrays
        if (Array.isArray(value) && value.length > 0) {
          earned += weight;
        }
      } else if (value !== undefined && value !== null && value !== '') {
        earned += weight;
      }
    }

    return Math.round((earned / total) * 100);
  }

  _getNestedValue(obj, path) {
    return path.split('.').reduce((o, k) => (o || {})[k], obj);
  }
}

module.exports = Validator;
