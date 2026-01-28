/**
 * E-Bike Regulation Lookup Tool
 *
 * Queries the regulations database to find e-bike laws for a given jurisdiction.
 *
 * Usage:
 *   const lookup = require('./regulation-lookup');
 *   const regs = lookup.getRegulations('us-ca');
 *   const summary = lookup.getSummary('us-ca');
 */

const fs = require('fs');
const path = require('path');

// Data paths
const DATA_DIR = path.join(__dirname, '..', 'data', 'regulations');
const US_STATES_FILE = path.join(DATA_DIR, 'us-states.json');
const INTERNATIONAL_FILE = path.join(DATA_DIR, 'international.json');
const US_CITIES_FILE = path.join(DATA_DIR, 'us-cities.json');
const INDEX_FILE = path.join(DATA_DIR, 'index.json');

// Cache for loaded data
let dataCache = null;

/**
 * Load all regulation data into memory
 */
function loadData() {
  if (dataCache) return dataCache;

  const jurisdictions = new Map();

  // Load US states
  if (fs.existsSync(US_STATES_FILE)) {
    const usData = JSON.parse(fs.readFileSync(US_STATES_FILE, 'utf8'));
    for (const j of usData.jurisdictions) {
      jurisdictions.set(j.jurisdiction_id, j);
    }
  }

  // Load international
  if (fs.existsSync(INTERNATIONAL_FILE)) {
    const intlData = JSON.parse(fs.readFileSync(INTERNATIONAL_FILE, 'utf8'));
    for (const j of intlData.jurisdictions) {
      jurisdictions.set(j.jurisdiction_id, j);
    }
  }

  // Load US cities
  if (fs.existsSync(US_CITIES_FILE)) {
    const citiesData = JSON.parse(fs.readFileSync(US_CITIES_FILE, 'utf8'));
    for (const j of citiesData.jurisdictions) {
      jurisdictions.set(j.jurisdiction_id, j);
    }
  }

  dataCache = jurisdictions;
  return dataCache;
}

/**
 * Clear the data cache (useful for testing or reloading)
 */
function clearCache() {
  dataCache = null;
}

/**
 * Get list of all available jurisdictions
 */
