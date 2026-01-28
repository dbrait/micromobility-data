/**
 * City Score Lookup
 *
 * Query functions for searching, comparing, and ranking city scores.
 */

import { readFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const CITY_SCORES_DIR = join(__dirname, '../../data/city-scores');
const CITIES_DIR = join(CITY_SCORES_DIR, 'cities');
const INDEX_PATH = join(CITY_SCORES_DIR, 'index.json');

// Cache
let indexCache = null;
let cityCache = new Map();

/**
 * Load the master index
 */
async function loadIndex() {
  if (indexCache) {
    return indexCache;
  }

  if (!existsSync(INDEX_PATH)) {
    return { metadata: {}, rankings: [], by_country: {}, by_grade: {} };
  }

  const content = await readFile(INDEX_PATH, 'utf-8');
  indexCache = JSON.parse(content);
  return indexCache;
}

/**
 * Clear the cache (useful for testing or after updates)
 */
export function clearCache() {
  indexCache = null;
  cityCache.clear();
}

/**
 * Get a single city by ID
 * @param {string} cityId - City ID (e.g., 'us-ca-san-francisco')
 * @returns {Promise<object|null>} - Full city record or null
 */
export async function getCity(cityId) {
  // Check cache first
  if (cityCache.has(cityId)) {
    return cityCache.get(cityId);
  }

  // Parse city ID to find file path
  const parts = cityId.split('-');
  const countryCode = parts[0];

  // Try to find the file
  const possiblePaths = [
    // Full path: us-ca-san-francisco -> us/san-francisco.json
    join(CITIES_DIR, countryCode, parts.slice(2).join('-') + '.json'),
    // Short path: nl-amsterdam -> nl/amsterdam.json
    join(CITIES_DIR, countryCode, parts.slice(1).join('-') + '.json')
  ];

  for (const filePath of possiblePaths) {
    if (existsSync(filePath)) {
      const content = await readFile(filePath, 'utf-8');
      const city = JSON.parse(content);
      cityCache.set(cityId, city);
      return city;
    }
  }

  return null;
}

/**
 * Search cities by name (fuzzy match)
 * @param {string} query - Search query
 * @param {object} [options] - Search options
 * @returns {Promise<object[]>} - Matching city summaries
 */
export async function searchCities(query, options = {}) {
  const index = await loadIndex();
  const limit = options.limit || 10;
  const queryLower = query.toLowerCase();

  const matches = index.rankings.filter(city => {
    const nameMatch = city.name.toLowerCase().includes(queryLower);
    const idMatch = city.city_id.toLowerCase().includes(queryLower);
    const countryMatch = city.country?.toLowerCase().includes(queryLower);

    return nameMatch || idMatch || countryMatch;
  });

  // Sort by relevance (exact name match first, then by score)
  matches.sort((a, b) => {
    const aExact = a.name.toLowerCase() === queryLower ? 1 : 0;
    const bExact = b.name.toLowerCase() === queryLower ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;

    const aStarts = a.name.toLowerCase().startsWith(queryLower) ? 1 : 0;
    const bStarts = b.name.toLowerCase().startsWith(queryLower) ? 1 : 0;
    if (aStarts !== bStarts) return bStarts - aStarts;

    return (b.overall_score || 0) - (a.overall_score || 0);
  });

  return matches.slice(0, limit);
}

/**
 * Get cities by country code
 * @param {string} countryCode - ISO country code (e.g., 'US', 'NL')
 * @returns {Promise<object[]>} - City summaries for that country
 */
export async function getCitiesByCountry(countryCode) {
  const index = await loadIndex();
  const code = countryCode.toUpperCase();

  return index.rankings.filter(city =>
    city.country_code === code
  );
}

/**
 * Compare two cities side by side
 * @param {string} cityId1 - First city ID
 * @param {string} cityId2 - Second city ID
 * @returns {Promise<object>} - Comparison object
 */
export async function compareCities(cityId1, cityId2) {
  const [city1, city2] = await Promise.all([
    getCity(cityId1),
    getCity(cityId2)
  ]);

  if (!city1) throw new Error(`City not found: ${cityId1}`);
  if (!city2) throw new Error(`City not found: ${cityId2}`);

  const categories = [
    'infrastructure', 'safety', 'regulatory',
    'geography', 'weather', 'culture', 'cost_practicality'
  ];

  const comparison = {
    cities: [
      { id: city1.city_id, name: city1.name, country: city1.country },
      { id: city2.city_id, name: city2.name, country: city2.country }
    ],
    overall: {
      scores: [city1.overall_score, city2.overall_score],
      grades: [city1.grade, city2.grade],
      difference: city1.overall_score - city2.overall_score,
      winner: city1.overall_score > city2.overall_score ? city1.name :
              city1.overall_score < city2.overall_score ? city2.name : 'Tie'
    },
    categories: {},
    advantages: {
      [city1.name]: [],
      [city2.name]: []
    }
  };

  // Compare each category
  for (const category of categories) {
    const score1 = city1.category_scores?.[category]?.score;
    const score2 = city2.category_scores?.[category]?.score;

    comparison.categories[category] = {
      scores: [score1, score2],
      difference: (score1 || 0) - (score2 || 0)
    };

    // Track advantages (10+ point difference)
    if (score1 !== null && score2 !== null) {
      if (score1 - score2 >= 10) {
        comparison.advantages[city1.name].push(formatCategoryName(category));
      } else if (score2 - score1 >= 10) {
        comparison.advantages[city2.name].push(formatCategoryName(category));
      }
    }
  }

  return comparison;
}

/**
 * Get ranked list of cities
 * @param {object} [options] - Ranking options
 * @returns {Promise<object[]>} - Ranked city list
 */
export async function rankCities(options = {}) {
  const index = await loadIndex();
  let cities = [...index.rankings];

  // Filter by country
  if (options.country) {
    const code = options.country.toUpperCase();
    cities = cities.filter(c => c.country_code === code);
  }

  // Filter by minimum completeness
  if (options.minCompleteness) {
    cities = cities.filter(c =>
      (c.data_completeness || 0) >= options.minCompleteness
    );
  }

  // Filter by confidence
  if (options.confidence) {
    cities = cities.filter(c => c.confidence === options.confidence);
  }

  // Filter by grade
  if (options.grade) {
    cities = cities.filter(c => c.grade === options.grade);
  }

  // Filter by minimum score
  if (options.minScore !== undefined) {
    cities = cities.filter(c => (c.overall_score || 0) >= options.minScore);
  }

  // Sort by category score if specified
  if (options.sortByCategory) {
    // Need to load full records for category sorting
    const fullCities = await Promise.all(
      cities.map(c => getCity(c.city_id))
    );

    fullCities.sort((a, b) => {
      const scoreA = a?.category_scores?.[options.sortByCategory]?.score || 0;
      const scoreB = b?.category_scores?.[options.sortByCategory]?.score || 0;
      return scoreB - scoreA;
    });

    // Map back to summaries with category score
    cities = fullCities.map((city, i) => ({
      ...cities.find(c => c.city_id === city?.city_id),
      category_score: city?.category_scores?.[options.sortByCategory]?.score
    })).filter(c => c.city_id);
  } else {
    // Default sort by overall score
    cities.sort((a, b) => (b.overall_score || 0) - (a.overall_score || 0));
  }

  // Apply limit
  if (options.limit) {
    cities = cities.slice(0, options.limit);
  }

  // Re-rank after filtering
  cities.forEach((city, i) => {
    city.rank = i + 1;
  });

  return cities;
}

/**
 * Get top N cities overall or by category
 * @param {number} n - Number of cities to return
 * @param {string} [category] - Optional category to rank by
 * @returns {Promise<object[]>} - Top N cities
 */
export async function getTopCities(n, category = null) {
  const options = { limit: n };

  if (category) {
    options.sortByCategory = category;
  }

  return rankCities(options);
}

/**
 * Get cities by grade
 * @param {string} grade - Grade (A+, A, B, C+, C, D, F)
 * @returns {Promise<object[]>} - Cities with that grade
 */
export async function getCitiesByGrade(grade) {
  const index = await loadIndex();

  if (!index.by_grade || !index.by_grade[grade]) {
    return [];
  }

  const cityIds = index.by_grade[grade];
  return index.rankings.filter(c => cityIds.includes(c.city_id));
}

/**
 * Get statistics about the dataset
 * @returns {Promise<object>} - Dataset statistics
 */
export async function getStatistics() {
  const index = await loadIndex();
  const cities = index.rankings || [];

  if (cities.length === 0) {
    return { total_cities: 0 };
  }

  const scores = cities.map(c => c.overall_score || 0);
  const completeness = cities.map(c => c.data_completeness || 0);

  return {
    total_cities: cities.length,
    countries: [...new Set(cities.map(c => c.country_code))].length,
    scores: {
      min: Math.min(...scores),
      max: Math.max(...scores),
      average: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      median: calculateMedian(scores)
    },
    completeness: {
      min: Math.min(...completeness),
      max: Math.max(...completeness),
      average: Math.round(completeness.reduce((a, b) => a + b, 0) / completeness.length)
    },
    by_grade: {
      'A+': index.by_grade?.['A+']?.length || 0,
      'A': index.by_grade?.['A']?.length || 0,
      'B': index.by_grade?.['B']?.length || 0,
      'C+': index.by_grade?.['C+']?.length || 0,
      'C': index.by_grade?.['C']?.length || 0,
      'D': index.by_grade?.['D']?.length || 0,
      'F': index.by_grade?.['F']?.length || 0
    },
    by_confidence: {
      high: cities.filter(c => c.confidence === 'high').length,
      medium: cities.filter(c => c.confidence === 'medium').length,
      low: cities.filter(c => c.confidence === 'low').length
    },
    last_updated: index.metadata?.generated_at
  };
}

/**
 * Find similar cities by score profile
 * @param {string} cityId - Reference city ID
 * @param {number} [limit] - Max results
 * @returns {Promise<object[]>} - Similar cities
 */
export async function findSimilarCities(cityId, limit = 5) {
  const referenceCity = await getCity(cityId);
  if (!referenceCity) {
    throw new Error(`City not found: ${cityId}`);
  }

  const index = await loadIndex();
  const otherCities = index.rankings.filter(c => c.city_id !== cityId);

  // Load full records for comparison
  const cityRecords = await Promise.all(
    otherCities.map(c => getCity(c.city_id))
  );

  // Calculate similarity scores
  const withSimilarity = cityRecords
    .filter(c => c !== null)
    .map(city => ({
      ...city,
      similarity: calculateSimilarity(referenceCity, city)
    }));

  // Sort by similarity (higher is more similar)
  withSimilarity.sort((a, b) => b.similarity - a.similarity);

  return withSimilarity.slice(0, limit).map(c => ({
    city_id: c.city_id,
    name: c.name,
    country: c.country,
    overall_score: c.overall_score,
    grade: c.grade,
    similarity: Math.round(c.similarity * 100) + '%'
  }));
}

/**
 * Calculate similarity between two cities
 */
function calculateSimilarity(city1, city2) {
  const categories = [
    'infrastructure', 'safety', 'regulatory',
    'geography', 'weather', 'culture', 'cost_practicality'
  ];

  let totalDiff = 0;
  let comparisons = 0;

  for (const category of categories) {
    const score1 = city1.category_scores?.[category]?.score;
    const score2 = city2.category_scores?.[category]?.score;

    if (score1 !== null && score1 !== undefined &&
        score2 !== null && score2 !== undefined) {
      totalDiff += Math.abs(score1 - score2);
      comparisons++;
    }
  }

  if (comparisons === 0) return 0;

  // Convert average difference to similarity (0-1)
  const avgDiff = totalDiff / comparisons;
  return Math.max(0, 1 - (avgDiff / 100));
}

/**
 * Calculate median of an array
 */
function calculateMedian(arr) {
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Format category name for display
 */
function formatCategoryName(category) {
  const names = {
    infrastructure: 'Infrastructure',
    safety: 'Safety',
    regulatory: 'Regulatory',
    geography: 'Geography',
    weather: 'Weather',
    culture: 'Culture',
    cost_practicality: 'Cost & Practicality'
  };
  return names[category] || category;
}

// Export for CommonJS compatibility
export default {
  getCity,
  searchCities,
  getCitiesByCountry,
  compareCities,
  rankCities,
  getTopCities,
  getCitiesByGrade,
  getStatistics,
  findSimilarCities,
  clearCache
};
