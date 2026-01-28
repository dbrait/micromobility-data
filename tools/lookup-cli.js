#!/usr/bin/env node

/**
 * E-Bike Regulation Lookup CLI
 *
 * Usage:
 *   node lookup-cli.js <command> [options]
 *
 * Commands:
 *   list                    List all available jurisdictions
 *   search <query>          Search jurisdictions by name
 *   lookup <jurisdiction>   Get full regulations for a jurisdiction
 *   summary <jurisdiction>  Get a quick summary
 *   compare <j1> <j2>       Compare two jurisdictions
 *   export <jurisdiction>   Export as markdown
 *
 * Examples:
 *   node lookup-cli.js list
 *   node lookup-cli.js search california
 *   node lookup-cli.js lookup us-ca
 *   node lookup-cli.js summary de
 *   node lookup-cli.js compare us-ca de
 */

const lookup = require('./regulation-lookup');

// Colors for terminal output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

function color(text, colorName) {
  // Check if output is a TTY (terminal)
  if (process.stdout.isTTY) {
    return `${colors[colorName]}${text}${colors.reset}`;
  }
  return text;
}

function printHelp() {
  console.log(`
${color('E-Bike Regulation Lookup Tool', 'bright')}

${color('Usage:', 'yellow')}
  node lookup-cli.js <command> [options]

${color('Commands:', 'yellow')}
  list                    List all available jurisdictions
  search <query>          Search jurisdictions by name
  lookup <jurisdiction>   Get full regulations for a jurisdiction
  quick <jurisdiction>    Get a quick summary table
  compare <j1> <j2>       Compare two jurisdictions
  markdown <jurisdiction> Export as markdown
  help                    Show this help message

${color('Examples:', 'yellow')}
  node lookup-cli.js list
  node lookup-cli.js search california
  node lookup-cli.js lookup us-ca
  node lookup-cli.js quick germany
  node lookup-cli.js compare us-ca de
  node lookup-cli.js markdown us-ny > ny-regulations.md

${color('Jurisdiction IDs:', 'yellow')}
  US States:    us-ca, us-ny, us-tx, us-co, us-fl
  Countries:    de, nl, gb, au
  Canada:       ca, ca-on, ca-bc
  EU:           eu
`);
}

function printList() {
  const jurisdictions = lookup.listJurisdictions();

  console.log(color('\nAvailable Jurisdictions:', 'bright'));
  console.log('='.repeat(50));

  // Group by type
  const byType = {
    country: [],
    state: [],
    province: [],
    city: [],
    district: []
  };

  for (const j of jurisdictions) {
    if (byType[j.type]) {
      byType[j.type].push(j);
    }
  }

  if (byType.country.length > 0) {
    console.log(color('\nCountries:', 'cyan'));
    for (const j of byType.country) {
      console.log(`  ${color(j.id.padEnd(15), 'green')} ${j.name}`);
    }
  }

  if (byType.state.length > 0) {
    console.log(color('\nUS States:', 'cyan'));
    for (const j of byType.state) {
      console.log(`  ${color(j.id.padEnd(15), 'green')} ${j.name}`);
    }
  }

  if (byType.province.length > 0) {
    console.log(color('\nProvinces:', 'cyan'));
    for (const j of byType.province) {
      console.log(`  ${color(j.id.padEnd(15), 'green')} ${j.name}`);
    }
  }

  const cities = [...byType.city, ...byType.district];
  if (cities.length > 0) {
    console.log(color('\nCities:', 'cyan'));
    for (const j of cities) {
      console.log(`  ${color(j.id.padEnd(25), 'green')} ${j.name}`);
    }
  }

  console.log(`\nTotal: ${jurisdictions.length} jurisdictions`);
}

function printSearch(query) {
  if (!query) {
    console.error(color('Error: Please provide a search query', 'red'));
    process.exit(1);
  }

  const results = lookup.searchJurisdictions(query);

  if (results.length === 0) {
    console.log(`No jurisdictions found matching "${query}"`);
    return;
  }

  console.log(color(`\nSearch results for "${query}":`, 'bright'));
  console.log('-'.repeat(40));

  for (const j of results) {
    console.log(`  ${color(j.id.padEnd(15), 'green')} ${j.name} (${j.type})`);
  }

  console.log(`\nFound ${results.length} result(s)`);
}