function listJurisdictions() {
  const data = loadData();
  const list = [];

  for (const [id, j] of data) {
    list.push({
      id: j.jurisdiction_id,
      name: j.jurisdiction_name,
      type: j.jurisdiction_type,
      country: j.country_code
    });
  }

  return list.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Search jurisdictions by name (partial match)
 */
function searchJurisdictions(query) {
  const data = loadData();
  const results = [];
  const q = query.toLowerCase();

  for (const [id, j] of data) {
    if (
      j.jurisdiction_id.toLowerCase().includes(q) ||
      j.jurisdiction_name.toLowerCase().includes(q)
    ) {
      results.push({
        id: j.jurisdiction_id,
        name: j.jurisdiction_name,
        type: j.jurisdiction_type,
        country: j.country_code
      });
    }
  }

  return results;
}

/**
 * Get full regulation data for a jurisdiction
 */
function getRegulations(jurisdictionId) {
  const data = loadData();
  return data.get(jurisdictionId) || null;
}

/**
 * Get regulations with parent jurisdiction data merged in
 */
function getRegulationsWithParent(jurisdictionId) {
  const data = loadData();
  const jurisdiction = data.get(jurisdictionId);

  if (!jurisdiction) return null;

  // If no parent, return as-is
  if (!jurisdiction.parent_jurisdiction_id) {
    return jurisdiction;
  }

  // Get parent data
  const parent = data.get(jurisdiction.parent_jurisdiction_id);
  if (!parent) return jurisdiction;

  return {
    ...jurisdiction,
    parent_jurisdiction: {
      id: parent.jurisdiction_id,
      name: parent.jurisdiction_name,
      notes: parent.notes
    }
  };
}

/**
 * Format speed for display (show both units)
 */
function formatSpeed(mph, kmh) {
  if (mph && kmh) return `${mph} mph (${kmh} km/h)`;
  if (mph) return `${mph} mph`;
  if (kmh) return `${kmh} km/h`;
  return 'Not specified';
}

/**
 * Get a human-readable summary of regulations
 */
function getSummary(jurisdictionId) {
  const reg = getRegulations(jurisdictionId);
  if (!reg) return null;

  const lines = [];

  // Header
  lines.push(`E-BIKE REGULATIONS: ${reg.jurisdiction_name.toUpperCase()}`);
  lines.push('='.repeat(50));
  lines.push('');

  // Classification system
  if (reg.classification_system) {
    lines.push('CLASSIFICATION SYSTEM');
    lines.push('-'.repeat(30));

    const sys = reg.classification_system;
    if (sys.system_type === 'us_three_class') {
      lines.push('Uses US Three-Class System');
    } else if (sys.system_type === 'eu_epac') {
      lines.push('Uses EU EPAC System');
    }
    lines.push('');

    if (sys.classes) {
      for (const cls of sys.classes) {
        lines.push(`  ${cls.class_name}:`);
        lines.push(`    Max Speed: ${formatSpeed(cls.max_speed_mph, cls.max_speed_kmh)}`);
        lines.push(`    Max Power: ${cls.max_power_watts}W`);
        lines.push(`    Throttle: ${cls.throttle_allowed ? 'Allowed' : 'Not allowed'}`);
        lines.push(`    Pedal Assist Required: ${cls.pedal_assist_required ? 'Yes' : 'No'}`);
        lines.push('');
      }
    }
  }

  // Where allowed
  if (reg.where_allowed) {
    lines.push('WHERE YOU CAN RIDE');
    lines.push('-'.repeat(30));
    const wa = reg.where_allowed;

    const formatAllowed = (val) => {
      const map = {
        'all_classes': 'All e-bike classes',
        'class_1_2': 'Class 1 & 2 only',
        'class_1_only': 'Class 1 only',
        'prohibited': 'Prohibited',
        'varies_locally': 'Varies by locality',
        'not_specified': 'Not specified'
      };
      return map[val] || val;
    };

    if (wa.roads) lines.push(`  Roads: ${formatAllowed(wa.roads)}`);
    if (wa.bike_lanes) lines.push(`  Bike Lanes: ${formatAllowed(wa.bike_lanes)}`);
    if (wa.bike_paths) lines.push(`  Bike Paths: ${formatAllowed(wa.bike_paths)}`);
    if (wa.multi_use_trails) lines.push(`  Multi-use Trails: ${formatAllowed(wa.multi_use_trails)}`);
    if (wa.sidewalks) lines.push(`  Sidewalks: ${formatAllowed(wa.sidewalks)}`);
    if (wa.notes) {
      lines.push('');
      lines.push(`  Note: ${wa.notes}`);
    }
    lines.push('');
  }

  // Helmet requirements
  if (reg.helmet_requirements) {
    lines.push('HELMET REQUIREMENTS');
    lines.push('-'.repeat(30));
    const hr = reg.helmet_requirements;

    const helmetMap = {
      'all_ages': 'Required for all riders',
      'under_18': 'Required for riders under 18',
      'under_16': 'Required for riders under 16',
      'none': 'Not required',
      'class_3_only': 'Required for Class 3 / Speed Pedelec only',
      'varies_locally': 'Varies by locality'
    };

    lines.push(`  ${helmetMap[hr.required] || hr.required}`);
    if (hr.notes) lines.push(`  Note: ${hr.notes}`);
    lines.push('');
  }

  // Age requirements
  if (reg.age_requirements) {
    lines.push('AGE REQUIREMENTS');
    lines.push('-'.repeat(30));
    const ar = reg.age_requirements;

    if (ar.minimum_age) {
      lines.push(`  Minimum Age: ${ar.minimum_age}`);
    } else {
      lines.push('  Minimum Age: None for standard e-bikes');
    }

    if (ar.minimum_age_class_3) {
      lines.push(`  Class 3 / Speed Pedelec: ${ar.minimum_age_class_3}+`);
    }
    if (ar.notes) lines.push(`  Note: ${ar.notes}`);
    lines.push('');
  }

  // Licensing & Registration
  if (reg.licensing_registration) {
    lines.push('LICENSE & REGISTRATION');
    lines.push('-'.repeat(30));
    const lr = reg.licensing_registration;

    lines.push(`  License Required: ${lr.license_required ? 'Yes' : 'No'}`);
    lines.push(`  Registration Required: ${lr.registration_required ? 'Yes' : 'No'}`);
    lines.push(`  Insurance Required: ${lr.insurance_required ? 'Yes' : 'No'}`);
    if (lr.notes) lines.push(`  Note: ${lr.notes}`);
    lines.push('');
  }

  // Equipment requirements
  if (reg.equipment_requirements) {
    lines.push('EQUIPMENT REQUIREMENTS');
    lines.push('-'.repeat(30));
    const eq = reg.equipment_requirements;

    const required = [];
    const notRequired = [];

    if (eq.lights_required) required.push('Lights'); else notRequired.push('Lights');
    if (eq.reflectors_required) required.push('Reflectors'); else notRequired.push('Reflectors');
    if (eq.bell_horn_required) required.push('Bell/Horn'); else notRequired.push('Bell/Horn');
    if (eq.mirror_required) required.push('Mirror'); else notRequired.push('Mirror');

    if (required.length) lines.push(`  Required: ${required.join(', ')}`);
    if (eq.notes) lines.push(`  Note: ${eq.notes}`);
    lines.push('');
  }

  // Special rules
  if (reg.special_rules) {
    const sr = reg.special_rules;
    const hasRules = sr.cargo_ebikes || sr.conversion_kits || sr.speed_pedelecs || sr.other;

    if (hasRules) {
      lines.push('SPECIAL RULES');
      lines.push('-'.repeat(30));
      if (sr.cargo_ebikes) lines.push(`  Cargo E-bikes: ${sr.cargo_ebikes}`);
      if (sr.conversion_kits) lines.push(`  Conversion Kits: ${sr.conversion_kits}`);
      if (sr.speed_pedelecs) lines.push(`  Speed Pedelecs: ${sr.speed_pedelecs}`);
      if (sr.other) lines.push(`  Other: ${sr.other}`);
      lines.push('');
    }
  }

  // General notes
  if (reg.notes) {
    lines.push('NOTES');
    lines.push('-'.repeat(30));
    lines.push(`  ${reg.notes}`);
    lines.push('');
  }

  // Sources
  if (reg.sources && reg.sources.length > 0) {
    lines.push('SOURCES');
    lines.push('-'.repeat(30));
    for (const src of reg.sources) {
      lines.push(`  - ${src.title}`);
      lines.push(`    ${src.url}`);
    }
    lines.push('');
  }

  // Last updated
  if (reg.last_updated) {
    lines.push(`Last updated: ${reg.last_updated}`);
  }

  return lines.join('\n');
}

/**
 * Get a compact summary suitable for quick reference
 */
function getQuickSummary(jurisdictionId) {
  const reg = getRegulations(jurisdictionId);
  if (!reg) return null;

  const summary = {
    jurisdiction: reg.jurisdiction_name,
    classification: null,
    maxSpeed: null,
    maxPower: null,
    throttleAllowed: null,
    helmetRequired: null,
    minimumAge: null,
    licenseRequired: false,
    registrationRequired: false
  };

  // Get classification info
  if (reg.classification_system) {
    summary.classification = reg.classification_system.system_type;

    if (reg.classification_system.classes && reg.classification_system.classes.length > 0) {
      // Get the highest speed class for max speed
      const maxClass = reg.classification_system.classes.reduce((max, cls) => {
        const speed = cls.max_speed_mph || cls.max_speed_kmh || 0;
        const maxSpeed = max.max_speed_mph || max.max_speed_kmh || 0;
        return speed > maxSpeed ? cls : max;
      });

      summary.maxSpeed = formatSpeed(maxClass.max_speed_mph, maxClass.max_speed_kmh);
      summary.maxPower = maxClass.max_power_watts ? `${maxClass.max_power_watts}W` : null;
      summary.throttleAllowed = reg.classification_system.classes.some(c => c.throttle_allowed);
    }
  }

  // Helmet
  if (reg.helmet_requirements) {
    summary.helmetRequired = reg.helmet_requirements.required;
  }

  // Age
  if (reg.age_requirements) {
    summary.minimumAge = reg.age_requirements.minimum_age || 'None';
  }

  // License/Registration
  if (reg.licensing_registration) {
    summary.licenseRequired = reg.licensing_registration.license_required;
    summary.registrationRequired = reg.licensing_registration.registration_required;
  }

  return summary;
}

/**
 * Compare regulations between two jurisdictions
 */
function compareRegulations(jurisdictionId1, jurisdictionId2) {
  const reg1 = getRegulations(jurisdictionId1);
  const reg2 = getRegulations(jurisdictionId2);

  if (!reg1 || !reg2) {
    return null;
  }

  const comparison = {
    jurisdictions: [reg1.jurisdiction_name, reg2.jurisdiction_name],
    differences: [],
    similarities: []
  };

  // Compare classification systems
  const sys1 = reg1.classification_system?.system_type;
  const sys2 = reg2.classification_system?.system_type;
  if (sys1 === sys2) {
    comparison.similarities.push(`Both use ${sys1} classification`);
  } else {
    comparison.differences.push({
      field: 'Classification System',
      values: [sys1, sys2]
    });
  }

  // Compare helmet requirements
  const helm1 = reg1.helmet_requirements?.required;
  const helm2 = reg2.helmet_requirements?.required;
  if (helm1 === helm2) {
    comparison.similarities.push(`Same helmet requirements: ${helm1}`);
  } else {
    comparison.differences.push({
      field: 'Helmet Requirements',
      values: [helm1, helm2]
    });
  }

  // Compare minimum age
  const age1 = reg1.age_requirements?.minimum_age;
  const age2 = reg2.age_requirements?.minimum_age;
  if (age1 === age2) {
    comparison.similarities.push(`Same minimum age: ${age1 || 'None'}`);
  } else {
    comparison.differences.push({
      field: 'Minimum Age',
      values: [age1 || 'None', age2 || 'None']
    });
  }

  // Compare license requirements
  const lic1 = reg1.licensing_registration?.license_required;
  const lic2 = reg2.licensing_registration?.license_required;
  if (lic1 === lic2) {
    comparison.similarities.push(`License requirement: ${lic1 ? 'Yes' : 'No'}`);
  } else {
    comparison.differences.push({
      field: 'License Required',
      values: [lic1 ? 'Yes' : 'No', lic2 ? 'Yes' : 'No']
    });
  }

  return comparison;
}

/**
 * Export regulations as different formats
 */
function exportAsMarkdown(jurisdictionId) {
  const reg = getRegulations(jurisdictionId);
  if (!reg) return null;

  const lines = [];

  lines.push(`# E-Bike Regulations: ${reg.jurisdiction_name}`);
  lines.push('');
  lines.push(`*Last updated: ${reg.last_updated}*`);
  lines.push('');

  // Classification
  if (reg.classification_system?.classes) {
    lines.push('## E-Bike Classes');
    lines.push('');
    lines.push('| Class | Max Speed | Max Power | Throttle | Pedal Assist Required |');
    lines.push('|-------|-----------|-----------|----------|----------------------|');

    for (const cls of reg.classification_system.classes) {
      lines.push(`| ${cls.class_name} | ${formatSpeed(cls.max_speed_mph, cls.max_speed_kmh)} | ${cls.max_power_watts}W | ${cls.throttle_allowed ? 'Yes' : 'No'} | ${cls.pedal_assist_required ? 'Yes' : 'No'} |`);
    }
    lines.push('');
  }

  // Where allowed
  if (reg.where_allowed) {
    lines.push('## Where You Can Ride');
    lines.push('');

    const wa = reg.where_allowed;
    if (wa.roads) lines.push(`- **Roads:** ${wa.roads}`);
    if (wa.bike_lanes) lines.push(`- **Bike Lanes:** ${wa.bike_lanes}`);
    if (wa.bike_paths) lines.push(`- **Bike Paths:** ${wa.bike_paths}`);
    if (wa.multi_use_trails) lines.push(`- **Multi-use Trails:** ${wa.multi_use_trails}`);
    if (wa.sidewalks) lines.push(`- **Sidewalks:** ${wa.sidewalks}`);

    if (wa.notes) {
      lines.push('');
      lines.push(`> ${wa.notes}`);
    }
    lines.push('');
  }

  // Requirements summary
  lines.push('## Requirements');
  lines.push('');

  if (reg.helmet_requirements) {
    lines.push(`- **Helmet:** ${reg.helmet_requirements.required}${reg.helmet_requirements.notes ? ` (${reg.helmet_requirements.notes})` : ''}`);
  }

  if (reg.age_requirements) {
    lines.push(`- **Minimum Age:** ${reg.age_requirements.minimum_age || 'None'}${reg.age_requirements.minimum_age_class_3 ? ` (Class 3: ${reg.age_requirements.minimum_age_class_3}+)` : ''}`);
  }

  if (reg.licensing_registration) {
    lines.push(`- **License:** ${reg.licensing_registration.license_required ? 'Required' : 'Not required'}`);
    lines.push(`- **Registration:** ${reg.licensing_registration.registration_required ? 'Required' : 'Not required'}`);
    lines.push(`- **Insurance:** ${reg.licensing_registration.insurance_required ? 'Required' : 'Not required'}`);
  }
  lines.push('');

  // Sources
  if (reg.sources?.length > 0) {
    lines.push('## Sources');
    lines.push('');
    for (const src of reg.sources) {
      lines.push(`- [${src.title}](${src.url})`);
    }
  }

  return lines.join('\n');
}

// Export functions
module.exports = {
  loadData,
  clearCache,
  listJurisdictions,
  searchJurisdictions,
  getRegulations,
  getRegulationsWithParent,
  getSummary,
  getQuickSummary,
  compareRegulations,
  exportAsMarkdown
};
