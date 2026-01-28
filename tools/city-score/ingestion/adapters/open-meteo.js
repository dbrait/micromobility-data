/**
 * Open-Meteo Adapter
 *
 * Fetches historical weather and climate data from Open-Meteo API.
 * Free, no API key required: https://open-meteo.com/
 *
 * Uses the Climate API for historical averages and Archive API for specific data.
 */

const OPEN_METEO_CLIMATE_URL = 'https://climate-api.open-meteo.com/v1/climate';
const OPEN_METEO_ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';

/**
 * Fetch climate data for a location
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @param {object} [options] - Additional options
 * @returns {Promise<object>} - Weather/climate factors for scoring
 */
export async function fetchClimateData(lat, lng, options = {}) {
  const startYear = options.startYear || 2020;
  const endYear = options.endYear || 2024;

  // Fetch historical daily data for the past few years
  const params = new URLSearchParams({
    latitude: lat.toString(),
    longitude: lng.toString(),
    start_date: `${startYear}-01-01`,
    end_date: `${endYear}-12-31`,
    daily: [
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
      'rain_sum',
      'snowfall_sum',
      'wind_speed_10m_max'
    ].join(','),
    timezone: 'auto'
  });

  const url = `${OPEN_METEO_ARCHIVE_URL}?${params}`;

  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Open-Meteo API error: ${response.status}`);
    }

    const data = await response.json();

    if (data.error) {
      throw new Error(`Open-Meteo API error: ${data.reason}`);
    }

    return transformWeatherData(data, { lat, lng });
  } catch (error) {
    console.error(`Open-Meteo fetch failed for (${lat}, ${lng}):`, error.message);

    // Return partial data with what we can estimate
    return {
      factors: {},
      completeness: 0,
      source: {
        name: 'Open-Meteo',
        url: 'https://open-meteo.com/',
        accessed_at: new Date().toISOString(),
        error: error.message
      }
    };
  }
}

/**
 * Transform Open-Meteo response to our weather factors
 */
function transformWeatherData(data, { lat, lng }) {
  const daily = data.daily;

  if (!daily || !daily.time || daily.time.length === 0) {
    return {
      factors: {},
      completeness: 0,
      source: {
        name: 'Open-Meteo',
        url: 'https://open-meteo.com/',
        accessed_at: new Date().toISOString()
      }
    };
  }

  const numDays = daily.time.length;
  const yearsOfData = numDays / 365;

  // Calculate averages and counts
  let totalPrecipitation = 0;
  let rainyDays = 0;
  let snowDays = 0;
  let extremeHeatDays = 0;
  let extremeColdDays = 0;
  let rideableDays = 0;
  let summerTemps = [];
  let winterTemps = [];
  let windSpeeds = [];

  for (let i = 0; i < numDays; i++) {
    const tempMax = daily.temperature_2m_max?.[i];
    const tempMin = daily.temperature_2m_min?.[i];
    const precip = daily.precipitation_sum?.[i] || 0;
    const rain = daily.rain_sum?.[i] || 0;
    const snow = daily.snowfall_sum?.[i] || 0;
    const wind = daily.wind_speed_10m_max?.[i];

    // Get month (1-12) from date
    const date = new Date(daily.time[i]);
    const month = date.getMonth() + 1;

    // Precipitation tracking
    totalPrecipitation += precip;
    if (rain > 1) rainyDays++;
    if (snow > 0) snowDays++;

    // Temperature extremes
    if (tempMax !== null) {
      if (tempMax > 35) extremeHeatDays++;
      if (tempMin !== null && tempMin < -10) extremeColdDays++;

      // Summer (Jun-Aug in Northern hemisphere, Dec-Feb in Southern)
      const isSummer = lat >= 0
        ? (month >= 6 && month <= 8)
        : (month === 12 || month <= 2);

      // Winter (Dec-Feb in Northern hemisphere, Jun-Aug in Southern)
      const isWinter = lat >= 0
        ? (month === 12 || month <= 2)
        : (month >= 6 && month <= 8);

      if (isSummer) {
        summerTemps.push((tempMax + tempMin) / 2);
      }
      if (isWinter) {
        winterTemps.push((tempMax + tempMin) / 2);
      }
    }

    if (wind !== null) {
      windSpeeds.push(wind);
    }

    // Rideable day: not too hot, not too cold, not heavy rain/snow
    if (tempMax !== null && tempMin !== null) {
      const avgTemp = (tempMax + tempMin) / 2;
      const isRideable =
        avgTemp >= 0 &&      // Above freezing
        avgTemp <= 35 &&     // Not too hot
        precip < 10 &&       // Not heavy precipitation
        snow < 5;            // Not heavy snow

      if (isRideable) rideableDays++;
    }
  }

  // Calculate annual averages
  const avgPrecipitation = Math.round(totalPrecipitation / yearsOfData);
  const avgRainyDays = Math.round(rainyDays / yearsOfData);
  const avgSnowDays = Math.round(snowDays / yearsOfData);
  const avgExtremeHeat = Math.round(extremeHeatDays / yearsOfData);
  const avgExtremeCold = Math.round(extremeColdDays / yearsOfData);
  const avgRideableDays = Math.round(rideableDays / yearsOfData);

  const avgSummerTemp = summerTemps.length > 0
    ? Math.round(summerTemps.reduce((a, b) => a + b, 0) / summerTemps.length * 10) / 10
    : null;

  const avgWinterTemp = winterTemps.length > 0
    ? Math.round(winterTemps.reduce((a, b) => a + b, 0) / winterTemps.length * 10) / 10
    : null;

  const avgWindSpeed = windSpeeds.length > 0
    ? Math.round(windSpeeds.reduce((a, b) => a + b, 0) / windSpeeds.length * 10) / 10
    : null;

  const factors = {
    rideable_days_per_year: avgRideableDays,
    avg_annual_precipitation_mm: avgPrecipitation,
    rainy_days_per_year: avgRainyDays,
    snow_days_per_year: avgSnowDays,
    extreme_heat_days: avgExtremeHeat,
    extreme_cold_days: avgExtremeCold,
    avg_wind_speed_kmh: avgWindSpeed
  };

  if (avgSummerTemp !== null) {
    factors.avg_temp_summer_c = avgSummerTemp;
  }

  if (avgWinterTemp !== null) {
    factors.avg_temp_winter_c = avgWinterTemp;
  }

  // Calculate completeness
  const expectedFactors = 9;
  const availableFactors = Object.values(factors).filter(v => v !== null).length;
  const completeness = Math.round((availableFactors / expectedFactors) * 100);

  return {
    factors,
    completeness,
    source: {
      name: 'Open-Meteo',
      url: 'https://open-meteo.com/',
      accessed_at: new Date().toISOString(),
      data_range: `${data.daily.time[0]} to ${data.daily.time[data.daily.time.length - 1]}`
    }
  };
}

/**
 * Batch fetch weather data for multiple locations
 * @param {Array<{lat: number, lng: number, name?: string}>} locations
 * @param {object} [options]
 * @returns {Promise<Map<string, object>>}
 */
export async function batchFetchClimateData(locations, options = {}) {
  const results = new Map();
  const delayMs = options.delayMs || 200; // Rate limiting

  for (const location of locations) {
    const result = await fetchClimateData(location.lat, location.lng, options);

    const key = location.name || `${location.lat},${location.lng}`;
    results.set(key, result);

    // Rate limiting delay
    if (delayMs > 0 && locations.indexOf(location) < locations.length - 1) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  return results;
}

/**
 * Get a simple climate summary for quick reference
 * @param {number} lat
 * @param {number} lng
 * @returns {Promise<object>}
 */
export async function getClimateSummary(lat, lng) {
  const data = await fetchClimateData(lat, lng);

  if (!data.factors || Object.keys(data.factors).length === 0) {
    return { climate_type: 'unknown', rideable_season: 'unknown' };
  }

  const { rideable_days_per_year, avg_temp_summer_c, avg_temp_winter_c, rainy_days_per_year } = data.factors;

  // Determine climate type
  let climateType = 'temperate';
  if (avg_temp_winter_c !== undefined) {
    if (avg_temp_winter_c < -5) climateType = 'cold';
    else if (avg_temp_winter_c > 15) climateType = 'warm';
  }
  if (avg_temp_summer_c !== undefined && avg_temp_summer_c > 30) {
    climateType = climateType === 'warm' ? 'hot' : 'warm_summer';
  }

  // Determine rideable season
  let rideableSeason = 'year_round';
  if (rideable_days_per_year !== undefined) {
    if (rideable_days_per_year < 150) rideableSeason = 'limited';
    else if (rideable_days_per_year < 220) rideableSeason = 'seasonal';
    else if (rideable_days_per_year < 300) rideableSeason = 'extended';
  }

  return {
    climate_type: climateType,
    rideable_season: rideableSeason,
    rideable_days: rideable_days_per_year,
    rainy_days: rainy_days_per_year
  };
}

// Export for testing
export const _internal = {
  transformWeatherData
};
