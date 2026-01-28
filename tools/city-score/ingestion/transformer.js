/**
 * Data Transformer
 *
 * Normalizes and combines data from various adapters into the city score schema format.
 * Handles data validation, merging, and completeness calculations.
 */

import { calculateCityScore } from '../calculator.js';

/**
 * Transform raw adapter data into a complete city score record
 * @param {object} geonamesData - City metadata from GeoNames
 * @param {object} weatherData - Weather/climate data from Open-Meteo
 * @param {object} infrastructureData - Infrastructure data from OSM
 * @param {object} regulationData - Regulation data from internal database
 * @param {object} [additionalData] - Any additional manually provided data
 * @returns {Promise<object>} - Complete city score record
 */
export async function transformCityData(
  geonamesData,
  weatherData,
  infrastructureData,
  regulationData,
  additionalData = {}
) {
  // Generate city ID
  const cityId = generateCityId(geonamesData);

  // Build base city record
  const cityData = {
    city_id: cityId,
    name: geonamesData.name,
    country_code: geonamesData.country_code,
    country: geonamesData.country,
    state_province: geonamesData.state_province,
    population: geonamesData.population,
    coordinates: geonamesData.coordinates,
    category_scores: {
      infrastructure: {
        factors: infrastructureData?.factors || {}
      },
      safety: {
        factors: additionalData?.safety?.factors || {}
      },
      regulatory: {
        jurisdiction_id: regulationData?.jurisdiction_id || null,
        factors: regulationData?.factors || {}
      },
      geography: {
        factors: buildGeographyFactors(geonamesData, infrastructureData, additionalData)
      },
      weather: {
        factors: weatherData?.factors || {}
      },
      culture: {
        factors: additionalData?.culture?.factors || {}
      },
      cost_practicality: {
        factors: additionalData?.cost_practicality?.factors || {}
      }
    },
    metadata: {
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      sources: collectSources(geonamesData, weatherData, infrastructureData, regulationData)
    }
  };

  // Calculate per-capita metrics if we have population
  if (cityData.population && cityData.population > 0) {
    addPerCapitaMetrics(cityData);
  }

  // Calculate scores using the calculator
  const scoredCity = await calculateCityScore(cityData);

  return scoredCity;
}

/**
 * Generate city ID from GeoNames data
 */
