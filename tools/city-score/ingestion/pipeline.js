/**
 * City Score Ingestion Pipeline
 *
 * Orchestrates data collection from all adapters and produces scored city records.
 * Handles rate limiting, error recovery, and incremental updates.
 */

import { readFile, writeFile, mkdir } from 'fs/promises';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';

import { searchCity, generateCityId as geonamesGenerateCityId } from './adapters/geonames.js';
import { fetchClimateData } from './adapters/open-meteo.js';
import { fetchBikeInfrastructure, fetchElevationData } from './adapters/openstreetmap.js';
import { getRegulationFactors } from './adapters/regulations.js';
import { transformCityData, createIndexEntry, validateCityData, mergeCityRecords } from './transformer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const CITY_SCORES_DIR = join(__dirname, '../../../data/city-scores');
const CITIES_DIR = join(CITY_SCORES_DIR, 'cities');

// Rate limiting delays (ms)
const DELAYS = {
  geonames: 100,
  openMeteo: 200,
  osm: 2000, // OSM Overpass is rate-sensitive
  between_cities: 3000
};

/**
 * Process a single city
 * @param {string} cityName - City name
 * @param {string} countryCode - ISO country code
 * @param {object} [options] - Processing options
 * @returns {Promise<object>} - Processed city record
 */
export async function processCity(cityName, countryCode, options = {}) {
  const verbose = options.verbose ?? true;

  if (verbose) {
    console.log(`\nProcessing: ${cityName}, ${countryCode}`);
    console.log('─'.repeat(40));
  }

  // Step 1: Get city metadata from GeoNames
  if (verbose) console.log('  Fetching city metadata...');
  const geonamesData = await searchCity(cityName, countryCode, options);

  if (!geonamesData) {
    throw new Error(`City not found: ${cityName}, ${countryCode}`);
  }

  if (verbose) {
    console.log(`  Found: ${geonamesData.name}, ${geonamesData.state_province || ''} (pop: ${geonamesData.population?.toLocaleString() || 'unknown'})`);
  }

  await delay(DELAYS.geonames);

  // Step 2: Get weather/climate data
  if (verbose) console.log('  Fetching weather data...');
  const weatherData = await fetchClimateData(
    geonamesData.coordinates.lat,
    geonamesData.coordinates.lng,
    options
  );

  if (verbose) {
    console.log(`  Weather completeness: ${weatherData.completeness}%`);
  }

  await delay(DELAYS.openMeteo);

  // Step 3: Get bike infrastructure from OSM
  if (verbose) console.log('  Fetching infrastructure data (this may take a moment)...');
  const infrastructureData = await fetchBikeInfrastructure(
    geonamesData.coordinates.lat,
    geonamesData.coordinates.lng,
    { radius: options.radius || calculateRadius(geonamesData.population) }
  );

  if (verbose) {
    console.log(`  Infrastructure completeness: ${infrastructureData.completeness}%`);
    if (infrastructureData.raw_counts) {
      console.log(`  Found: ${infrastructureData.raw_counts.bikeways} bikeways, ${infrastructureData.raw_counts.bike_share_stations} share stations`);
    }
  }

  await delay(DELAYS.osm);

  // Step 4: Get elevation data for terrain analysis
  if (verbose) console.log('  Fetching elevation data...');
  const elevationData = await fetchElevationData(
    geonamesData.coordinates.lat,
    geonamesData.coordinates.lng,
    { radius: options.radius || calculateRadius(geonamesData.population) }
  );

  await delay(DELAYS.osm);

  // Step 5: Get regulation data
  if (verbose) console.log('  Fetching regulation data...');
  const cityId = geonamesGenerateCityId(geonamesData);
  const regulationData = await getRegulationFactors({
    city_id: cityId,
    country_code: geonamesData.country_code,
    state_province: geonamesData.state_province
  });

  if (verbose) {
    console.log(`  Regulation jurisdiction: ${regulationData.jurisdiction_id || 'none found'}`);
  }

  // Step 6: Transform and calculate scores
  if (verbose) console.log('  Calculating scores...');

  // Merge elevation data into additional data
  const additionalData = options.additionalData || {};
  if (elevationData.factors && Object.keys(elevationData.factors).length > 0) {
    additionalData.geography = additionalData.geography || {};
    additionalData.geography.factors = {
      ...(additionalData.geography.factors || {}),
      ...elevationData.factors
    };
  }

  const cityRecord = await transformCityData(
    geonamesData,
    weatherData,
    infrastructureData,
    regulationData,
    additionalData
  );

  // Validate
  const validation = validateCityData(cityRecord);
  if (!validation.valid) {
    console.warn(`  Validation warnings: ${validation.errors.join(', ')}`);
  }

  if (verbose) {
    console.log(`  Overall score: ${cityRecord.overall_score} (${cityRecord.grade})`);
    console.log(`  Data completeness: ${cityRecord.data_completeness}%`);
    console.log(`  Confidence: ${cityRecord.confidence}`);
  }

  return cityRecord;
}