function printLookup(jurisdictionId) {
  if (!jurisdictionId) {
    console.error(color('Error: Please provide a jurisdiction ID', 'red'));
    console.log('Use "list" command to see available jurisdictions');
    process.exit(1);
  }

  // Try to find by ID or search by name
  let id = jurisdictionId.toLowerCase();
  let reg = lookup.getRegulations(id);

  if (!reg) {
    // Try searching
    const results = lookup.searchJurisdictions(jurisdictionId);
    if (results.length === 1) {
      id = results[0].id;
      reg = lookup.getRegulations(id);
    } else if (results.length > 1) {
      console.log(color(`Multiple matches found for "${jurisdictionId}":`, 'yellow'));
      for (const r of results) {
        console.log(`  ${r.id}: ${r.name}`);
      }
      console.log('\nPlease use a specific jurisdiction ID.');
      return;
    }
  }

  if (!reg) {
    console.error(color(`Jurisdiction "${jurisdictionId}" not found`, 'red'));
    console.log('Use "list" command to see available jurisdictions');
    process.exit(1);
  }

  const summary = lookup.getSummary(id);
  console.log('\n' + summary);
}

function printQuickSummary(jurisdictionId) {
  if (!jurisdictionId) {
    console.error(color('Error: Please provide a jurisdiction ID', 'red'));
    process.exit(1);
  }

  let id = jurisdictionId.toLowerCase();
  let summary = lookup.getQuickSummary(id);

  if (!summary) {
    const results = lookup.searchJurisdictions(jurisdictionId);
    if (results.length === 1) {
      id = results[0].id;
      summary = lookup.getQuickSummary(id);
    }
  }

  if (!summary) {
    console.error(color(`Jurisdiction "${jurisdictionId}" not found`, 'red'));
    process.exit(1);
  }

  console.log(color(`\nQuick Summary: ${summary.jurisdiction}`, 'bright'));
  console.log('='.repeat(40));
  console.log(`  Classification:    ${summary.classification || 'N/A'}`);
  console.log(`  Max Speed:         ${summary.maxSpeed || 'N/A'}`);
  console.log(`  Max Power:         ${summary.maxPower || 'N/A'}`);
  console.log(`  Throttle Allowed:  ${summary.throttleAllowed ? 'Yes (some classes)' : 'No'}`);
  console.log(`  Helmet Required:   ${summary.helmetRequired || 'N/A'}`);
  console.log(`  Minimum Age:       ${summary.minimumAge || 'N/A'}`);
  console.log(`  License Required:  ${summary.licenseRequired ? 'Yes' : 'No'}`);
  console.log(`  Registration:      ${summary.registrationRequired ? 'Yes' : 'No'}`);
}

function printCompare(j1, j2) {
  if (!j1 || !j2) {
    console.error(color('Error: Please provide two jurisdiction IDs to compare', 'red'));
    console.log('Example: node lookup-cli.js compare us-ca de');
    process.exit(1);
  }

  const comparison = lookup.compareRegulations(j1.toLowerCase(), j2.toLowerCase());

  if (!comparison) {
    console.error(color('One or both jurisdictions not found', 'red'));
    process.exit(1);
  }

  console.log(color(`\nComparing: ${comparison.jurisdictions[0]} vs ${comparison.jurisdictions[1]}`, 'bright'));
  console.log('='.repeat(50));

  if (comparison.similarities.length > 0) {
    console.log(color('\nSimilarities:', 'green'));
    for (const s of comparison.similarities) {
      console.log(`  - ${s}`);
    }
  }

  if (comparison.differences.length > 0) {
    console.log(color('\nDifferences:', 'yellow'));
    for (const d of comparison.differences) {
      console.log(`  ${d.field}:`);
      console.log(`    ${comparison.jurisdictions[0]}: ${d.values[0] || 'N/A'}`);
      console.log(`    ${comparison.jurisdictions[1]}: ${d.values[1] || 'N/A'}`);
    }
  }
}

function printMarkdown(jurisdictionId) {
  if (!jurisdictionId) {
    console.error('Error: Please provide a jurisdiction ID');
    process.exit(1);
  }

  const md = lookup.exportAsMarkdown(jurisdictionId.toLowerCase());

  if (!md) {
    console.error(`Jurisdiction "${jurisdictionId}" not found`);
    process.exit(1);
  }

  console.log(md);
}

// Main CLI logic
const args = process.argv.slice(2);
const command = args[0]?.toLowerCase();

switch (command) {
  case 'list':
  case 'ls':
    printList();
    break;

  case 'search':
  case 's':
    printSearch(args.slice(1).join(' '));
    break;

  case 'lookup':
  case 'l':
  case 'get':
    printLookup(args[1]);
    break;

  case 'quick':
  case 'q':
  case 'summary':
    printQuickSummary(args[1]);
    break;

  case 'compare':
  case 'c':
  case 'diff':
    printCompare(args[1], args[2]);
    break;

  case 'markdown':
  case 'md':
  case 'export':
    printMarkdown(args[1]);
    break;

  case 'help':
  case '-h':
  case '--help':
  case undefined:
    printHelp();
    break;

  default:
    // Treat as a lookup if it looks like a jurisdiction
    printLookup(command);
    break;
}