function generateCityId(geonamesData) {
  const country = geonamesData.country_code.toLowerCase();
  const state = geonamesData.admin_code
    ? geonamesData.admin_code.toLowerCase().replace(/[^a-z0-9]/g, '')
    : '';
  const city = (geonamesData.ascii_name || geonamesData.name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (state) {
    return `${country}-${state}-${city}`;
  }
  return `${country}-${city}`;
}

/**
 * Build geography factors from available data
 */
function buildGeographyFactors(geonamesData, infrastructureData, additionalData) {
  const factors = {};

  // From GeoNames
  if (geonamesData.elevation_m !== null && geonamesData.elevation_m !== undefined) {
    factors.min_elevation_m = geonamesData.elevation_m;
    factors.max_elevation_m = geonamesData.elevation_m;
  }

  // Calculate density if we have population and can estimate area
  if (geonamesData.population) {
    // Estimate city area based on population (rough heuristic)
    // Average density assumption: 3000 people/km2 for cities
    const estimatedArea = geonamesData.population / 3000;
    factors.city_area_km2 = Math.round(estimatedArea * 10) / 10;
    factors.density_per_km2 = 3000; // Our assumed average
  }

  // Merge any additional geography data
  if (additionalData?.geography?.factors) {
    Object.assign(factors, additionalData.geography.factors);
  }

  return factors;
}

/**
 * Add per-capita metrics to infrastructure data
 */
function addPerCapitaMetrics(cityData) {
  const pop = cityData.population;
  const infraFactors = cityData.category_scores.infrastructure.factors;

  // Bike lanes per 10,000 residents
  if (infraFactors.bike_lane_km !== undefined) {
    infraFactors.bike_lane_km_per_capita = Math.round(
      (infraFactors.bike_lane_km / pop) * 10000 * 100
    ) / 100;
  }

  // Bike parking per 10,000 residents
  if (infraFactors.bike_parking_spots !== undefined) {
    infraFactors.bike_parking_per_capita = Math.round(
      (infraFactors.bike_parking_spots / pop) * 10000 * 100
    ) / 100;
  }
}

/**
 * Collect all data sources from adapters
 */
function collectSources(geonamesData, weatherData, infrastructureData, regulationData) {
  const sources = [];

  if (geonamesData?.source) {
    sources.push(geonamesData.source);
  }

  if (weatherData?.source) {
    sources.push(weatherData.source);
  }

  if (infrastructureData?.source) {
    sources.push(infrastructureData.source);
  }

  if (regulationData?.source) {
    sources.push(regulationData.source);
  }

  return sources;
}

/**
 * Merge two city records, preferring newer/more complete data
 * @param {object} existing - Existing city record
 * @param {object} update - New data to merge
 * @returns {object} - Merged record
 */
export function mergeCityRecords(existing, update) {
  const merged = { ...existing };

  // Update basic fields if provided
  const basicFields = ['name', 'country_code', 'country', 'state_province', 'population', 'coordinates'];
  for (const field of basicFields) {
    if (update[field] !== undefined && update[field] !== null) {
      merged[field] = update[field];
    }
  }

  // Merge category scores
  if (update.category_scores) {
    merged.category_scores = merged.category_scores || {};

    for (const [category, data] of Object.entries(update.category_scores)) {
      merged.category_scores[category] = merged.category_scores[category] || { factors: {} };

      // Merge factors
      if (data.factors) {
        merged.category_scores[category].factors = {
          ...merged.category_scores[category].factors,
          ...data.factors
        };
      }

      // Update jurisdiction_id for regulatory
      if (category === 'regulatory' && data.jurisdiction_id) {
        merged.category_scores[category].jurisdiction_id = data.jurisdiction_id;
      }
    }
  }

  // Update metadata
  merged.metadata = merged.metadata || {};
  merged.metadata.updated_at = new Date().toISOString();

  // Merge sources (deduplicate by name)
  if (update.metadata?.sources) {
    const existingSources = merged.metadata.sources || [];
    const sourceNames = new Set(existingSources.map(s => s.name));

    for (const source of update.metadata.sources) {
      if (!sourceNames.has(source.name)) {
        existingSources.push(source);
        sourceNames.add(source.name);
      }
    }

    merged.metadata.sources = existingSources;
  }

  return merged;
}

/**
 * Validate city data against expected structure
 * @param {object} cityData - City data to validate
 * @returns {object} - { valid: boolean, errors: string[] }
 */
export function validateCityData(cityData) {
  const errors = [];

  // Required fields
  if (!cityData.city_id) {
    errors.push('Missing city_id');
  } else if (!/^[a-z]{2}(-[a-z0-9-]+)+$/.test(cityData.city_id)) {
    errors.push('Invalid city_id format');
  }

  if (!cityData.name) {
    errors.push('Missing name');
  }

  if (!cityData.country_code) {
    errors.push('Missing country_code');
  } else if (!/^[A-Z]{2}$/.test(cityData.country_code)) {
    errors.push('Invalid country_code format (should be 2 uppercase letters)');
  }

  if (!cityData.coordinates) {
    errors.push('Missing coordinates');
  } else {
    if (typeof cityData.coordinates.lat !== 'number' ||
        cityData.coordinates.lat < -90 || cityData.coordinates.lat > 90) {
      errors.push('Invalid latitude');
    }
    if (typeof cityData.coordinates.lng !== 'number' ||
        cityData.coordinates.lng < -180 || cityData.coordinates.lng > 180) {
      errors.push('Invalid longitude');
    }
  }

  // Score validation (if calculated)
  if (cityData.overall_score !== undefined) {
    if (typeof cityData.overall_score !== 'number' ||
        cityData.overall_score < 0 || cityData.overall_score > 100) {
      errors.push('Invalid overall_score (must be 0-100)');
    }
  }

  if (cityData.grade !== undefined) {
    const validGrades = ['A+', 'A', 'B', 'C+', 'C', 'D', 'F'];
    if (!validGrades.includes(cityData.grade)) {
      errors.push('Invalid grade');
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Estimate missing data using heuristics or regional averages
 * @param {object} cityData - City data with gaps
 * @param {object} [regionalData] - Optional regional averages
 * @returns {object} - City data with estimates added
 */
export function estimateMissingData(cityData, regionalData = {}) {
  const estimated = { ...cityData };

  // Infrastructure estimates based on population
  const infraFactors = estimated.category_scores?.infrastructure?.factors || {};
  if (!infraFactors.bike_share_stations && estimated.population) {
    // Rough estimate: 1 station per 10,000 people in cities with systems
    // Only add if it's a reasonably sized city
    if (estimated.population > 200000) {
      // Don't estimate, leave as unknown
    }
  }

  // Culture estimates based on region
  const cultureFactors = estimated.category_scores?.culture?.factors || {};
  if (!cultureFactors.bike_mode_share_pct && regionalData.avg_mode_share) {
    // Could add regional average, but prefer to leave unknown
  }

  return estimated;
}

/**
 * Create a summary object for indexing
 * @param {object} cityData - Full city record
 * @returns {object} - Summary for index
 */
export function createIndexEntry(cityData) {
  return {
    city_id: cityData.city_id,
    name: cityData.name,
    country_code: cityData.country_code,
    country: cityData.country,
    state_province: cityData.state_province,
    overall_score: cityData.overall_score,
    grade: cityData.grade,
    data_completeness: cityData.data_completeness,
    confidence: cityData.confidence,
    coordinates: cityData.coordinates,
    updated_at: cityData.metadata?.updated_at
  };
}

// Export for testing
export const _internal = {
  generateCityId,
  buildGeographyFactors,
  addPerCapitaMetrics,
  collectSources
};