/**
 * Process multiple cities in batch
 * @param {Array<{name: string, countryCode: string}>} cities - Cities to process
 * @param {object} [options] - Processing options
 * @returns {Promise<object[]>} - Processed city records
 */
export async function processCities(cities, options = {}) {
  const results = [];
  const errors = [];

  console.log(`\nProcessing ${cities.length} cities...`);
  console.log('═'.repeat(50));

  for (let i = 0; i < cities.length; i++) {
    const city = cities[i];
    console.log(`\n[${i + 1}/${cities.length}] ${city.name}, ${city.countryCode}`);

    try {
      const record = await processCity(city.name, city.countryCode, {
        ...options,
        additionalData: city.additionalData
      });
      results.push(record);

      // Save immediately if specified
      if (options.saveImmediately) {
        await saveCityRecord(record);
      }
    } catch (error) {
      console.error(`  ERROR: ${error.message}`);
      errors.push({ city, error: error.message });
    }

    // Delay between cities
    if (i < cities.length - 1) {
      await delay(DELAYS.between_cities);
    }
  }

  console.log('\n' + '═'.repeat(50));
  console.log(`Completed: ${results.length} successful, ${errors.length} failed`);

  if (errors.length > 0) {
    console.log('\nFailed cities:');
    for (const err of errors) {
      console.log(`  - ${err.city.name}: ${err.error}`);
    }
  }

  return { results, errors };
}

/**
 * Save a city record to file
 * @param {object} cityRecord - City record to save
 * @returns {Promise<string>} - Path to saved file
 */
export async function saveCityRecord(cityRecord) {
  const countryDir = join(CITIES_DIR, cityRecord.country_code.toLowerCase());

  // Ensure directory exists
  if (!existsSync(countryDir)) {
    await mkdir(countryDir, { recursive: true });
  }

  // Generate filename from city_id
  const parts = cityRecord.city_id.split('-');
  const citySlug = parts.slice(parts[1]?.length === 2 ? 2 : 1).join('-');
  const filename = `${citySlug}.json`;
  const filePath = join(countryDir, filename);

  // Check for existing record and merge if found
  let finalRecord = cityRecord;
  if (existsSync(filePath)) {
    try {
      const existingContent = await readFile(filePath, 'utf-8');
      const existing = JSON.parse(existingContent);
      finalRecord = mergeCityRecords(existing, cityRecord);
      console.log(`  Updated existing record: ${filename}`);
    } catch (error) {
      console.warn(`  Could not merge with existing record: ${error.message}`);
    }
  }

  await writeFile(filePath, JSON.stringify(finalRecord, null, 2));
  console.log(`  Saved: ${filePath}`);

  return filePath;
}

/**
 * Update the master index with all city records
 * @returns {Promise<void>}
 */
export async function updateIndex() {
  const indexPath = join(CITY_SCORES_DIR, 'index.json');

  // Scan all city files
  const cities = [];
  const { readdirSync } = await import('fs');

  if (!existsSync(CITIES_DIR)) {
    console.log('No cities directory found');
    return;
  }

  const countryDirs = readdirSync(CITIES_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name);

  for (const countryDir of countryDirs) {
    const countryPath = join(CITIES_DIR, countryDir);
    const cityFiles = readdirSync(countryPath)
      .filter(f => f.endsWith('.json'));

    for (const cityFile of cityFiles) {
      try {
        const content = await readFile(join(countryPath, cityFile), 'utf-8');
        const cityData = JSON.parse(content);
        cities.push(createIndexEntry(cityData));
      } catch (error) {
        console.warn(`Could not read ${countryDir}/${cityFile}: ${error.message}`);
      }
    }
  }

  // Sort by score descending
  cities.sort((a, b) => (b.overall_score || 0) - (a.overall_score || 0));

  // Add rankings
  cities.forEach((city, index) => {
    city.rank = index + 1;
  });

  const index = {
    metadata: {
      title: 'City E-Bike Friendliness Scores',
      version: '1.0.0',
      generated_at: new Date().toISOString(),
      total_cities: cities.length
    },
    rankings: cities,
    by_country: groupByCountry(cities),
    by_grade: groupByGrade(cities)
  };

  await writeFile(indexPath, JSON.stringify(index, null, 2));
  console.log(`\nIndex updated: ${cities.length} cities`);
}

/**
 * Group cities by country
 */
function groupByCountry(cities) {
  const byCountry = {};
  for (const city of cities) {
    if (!byCountry[city.country_code]) {
      byCountry[city.country_code] = [];
    }
    byCountry[city.country_code].push(city.city_id);
  }
  return byCountry;
}

