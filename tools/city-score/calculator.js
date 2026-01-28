/**
 * City E-Bike Score Calculator
 *
 * Core scoring logic for calculating city e-bike friendliness scores.
 * Handles weighted calculations, completeness tracking, and grade assignment.
 */

import { readFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Cache for methodology
let methodologyCache = null;

/**
 * Load the scoring methodology configuration
 */
export async function loadMethodology() {
  if (methodologyCache) {
    return methodologyCache;
  }

  const methodologyPath = join(__dirname, '../../data/city-scores/scoring-methodology.json');
  const content = await readFile(methodologyPath, 'utf-8');
  methodologyCache = JSON.parse(content);
  return methodologyCache;
}

/**
 * Calculate a factor score based on its value and scoring rules
 * @param {number|string|boolean} value - The factor value
 * @param {object} factorConfig - The factor scoring configuration
 * @returns {number|null} - Score 0-100 or null if value is missing
 */
export function calculateFactorScore(value, factorConfig) {
  if (value === undefined || value === null) {
    return null;
  }

  const { scoring } = factorConfig;

  switch (scoring.type) {
    case 'linear':
      return calculateLinearScore(value, scoring);

    case 'range':
    case 'inverse_range':
    case 'custom':
      return calculateRangeScore(value, scoring);

    case 'enum':
      return scoring.values[value] ?? null;

    case 'boolean':
      return value ? scoring.true_score : scoring.false_score;

    default:
      console.warn(`Unknown scoring type: ${scoring.type}`);
      return null;
  }
}

/**
 * Calculate a linear interpolated score
 */
function calculateLinearScore(value, scoring) {
  const { min_value, max_value, min_score, max_score } = scoring;

  if (value <= min_value) return min_score;
  if (value >= max_value) return max_score;

  const ratio = (value - min_value) / (max_value - min_value);
  return Math.round(min_score + ratio * (max_score - min_score));
}

/**
 * Calculate score based on range thresholds
 */
function calculateRangeScore(value, scoring) {
  for (const range of scoring.ranges) {
    const inMin = value >= range.min;
    const inMax = range.max === null || value < range.max;

    if (inMin && inMax) {
      return range.score;
    }
  }

  // Default to lowest score if no range matches
  return scoring.ranges[scoring.ranges.length - 1]?.score ?? 0;
}

/**
 * Calculate a category score from its factors
 * @param {string} categoryKey - The category key (e.g., 'infrastructure')
 * @param {object} factors - The factor values for this category
 * @param {object} methodology - The scoring methodology
 * @returns {object} - { score, completeness, factorScores }
 */
export function calculateCategoryScore(categoryKey, factors, methodology) {
  const categoryConfig = methodology.categories[categoryKey];

  if (!categoryConfig) {
    throw new Error(`Unknown category: ${categoryKey}`);
  }

  const factorConfigs = categoryConfig.factors;
  const factorScores = {};
  let totalWeight = 0;
  let weightedSum = 0;
  let availableFactors = 0;
  const totalFactors = Object.keys(factorConfigs).length;

  for (const [factorKey, factorConfig] of Object.entries(factorConfigs)) {
    const value = factors?.[factorKey];
    const score = calculateFactorScore(value, factorConfig);

    if (score !== null) {
      factorScores[factorKey] = {
        value,
        score,
        weight: factorConfig.weight
      };
      totalWeight += factorConfig.weight;
      weightedSum += score * factorConfig.weight;
      availableFactors++;
    } else {
      factorScores[factorKey] = {
        value: null,
        score: null,
        weight: factorConfig.weight
      };
    }
  }

  // Calculate category score with redistributed weights
  const categoryScore = totalWeight > 0
    ? Math.round(weightedSum / totalWeight)
    : null;

  const completeness = Math.round((availableFactors / totalFactors) * 100);

  return {
    score: categoryScore,
    completeness,
    factorScores
  };
}

/**
 * Calculate overall score from category scores
 * @param {object} categoryScores - Object with category scores
 * @param {object} methodology - The scoring methodology
 * @returns {object} - { score, completeness, confidence }
 */
export function calculateOverallScore(categoryScores, methodology) {
  let totalWeight = 0;
  let weightedSum = 0;
  let totalCompleteness = 0;
  let categoriesWithData = 0;
  const totalCategories = Object.keys(methodology.categories).length;

  for (const [categoryKey, categoryConfig] of Object.entries(methodology.categories)) {
    const categoryData = categoryScores[categoryKey];

    if (categoryData?.score !== null && categoryData?.score !== undefined) {
      totalWeight += categoryConfig.weight;
      weightedSum += categoryData.score * categoryConfig.weight;
      totalCompleteness += categoryData.completeness * categoryConfig.weight;
      categoriesWithData++;
    }
  }

  // Calculate overall score with redistributed weights
  const overallScore = totalWeight > 0
    ? Math.round(weightedSum / totalWeight)
    : null;

  // Completeness considers both category coverage and factor coverage within categories
  const categoryCompleteness = (categoriesWithData / totalCategories) * 100;
  const factorCompleteness = totalWeight > 0 ? totalCompleteness / totalWeight : 0;
  const dataCompleteness = Math.round((categoryCompleteness + factorCompleteness) / 2);

  // Determine confidence level
  const confidence = determineConfidence(dataCompleteness, methodology);

  return {
    score: overallScore,
    completeness: dataCompleteness,
    confidence
  };
}

/**
 * Determine confidence level based on completeness
 */
function determineConfidence(completeness, methodology) {
  const levels = methodology.confidence_levels;

  if (completeness >= levels.high.min_completeness) {
    return 'high';
  } else if (completeness >= levels.medium.min_completeness) {
    return 'medium';
  }
  return 'low';
}

/**
 * Assign letter grade based on score
 * @param {number} score - The overall score (0-100)
 * @param {object} methodology - The scoring methodology
 * @returns {string} - Letter grade
 */
export function assignGrade(score, methodology) {
  if (score === null || score === undefined) {
    return null;
  }

  for (const [grade, config] of Object.entries(methodology.grades)) {
    if (score >= config.min && score <= config.max) {
      return grade;
    }
  }

  return 'F';
}

/**
 * Redistribute weights when some categories are missing
 * Returns a new weights object with missing categories excluded
 * @param {string[]} availableCategories - Categories that have data
 * @param {object} methodology - The scoring methodology
 * @returns {object} - Redistributed weights
 */
export function redistributeWeights(availableCategories, methodology) {
  const originalWeights = {};
  let totalAvailableWeight = 0;

  for (const [key, config] of Object.entries(methodology.categories)) {
    if (availableCategories.includes(key)) {
      originalWeights[key] = config.weight;
      totalAvailableWeight += config.weight;
    }
  }

  // Redistribute to sum to 1.0
  const redistributedWeights = {};
  for (const [key, weight] of Object.entries(originalWeights)) {
    redistributedWeights[key] = weight / totalAvailableWeight;
  }

  return redistributedWeights;
}

/**
 * Generate highlights and challenges based on scores
 * @param {object} categoryScores - Category scores with factor details
 * @param {object} methodology - The scoring methodology
 * @returns {object} - { highlights: string[], challenges: string[] }
 */
export function generateInsights(categoryScores, methodology) {
  const highlights = [];
  const challenges = [];
  const thresholds = methodology.highlight_thresholds;

  for (const [categoryKey, categoryConfig] of Object.entries(methodology.categories)) {
    const categoryData = categoryScores[categoryKey];

    if (!categoryData || categoryData.score === null) continue;

    // Category-level insights
    if (categoryData.score >= thresholds.strength) {
      highlights.push(`Strong ${categoryConfig.name.toLowerCase()} (${categoryData.score}/100)`);
    } else if (categoryData.score <= thresholds.weakness) {
      challenges.push(`${categoryConfig.name} needs improvement (${categoryData.score}/100)`);
    }

    // Factor-level insights for extreme scores
    if (categoryData.factorScores) {
      for (const [factorKey, factorData] of Object.entries(categoryData.factorScores)) {
        if (factorData.score === null) continue;

        const factorConfig = categoryConfig.factors[factorKey];
        if (!factorConfig) continue;

        if (factorData.score >= 95) {
          highlights.push(`Excellent ${factorConfig.name.toLowerCase()}`);
        } else if (factorData.score <= 25) {
          challenges.push(`Poor ${factorConfig.name.toLowerCase()}`);
        }
      }
    }
  }

  // Limit to top 5 each
  return {
    highlights: highlights.slice(0, 5),
    challenges: challenges.slice(0, 5)
  };
}

/**
 * Calculate complete city score from raw data
 * @param {object} cityData - Raw city data with factors
 * @returns {object} - Complete scored city record
 */
export async function calculateCityScore(cityData) {
  const methodology = await loadMethodology();

  const categoryScores = {};

  // Calculate each category score
  for (const categoryKey of Object.keys(methodology.categories)) {
    const factors = cityData.category_scores?.[categoryKey]?.factors || {};
    const result = calculateCategoryScore(categoryKey, factors, methodology);

    categoryScores[categoryKey] = {
      score: result.score,
      completeness: result.completeness,
      factors: {}
    };

    // Preserve original factor values and add scores
    for (const [factorKey, factorResult] of Object.entries(result.factorScores)) {
      if (factorResult.value !== null) {
        categoryScores[categoryKey].factors[factorKey] = factorResult.value;
      }
    }

    // Preserve jurisdiction_id for regulatory category
    if (categoryKey === 'regulatory' && cityData.category_scores?.regulatory?.jurisdiction_id) {
      categoryScores[categoryKey].jurisdiction_id = cityData.category_scores.regulatory.jurisdiction_id;
    }
  }

  // Calculate overall score
  const overall = calculateOverallScore(categoryScores, methodology);

  // Assign grade
  const grade = assignGrade(overall.score, methodology);

  // Generate insights
  const insights = generateInsights(categoryScores, methodology);

  return {
    city_id: cityData.city_id,
    name: cityData.name,
    country_code: cityData.country_code,
    country: cityData.country,
    state_province: cityData.state_province,
    population: cityData.population,
    coordinates: cityData.coordinates,
    overall_score: overall.score,
    grade,
    data_completeness: overall.completeness,
    confidence: overall.confidence,
    category_scores: categoryScores,
    highlights: insights.highlights,
    challenges: insights.challenges,
    metadata: cityData.metadata || {
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      sources: []
    }
  };
}

/**
 * Recalculate scores for an existing city record
 * @param {object} existingRecord - Existing city record
 * @returns {object} - Updated city record with recalculated scores
 */
export async function recalculateScores(existingRecord) {
  const recalculated = await calculateCityScore(existingRecord);

  return {
    ...recalculated,
    metadata: {
      ...existingRecord.metadata,
      updated_at: new Date().toISOString()
    }
  };
}

// Export for testing
export const _internal = {
  calculateLinearScore,
  calculateRangeScore,
  determineConfidence
};
