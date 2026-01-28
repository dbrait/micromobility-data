#!/usr/bin/env node

/**
 * City E-Bike Score CLI
 *
 * Command-line interface for querying and managing city scores.
 */

import {
  getCity,
  searchCities,
  getCitiesByCountry,
  compareCities,
  rankCities,
  getTopCities,
  getCitiesByGrade,
  getStatistics,
  findSimilarCities
} from './lookup.js';

const COMMANDS = {
  get: 'Get a city by ID',
  search: 'Search cities by name',
  country: 'List cities in a country',
  compare: 'Compare two cities',
  rank: 'Show city rankings',
  top: 'Show top N cities',
  grade: 'List cities by grade',
  stats: 'Show dataset statistics',
  similar: 'Find similar cities',
  help: 'Show this help'
};

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || command === 'help' || command === '--help') {
    showHelp();
    return;
  }

  try {
    switch (command) {
      case 'get':
        await handleGet(args.slice(1));
        break;

      case 'search':
        await handleSearch(args.slice(1));
        break;

      case 'country':
        await handleCountry(args.slice(1));
        break;

      case 'compare':
        await handleCompare(args.slice(1));
        break;

      case 'rank':
        await handleRank(args.slice(1));
        break;

      case 'top':
        await handleTop(args.slice(1));
        break;

      case 'grade':
        await handleGrade(args.slice(1));
        break;

      case 'stats':
        await handleStats();
        break;

      case 'similar':
        await handleSimilar(args.slice(1));
        break;

      default:
        console.error(`Unknown command: ${command}`);
        console.log('Use "city-score help" for available commands');
        process.exit(1);
    }
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

function showHelp() {
  console.log(`
City E-Bike Score CLI

Usage: node cli.js <command> [options]

Commands:
`);

  for (const [cmd, desc] of Object.entries(COMMANDS)) {
    console.log(`  ${cmd.padEnd(12)} ${desc}`);
  }

  console.log(`
Examples:
  node cli.js get us-ca-san-francisco
  node cli.js search "san francisco"
  node cli.js country US
  node cli.js compare us-ca-san-francisco nl-amsterdam
  node cli.js rank --limit 10 --country US
  node cli.js top 5
  node cli.js top 5 infrastructure
  node cli.js grade A
  node cli.js stats
  node cli.js similar us-ca-san-francisco
`);
}

async function handleGet(args) {
  const cityId = args[0];
  if (!cityId) {
    console.error('Usage: city-score get <city-id>');
    process.exit(1);
  }

  const city = await getCity(cityId);
  if (!city) {
    console.error(`City not found: ${cityId}`);
    process.exit(1);
  }

  console.log(`\n${city.name}, ${city.country}`);
  console.log('═'.repeat(50));
  console.log(`Overall Score: ${city.overall_score} (${city.grade})`);
  console.log(`Data Completeness: ${city.data_completeness}%`);
  console.log(`Confidence: ${city.confidence}`);

  console.log('\nCategory Scores:');
  const categories = [
    ['infrastructure', 'Infrastructure'],
    ['safety', 'Safety'],
    ['regulatory', 'Regulatory'],
    ['geography', 'Geography'],
    ['weather', 'Weather'],
    ['culture', 'Culture'],
    ['cost_practicality', 'Cost & Practicality']
  ];

  for (const [key, name] of categories) {
    const cat = city.category_scores?.[key];
    if (cat?.score !== null && cat?.score !== undefined) {
      const bar = createScoreBar(cat.score);
      console.log(`  ${name.padEnd(20)} ${bar} ${cat.score}`);
    } else {
      console.log(`  ${name.padEnd(20)} [No data]`);
    }
  }

  if (city.highlights?.length > 0) {
    console.log('\nHighlights:');
    for (const h of city.highlights) {
      console.log(`  + ${h}`);
    }
  }

  if (city.challenges?.length > 0) {
    console.log('\nChallenges:');
    for (const c of city.challenges) {
      console.log(`  - ${c}`);
    }
  }

  console.log(`\nLast updated: ${city.metadata?.updated_at || 'unknown'}`);
}

async function handleSearch(args) {
  const query = args.join(' ');
  if (!query) {
    console.error('Usage: city-score search <query>');
    process.exit(1);
  }

  const results = await searchCities(query, { limit: 10 });

  if (results.length === 0) {
    console.log('No cities found matching:', query);
    return;
  }

  console.log(`\nSearch results for "${query}":`);
  console.log('─'.repeat(60));
  printCityTable(results);
}

async function handleCountry(args) {
  const countryCode = args[0]?.toUpperCase();
  if (!countryCode) {
    console.error('Usage: city-score country <country-code>');
    process.exit(1);
  }

  const cities = await getCitiesByCountry(countryCode);

  if (cities.length === 0) {
    console.log(`No cities found for country: ${countryCode}`);
    return;
  }

  console.log(`\nCities in ${countryCode}:`);
  console.log('─'.repeat(60));
  printCityTable(cities);
}

async function handleCompare(args) {
  if (args.length < 2) {
    console.error('Usage: city-score compare <city-id-1> <city-id-2>');
    process.exit(1);
  }

  const comparison = await compareCities(args[0], args[1]);

  console.log(`\n${comparison.cities[0].name} vs ${comparison.cities[1].name}`);
  console.log('═'.repeat(60));

  console.log('\nOverall:');
  console.log(`  ${comparison.cities[0].name.padEnd(25)} ${comparison.overall.scores[0]} (${comparison.overall.grades[0]})`);
  console.log(`  ${comparison.cities[1].name.padEnd(25)} ${comparison.overall.scores[1]} (${comparison.overall.grades[1]})`);
  console.log(`  Winner: ${comparison.overall.winner}`);

  console.log('\nBy Category:');
  const catNames = {
    infrastructure: 'Infrastructure',
    safety: 'Safety',
    regulatory: 'Regulatory',
    geography: 'Geography',
    weather: 'Weather',
    culture: 'Culture',
    cost_practicality: 'Cost & Practicality'
  };

  for (const [cat, data] of Object.entries(comparison.categories)) {
    const name = catNames[cat] || cat;
    const s1 = data.scores[0] ?? '-';
    const s2 = data.scores[1] ?? '-';
    const diff = data.difference;
    const winner = diff > 0 ? '>' : diff < 0 ? '<' : '=';
    console.log(`  ${name.padEnd(20)} ${String(s1).padStart(3)} ${winner} ${String(s2).padEnd(3)}`);
  }

  console.log('\nAdvantages:');
  for (const [city, advantages] of Object.entries(comparison.advantages)) {
    if (advantages.length > 0) {
      console.log(`  ${city}: ${advantages.join(', ')}`);
    }
  }
}

async function handleRank(args) {
  const options = parseOptions(args, {
    limit: 'number',
    country: 'string',
    category: 'string',
    grade: 'string',
    minScore: 'number',
    minCompleteness: 'number',
    confidence: 'string'
  });

  if (options.category) {
    options.sortByCategory = options.category;
    delete options.category;
  }

  const cities = await rankCities(options);

  if (cities.length === 0) {
    console.log('No cities match the criteria');
    return;
  }

  console.log('\nCity Rankings:');
  console.log('─'.repeat(70));
  printCityTable(cities, { showRank: true });
}

async function handleTop(args) {
  const n = parseInt(args[0]) || 10;
  const category = args[1] || null;

  const cities = await getTopCities(n, category);

  const title = category ? `Top ${n} Cities by ${formatCategory(category)}` : `Top ${n} Cities`;
  console.log(`\n${title}:`);
  console.log('─'.repeat(60));
  printCityTable(cities, { showRank: true, categoryScore: category });
}

async function handleGrade(args) {
  const grade = args[0];
  if (!grade) {
    console.error('Usage: city-score grade <grade>');
    console.error('Valid grades: A+, A, B, C+, C, D, F');
    process.exit(1);
  }

  const cities = await getCitiesByGrade(grade);

  if (cities.length === 0) {
    console.log(`No cities with grade: ${grade}`);
    return;
  }

  console.log(`\nCities with grade ${grade}:`);
  console.log('─'.repeat(60));
  printCityTable(cities);
}

async function handleStats() {
  const stats = await getStatistics();

  console.log('\nDataset Statistics');
  console.log('═'.repeat(40));

  console.log(`Total cities: ${stats.total_cities}`);
  console.log(`Countries: ${stats.countries}`);

  if (stats.total_cities > 0) {
    console.log('\nScores:');
    console.log(`  Min: ${stats.scores.min}`);
    console.log(`  Max: ${stats.scores.max}`);
    console.log(`  Average: ${stats.scores.average}`);
    console.log(`  Median: ${stats.scores.median}`);

    console.log('\nData Completeness:');
    console.log(`  Min: ${stats.completeness.min}%`);
    console.log(`  Max: ${stats.completeness.max}%`);
    console.log(`  Average: ${stats.completeness.average}%`);

    console.log('\nBy Grade:');
    for (const [grade, count] of Object.entries(stats.by_grade)) {
      if (count > 0) {
        console.log(`  ${grade}: ${count}`);
      }
    }

    console.log('\nBy Confidence:');
    for (const [level, count] of Object.entries(stats.by_confidence)) {
      console.log(`  ${level}: ${count}`);
    }
  }

  console.log(`\nLast updated: ${stats.last_updated || 'unknown'}`);
}

async function handleSimilar(args) {
  const cityId = args[0];
  if (!cityId) {
    console.error('Usage: city-score similar <city-id>');
    process.exit(1);
  }

  const limit = parseInt(args[1]) || 5;

  const city = await getCity(cityId);
  if (!city) {
    console.error(`City not found: ${cityId}`);
    process.exit(1);
  }

  const similar = await findSimilarCities(cityId, limit);

  console.log(`\nCities similar to ${city.name}:`);
  console.log('─'.repeat(60));

  for (const c of similar) {
    console.log(`  ${c.name.padEnd(25)} ${c.country.padEnd(15)} Score: ${c.overall_score} (${c.similarity} similar)`);
  }
}

// Helper functions

function printCityTable(cities, options = {}) {
  const header = options.showRank
    ? 'Rank  Name                     Country         Score  Grade  Complete'
    : 'Name                     Country         Score  Grade  Complete';

  console.log(header);
  console.log('─'.repeat(header.length));

  for (const city of cities) {
    let row = '';

    if (options.showRank) {
      row += String(city.rank).padStart(4) + '  ';
    }

    row += (city.name || 'Unknown').substring(0, 23).padEnd(25);
    row += (city.country || city.country_code || '').substring(0, 13).padEnd(16);
    row += String(city.overall_score ?? '-').padStart(5) + '  ';
    row += (city.grade || '-').padEnd(5) + '  ';
    row += String(city.data_completeness ?? '-').padStart(3) + '%';

    if (options.categoryScore && city.category_score !== undefined) {
      row += `  (${options.categoryScore}: ${city.category_score})`;
    }

    console.log(row);
  }
}

function createScoreBar(score, width = 20) {
  const filled = Math.round((score / 100) * width);
  const empty = width - filled;
  return '[' + '█'.repeat(filled) + '░'.repeat(empty) + ']';
}

function formatCategory(category) {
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

function parseOptions(args, schema) {
  const options = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const camelKey = key.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

      if (schema[camelKey] === 'boolean') {
        options[camelKey] = true;
      } else if (i + 1 < args.length && !args[i + 1].startsWith('--')) {
        const value = args[i + 1];
        if (schema[camelKey] === 'number') {
          options[camelKey] = parseInt(value);
        } else {
          options[camelKey] = value;
        }
        i++;
      }
    }
  }

  return options;
}

// Run main
main().catch(error => {
  console.error('Fatal error:', error.message);
  process.exit(1);
});
