/**
 * Regulations Adapter
 *
 * Links to and extracts scoring factors from the existing regulations database.
 * Maps regulation data to city score regulatory factors.
 */

import { readFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const REGULATIONS_DIR = join(__dirname, '../../../../data/regulations');

// Cache for regulation data
let regulationsCache = null;
let indexCache = null;

/**
 * Load the regulations index
 */
async function loadIndex() {
  if (indexCache) {
    return indexCache;
  }

  const indexPath = join(REGULATIONS_DIR, 'index.json');
  const content = await readFile(indexPath, 'utf-8');
  indexCache = JSON.parse(content);
  return indexCache;
}

/**
 * Load all regulation files
 */
async function loadAllRegulations() {
  if (regulationsCache) {
    return regulationsCache;
  }

  const index = await loadIndex();
  regulationsCache = new Map();

  for (const file of index.files) {
    const filePath = join(REGULATIONS_DIR, file.filename);
    try {
      const content = await readFile(filePath, 'utf-8');
      const data = JSON.parse(content);

      // Handle both array format and object with jurisdictions array
      const jurisdictions = Array.isArray(data) ? data : (data.jurisdictions || []);

      for (const jurisdiction of jurisdictions) {
        if (jurisdiction.jurisdiction_id) {
          regulationsCache.set(jurisdiction.jurisdiction_id, jurisdiction);
        }
      }
    } catch (error) {
      console.warn(`Failed to load regulations file ${file.filename}:`, error.message);
    }
  }

  return regulationsCache;
}

/**
 * Find the best matching jurisdiction for a city
 * @param {string} cityId - City ID (e.g., 'us-ca-san-francisco')
 * @param {string} countryCode - ISO country code
 * @param {string} [stateCode] - State/province code if applicable
 * @returns {Promise<object|null>} - Matching jurisdiction or null
 */
export async function findJurisdiction(cityId, countryCode, stateCode = null) {
  const regulations = await loadAllRegulations();

  // Try exact city match first
  if (regulations.has(cityId)) {
    return regulations.get(cityId);
  }

  // Try state/province level
  if (stateCode) {
    const stateId = `${countryCode.toLowerCase()}-${stateCode.toLowerCase()}`;
    if (regulations.has(stateId)) {
      return regulations.get(stateId);
    }
  }

  // Try country level
  const countryLower = countryCode.toLowerCase();
  if (regulations.has(countryLower)) {
    return regulations.get(countryLower);
  }

  // Try US federal for US cities
  if (countryCode === 'US' && regulations.has('us-federal')) {
    return regulations.get('us-federal');
  }

  // Try EU for European countries
  const euCountries = ['DE', 'NL', 'FR', 'ES', 'IT', 'AT', 'BE', 'DK', 'SE', 'FI', 'PT', 'PL', 'CZ', 'IE'];
  if (euCountries.includes(countryCode) && regulations.has('eu')) {
    return regulations.get('eu');
  }

  return null;
}

/**
 * Get regulation data for a city
 * @param {object} cityData - City data with country_code and state_province
 * @returns {Promise<object>} - Regulatory factors for scoring
 */
export async function getRegulationFactors(cityData) {
  const { city_id, country_code, state_province } = cityData;

  // Derive state code from city_id if available (e.g., us-ca-san-francisco -> ca)
  let stateCode = null;
  if (city_id && country_code === 'US') {
    const parts = city_id.split('-');
    if (parts.length >= 2) {
      stateCode = parts[1].toUpperCase();
    }
  } else if (state_province) {
    // Try to extract state code from state name (simplified)
    stateCode = getStateCode(state_province, country_code);
  }

  const jurisdiction = await findJurisdiction(city_id, country_code, stateCode);

  if (!jurisdiction) {
    return {
      jurisdiction_id: null,
      factors: {},
      completeness: 0,
      source: {
        name: 'Internal Regulations Database',
        url: null,
        accessed_at: new Date().toISOString(),
        note: 'No matching jurisdiction found'
      }
    };
  }

  return transformRegulationData(jurisdiction);
}

/**
 * Transform regulation data to scoring factors
 */
function transformRegulationData(jurisdiction) {
  const factors = {};

  // Determine legal status
  factors.ebike_legal_status = determineLegalStatus(jurisdiction);

  // Extract speed and power limits
  if (jurisdiction.classification_system?.classes?.length > 0) {
    // Use the most permissive class limits
    const classes = jurisdiction.classification_system.classes;
    factors.max_speed_kmh = Math.max(...classes.map(c => c.max_speed_kmh || 0));
    factors.max_power_watts = Math.max(...classes.map(c => c.max_power_watts || 0));
  }

  // Where allowed - convert to booleans
  const whereAllowed = jurisdiction.where_allowed || {};

  factors.bike_lane_access = isAccessAllowed(whereAllowed.bike_lanes);
  factors.path_access = isAccessAllowed(whereAllowed.bike_paths) ||
                        isAccessAllowed(whereAllowed.multi_use_trails);
  factors.sidewalk_access = isAccessAllowed(whereAllowed.sidewalks);
  factors.road_access = isAccessAllowed(whereAllowed.roads);

  // Licensing and registration
  const licensing = jurisdiction.licensing_registration || {};
  factors.license_required = licensing.license_required ?? null;
  factors.registration_required = licensing.registration_required ?? null;

  // Age requirements
  const age = jurisdiction.age_requirements || {};
  factors.age_restriction = age.minimum_age ?? null;

  // Calculate regulatory clarity score
  factors.regulatory_clarity_score = calculateClarityScore(jurisdiction);

  // Calculate completeness
  const expectedFactors = 10;
  const availableFactors = Object.values(factors).filter(v => v !== null && v !== undefined).length;
  const completeness = Math.round((availableFactors / expectedFactors) * 100);

  return {
    jurisdiction_id: jurisdiction.jurisdiction_id,
    factors,
    completeness,
    source: {
      name: 'Internal Regulations Database',
      url: null,
      accessed_at: new Date().toISOString(),
      jurisdiction_type: jurisdiction.jurisdiction_type,
      last_verified: jurisdiction.last_updated
    }
  };
}

/**
 * Determine overall legal status from regulation data
 */
function determineLegalStatus(jurisdiction) {
  const classes = jurisdiction.classification_system?.classes || [];
  const whereAllowed = jurisdiction.where_allowed || {};

  // If no classification system, status is unclear
  if (classes.length === 0 && !jurisdiction.classification_system?.system_type) {
    return 'unclear';
  }

  // Check if anywhere is prohibited
  const allProhibited = Object.values(whereAllowed)
    .filter(v => typeof v === 'string')
    .every(v => v === 'prohibited');

  if (allProhibited) {
    return 'banned';
  }

  // Check for significant restrictions
  const hasRestrictions = Object.values(whereAllowed)
    .filter(v => typeof v === 'string')
    .some(v => v === 'prohibited' || v === 'class_1_only');

  if (hasRestrictions) {
    // Check how many places allow all classes
    const fullAccess = Object.values(whereAllowed)
      .filter(v => typeof v === 'string')
      .filter(v => v === 'all_classes');

    if (fullAccess.length >= 2) {
      return 'restricted'; // Some restrictions but generally allowed
    }
    return 'limited';
  }

  // Check if most places allow e-bikes
  const allowedPlaces = Object.values(whereAllowed)
    .filter(v => typeof v === 'string')
    .filter(v => v === 'all_classes' || v === 'class_1_2');

  if (allowedPlaces.length >= 3) {
    return 'fully_legal';
  }

  if (allowedPlaces.length >= 1) {
    return 'restricted';
  }

  return 'unclear';
}

/**
 * Convert where_allowed value to boolean
 */
function isAccessAllowed(value) {
  if (!value || typeof value !== 'string') {
    return null;
  }

  const allowed = ['all_classes', 'class_1_2', 'class_1_only'];
  const notAllowed = ['prohibited'];

  if (allowed.includes(value)) return true;
  if (notAllowed.includes(value)) return false;
  return null; // varies_locally, not_specified, etc.
}

/**
 * Calculate regulatory clarity score
 */
function calculateClarityScore(jurisdiction) {
  let score = 50; // Base score

  // Clear classification system
  if (jurisdiction.classification_system?.system_type) {
    if (jurisdiction.classification_system.system_type !== 'none') {
      score += 15;
    }
    if (jurisdiction.classification_system.classes?.length > 0) {
      score += 10;
    }
  }

  // Where allowed is specified
  const whereAllowed = jurisdiction.where_allowed || {};
  const specifiedPlaces = Object.values(whereAllowed)
    .filter(v => typeof v === 'string')
    .filter(v => v !== 'not_specified' && v !== 'varies_locally');

  score += Math.min(15, specifiedPlaces.length * 3);

  // Licensing is clear
  const licensing = jurisdiction.licensing_registration || {};
  if (licensing.license_required !== undefined) score += 5;
  if (licensing.registration_required !== undefined) score += 5;

  // Sources provided
  if (jurisdiction.sources?.length > 0) {
    score += 5;
  }

  // Recent update
  if (jurisdiction.last_updated) {
    const updateDate = new Date(jurisdiction.last_updated);
    const yearAgo = new Date();
    yearAgo.setFullYear(yearAgo.getFullYear() - 1);
    if (updateDate > yearAgo) {
      score += 5;
    }
  }

  // No pending changes (stability)
  if (!jurisdiction.pending_changes) {
    score += 5;
  }

  return Math.min(100, score);
}

/**
 * Get state code from state name (US only, simplified)
 */
function getStateCode(stateName, countryCode) {
  if (countryCode !== 'US') return null;

  const stateMap = {
    'Alabama': 'AL', 'Alaska': 'AK', 'Arizona': 'AZ', 'Arkansas': 'AR',
    'California': 'CA', 'Colorado': 'CO', 'Connecticut': 'CT', 'Delaware': 'DE',
    'Florida': 'FL', 'Georgia': 'GA', 'Hawaii': 'HI', 'Idaho': 'ID',
    'Illinois': 'IL', 'Indiana': 'IN', 'Iowa': 'IA', 'Kansas': 'KS',
    'Kentucky': 'KY', 'Louisiana': 'LA', 'Maine': 'ME', 'Maryland': 'MD',
    'Massachusetts': 'MA', 'Michigan': 'MI', 'Minnesota': 'MN', 'Mississippi': 'MS',
    'Missouri': 'MO', 'Montana': 'MT', 'Nebraska': 'NE', 'Nevada': 'NV',
    'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY',
    'North Carolina': 'NC', 'North Dakota': 'ND', 'Ohio': 'OH', 'Oklahoma': 'OK',
    'Oregon': 'OR', 'Pennsylvania': 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC',
    'South Dakota': 'SD', 'Tennessee': 'TN', 'Texas': 'TX', 'Utah': 'UT',
    'Vermont': 'VT', 'Virginia': 'VA', 'Washington': 'WA', 'West Virginia': 'WV',
    'Wisconsin': 'WI', 'Wyoming': 'WY', 'District of Columbia': 'DC'
  };

  return stateMap[stateName] || null;
}

/**
 * List all available jurisdictions
 */
export async function listJurisdictions() {
  const index = await loadIndex();
  return index.jurisdictions;
}

/**
 * Get a specific jurisdiction by ID
 */
export async function getJurisdiction(jurisdictionId) {
  const regulations = await loadAllRegulations();
  return regulations.get(jurisdictionId) || null;
}

/**
 * Check if a city has regulation data
 */
export async function hasRegulationData(cityId, countryCode, stateCode = null) {
  const jurisdiction = await findJurisdiction(cityId, countryCode, stateCode);
  return jurisdiction !== null;
}

// Export for testing
export const _internal = {
  determineLegalStatus,
  isAccessAllowed,
  calculateClarityScore,
  getStateCode
};