/**
 * Group cities by grade
 */
function groupByGrade(cities) {
  const byGrade = { 'A+': [], A: [], B: [], 'C+': [], C: [], D: [], F: [] };
  for (const city of cities) {
    if (city.grade && byGrade[city.grade]) {
      byGrade[city.grade].push(city.city_id);
    }
  }
  return byGrade;
}

/**
 * Calculate search radius based on population
 */
function calculateRadius(population) {
  if (!population) return 15000; // 15km default

  if (population > 5000000) return 25000; // 25km for mega cities
  if (population > 1000000) return 20000; // 20km for large cities
  if (population > 500000) return 15000;  // 15km for medium cities
  if (population > 100000) return 10000;  // 10km for smaller cities
  return 8000; // 8km for small cities
}

/**
 * Delay helper for rate limiting
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Get predefined seed cities
 */
export function getSeedCities() {
  return [
    // US (10)
    { name: 'San Francisco', countryCode: 'US' },
    { name: 'Portland', countryCode: 'US' },
    { name: 'New York', countryCode: 'US' },
    { name: 'Austin', countryCode: 'US' },
    { name: 'Denver', countryCode: 'US' },
    { name: 'Minneapolis', countryCode: 'US' },
    { name: 'Seattle', countryCode: 'US' },
    { name: 'Chicago', countryCode: 'US' },
    { name: 'Washington', countryCode: 'US' }, // DC
    { name: 'Boston', countryCode: 'US' },

    // Europe (10)
    { name: 'Amsterdam', countryCode: 'NL' },
    { name: 'Copenhagen', countryCode: 'DK' },
    { name: 'Berlin', countryCode: 'DE' },
    { name: 'Paris', countryCode: 'FR' },
    { name: 'Barcelona', countryCode: 'ES' },
    { name: 'Vienna', countryCode: 'AT' },
    { name: 'Munich', countryCode: 'DE' },
    { name: 'Stockholm', countryCode: 'SE' },
    { name: 'Oslo', countryCode: 'NO' },
    { name: 'Zurich', countryCode: 'CH' },

    // Asia-Pacific (5)
    { name: 'Tokyo', countryCode: 'JP' },
    { name: 'Singapore', countryCode: 'SG' },
    { name: 'Melbourne', countryCode: 'AU' },
    { name: 'Sydney', countryCode: 'AU' },
    { name: 'Taipei', countryCode: 'TW' },

    // Other (5)
    { name: 'Montreal', countryCode: 'CA' },
    { name: 'Vancouver', countryCode: 'CA' },
    { name: 'Bogota', countryCode: 'CO' },
    { name: 'Buenos Aires', countryCode: 'AR' },
    { name: 'Cape Town', countryCode: 'ZA' }
  ];
}

/**
 * Run the full pipeline for seed cities
 * @param {object} [options] - Pipeline options
 */
export async function runSeedPipeline(options = {}) {
  const cities = options.cities || getSeedCities();
  const limit = options.limit || cities.length;
  const citiesToProcess = cities.slice(0, limit);

  console.log('City E-Bike Score Pipeline');
  console.log('═'.repeat(50));
  console.log(`Processing ${citiesToProcess.length} cities\n`);

  const { results, errors } = await processCities(citiesToProcess, {
    verbose: true,
    saveImmediately: true,
    ...options
  });

  // Update index
  if (results.length > 0) {
    await updateIndex();
  }

  return { results, errors };
}

// CLI entry point
const isMainModule = import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`;
if (isMainModule) {
  const args = process.argv.slice(2);

  if (args.includes('--help')) {
    console.log(`
City Score Pipeline

Usage:
  node pipeline.js [options]

Options:
  --city <name>     Process a single city
  --country <code>  Country code for single city (default: US)
  --seed            Process all seed cities
  --limit <n>       Limit number of cities to process
  --update-index    Only update the index from existing files
  --help            Show this help
`);
    process.exit(0);
  }

  if (args.includes('--update-index')) {
    updateIndex().catch(console.error);
  } else if (args.includes('--seed')) {
    const limitIdx = args.indexOf('--limit');
    const limit = limitIdx !== -1 ? parseInt(args[limitIdx + 1]) : undefined;
    runSeedPipeline({ limit }).catch(console.error);
  } else if (args.includes('--city')) {
    const cityIdx = args.indexOf('--city');
    const cityName = args[cityIdx + 1];
    const countryIdx = args.indexOf('--country');
    const countryCode = countryIdx !== -1 ? args[countryIdx + 1] : 'US';

    processCity(cityName, countryCode, { verbose: true })
      .then(async (record) => {
        await saveCityRecord(record);
        await updateIndex();
      })
      .catch(console.error);
  } else {
    console.log('Use --help for usage information');
  }
}
