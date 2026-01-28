/**
 * GeoNames Adapter
 *
 * Fetches city metadata (population, coordinates, country info) from GeoNames API.
 * Free API with generous limits: http://www.geonames.org/export/web-services.html
 *
 * Rate limit: 2000 credits/hour for free accounts
 */

const GEONAMES_BASE_URL = 'http://api.geonames.org';
const DEFAULT_USERNAME = 'demo'; // Users should register for free account

// Country name mapping
const COUNTRY_NAMES = {
  US: 'United States',
  CA: 'Canada',
  GB: 'United Kingdom',
  NL: 'Netherlands',
  DK: 'Denmark',
  DE: 'Germany',
  FR: 'France',
  ES: 'Spain',
  AT: 'Austria',
  SE: 'Sweden',
  NO: 'Norway',
  CH: 'Switzerland',
  JP: 'Japan',
  SG: 'Singapore',
  AU: 'Australia',
  TW: 'Taiwan',
  CO: 'Colombia',
  AR: 'Argentina',
  ZA: 'South Africa',
  BE: 'Belgium',
  IT: 'Italy',
  PT: 'Portugal',
  PL: 'Poland',
  CZ: 'Czech Republic',
  IE: 'Ireland',
  FI: 'Finland',
  NZ: 'New Zealand',
  KR: 'South Korea',
  CN: 'China',
  IN: 'India',
  BR: 'Brazil',
  MX: 'Mexico'
};

/**
 * Search for a city by name and optional country
 * @param {string} cityName - City name to search
 * @param {string} [countryCode] - Optional ISO 3166-1 alpha-2 country code
 * @param {object} [options] - Additional options
 * @returns {Promise<object|null>} - City data or null if not found
 */
export async function searchCity(cityName, countryCode = null, options = {}) {
  const username = options.username || process.env.GEONAMES_USERNAME || DEFAULT_USERNAME;

  const params = new URLSearchParams({
    q: cityName,
    maxRows: 10,
    username,
    featureClass: 'P', // Populated places
    style: 'FULL'
  });

  if (countryCode) {
    params.append('country', countryCode);
  }

  const url = `${GEONAMES_BASE_URL}/searchJSON?${params}`;

  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`GeoNames API error: ${response.status}`);
    }

    const data = await response.json();

    if (data.status) {
      throw new Error(`GeoNames API error: ${data.status.message}`);
    }

    if (!data.geonames || data.geonames.length === 0) {
      return null;
    }

    // Find best match - prefer exact name match and larger population
    const matches = data.geonames
      .filter(g => g.fcl === 'P') // Populated places only
      .sort((a, b) => {
        // Prefer exact name match
        const aExact = a.name.toLowerCase() === cityName.toLowerCase() ? 1 : 0;
        const bExact = b.name.toLowerCase() === cityName.toLowerCase() ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;

        // Then by population
        return (b.population || 0) - (a.population || 0);
      });

    if (matches.length === 0) {
      return null;
    }

    return transformGeoNamesResult(matches[0]);
  } catch (error) {
    console.error(`GeoNames search failed for "${cityName}":`, error.message);
    return null;
  }
}

/**
 * Get city by GeoNames ID
 * @param {number} geonameId - GeoNames ID
 * @param {object} [options] - Additional options
 * @returns {Promise<object|null>} - City data or null if not found
 */
export async function getCityById(geonameId, options = {}) {
  const username = options.username || process.env.GEONAMES_USERNAME || DEFAULT_USERNAME;

  const params = new URLSearchParams({
    geonameId: geonameId.toString(),
    username,
    style: 'FULL'
  });

  const url = `${GEONAMES_BASE_URL}/getJSON?${params}`;

  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`GeoNames API error: ${response.status}`);
    }

    const data = await response.json();

    if (data.status) {
      throw new Error(`GeoNames API error: ${data.status.message}`);
    }

    return transformGeoNamesResult(data);
  } catch (error) {
    console.error(`GeoNames lookup failed for ID ${geonameId}:`, error.message);
    return null;
  }
}

/**
 * Get nearby cities (useful for metro area analysis)
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @param {object} [options] - Additional options
 * @returns {Promise<object[]>} - Array of nearby cities
 */
export async function getNearbyCities(lat, lng, options = {}) {
  const username = options.username || process.env.GEONAMES_USERNAME || DEFAULT_USERNAME;
  const radius = options.radius || 50; // km
  const maxRows = options.maxRows || 10;

  const params = new URLSearchParams({
    lat: lat.toString(),
    lng: lng.toString(),
    radius: radius.toString(),
    maxRows: maxRows.toString(),
    username,
    featureClass: 'P',
    style: 'FULL'
  });

  const url = `${GEONAMES_BASE_URL}/findNearbyPlaceNameJSON?${params}`;

  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`GeoNames API error: ${response.status}`);
    }

    const data = await response.json();

    if (data.status) {
      throw new Error(`GeoNames API error: ${data.status.message}`);
    }

    if (!data.geonames) {
      return [];
    }

    return data.geonames.map(transformGeoNamesResult);
  } catch (error) {
    console.error(`GeoNames nearby search failed:`, error.message);
    return [];
  }
}

/**
 * Transform GeoNames API result to our schema format
 */
function transformGeoNamesResult(geoname) {
  const countryCode = geoname.countryCode || '';

  return {
    geonames_id: geoname.geonameId,
    name: geoname.name,
    ascii_name: geoname.asciiName,
    country_code: countryCode,
    country: COUNTRY_NAMES[countryCode] || geoname.countryName || countryCode,
    state_province: geoname.adminName1 || null,
    admin_code: geoname.adminCode1 || null,
    population: geoname.population || null,
    coordinates: {
      lat: parseFloat(geoname.lat),
      lng: parseFloat(geoname.lng)
    },
    elevation_m: geoname.elevation || geoname.srtm3 || null,
    timezone: geoname.timezone?.timeZoneId || null,
    feature_class: geoname.fcl,
    feature_code: geoname.fcode,
    source: {
      name: 'GeoNames',
      url: `https://www.geonames.org/${geoname.geonameId}`,
      accessed_at: new Date().toISOString()
    }
  };
}

/**
 * Generate a city ID from GeoNames data
 * @param {object} cityData - Transformed city data
 * @returns {string} - City ID in format country-state-city
 */
export function generateCityId(cityData) {
  const country = cityData.country_code.toLowerCase();
  const state = cityData.admin_code
    ? cityData.admin_code.toLowerCase().replace(/[^a-z0-9]/g, '')
    : '';
  const city = cityData.ascii_name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (state) {
    return `${country}-${state}-${city}`;
  }
  return `${country}-${city}`;
}

/**
 * Batch search for multiple cities
 * @param {Array<{name: string, countryCode?: string}>} cities - Cities to search
 * @param {object} [options] - Additional options
 * @returns {Promise<Map<string, object>>} - Map of city name to data
 */
export async function batchSearchCities(cities, options = {}) {
  const results = new Map();
  const delayMs = options.delayMs || 100; // Rate limiting

  for (const city of cities) {
    const result = await searchCity(city.name, city.countryCode, options);

    if (result) {
      const key = city.countryCode
        ? `${city.name}-${city.countryCode}`
        : city.name;
      results.set(key, result);
    }

    // Rate limiting delay
    if (delayMs > 0) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  return results;
}

// Export helper for testing
export const _internal = {
  transformGeoNamesResult,
  COUNTRY_NAMES
};
