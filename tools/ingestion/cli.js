#!/usr/bin/env node

/**
 * E-Bike Product Data Ingestion CLI
 *
 * Usage:
 *   node cli.js run                    Run full ingestion pipeline
 *   node cli.js run --source manual    Run only manual imports
 *   node cli.js run --source manufacturers
 *   node cli.js validate <file>        Validate a product JSON file
 *   node cli.js transform <file>       Transform and show result
 *   node cli.js stats                  Show database statistics
 *   node cli.js export <format>        Export catalog (json, csv)
 */

const fs = require('fs');
const path = require('path');
const IngestionPipeline = require('./pipeline');
const Validator = require('./validator');
const Transformer = require('./transformer');
const config = require('./config');

// Colors for terminal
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
  if (process.stdout.isTTY) {
    return `${colors[colorName]}${text}${colors.reset}`;
  }
  return text;
}

function printHelp() {
  console.log(`
${color('E-Bike Product Data Ingestion Pipeline', 'bright')}

${color('Usage:', 'yellow')}
  node cli.js <command> [options]

${color('Commands:', 'yellow')}
  run                     Run the ingestion pipeline
  validate <file>         Validate a product JSON file
  transform <file>        Transform raw data and show result
  stats                   Show database statistics
  export <format>         Export catalog (json, csv)
  help                    Show this help message

${color('Run Options:', 'yellow')}
  --source <name>         Only run specific source:
                          manual, manufacturers, 99spokes, affiliate, amazon
  --dry-run               Don't save results, just show what would happen

${color('Examples:', 'yellow')}
  node cli.js run
  node cli.js run --source manual
  node cli.js run --source manufacturers
  node cli.js validate ./imports/bikes.json
  node cli.js stats
  node cli.js export csv > catalog.csv

${color('Environment Variables:', 'yellow')}
  SPOKES_API_KEY          99 Spokes API key
  AMAZON_ACCESS_KEY       Amazon PA-API access key
  AMAZON_SECRET_KEY       Amazon PA-API secret key
  AMAZON_PARTNER_ID       Amazon Associates partner ID
  AVANTLINK_FEED_URL      AvantLink product feed URL
  SHAREASALE_FEED_URL     ShareASale product feed URL
  FLEXOFFERS_FEED_URL     FlexOffers product feed URL

${color('Manual Import:', 'yellow')}
  Place JSON or CSV files in: tools/ingestion/imports/
  Files will be automatically processed on next run.

  CSV format should have headers matching schema fields:
    brand,model,year,category,price,motor_type,motor_watts,battery_wh,...

  JSON format should match the product schema or be an array of products.
`);
}

async function runPipeline(options) {
  console.log(color('\n=== E-Bike Product Ingestion Pipeline ===\n', 'bright'));

  const pipeline = new IngestionPipeline();

  if (options.dryRun) {
    console.log(color('DRY RUN - No data will be saved\n', 'yellow'));
    // Override store methods
    pipeline._storeProducts = async () => console.log('  [DRY RUN] Would store products');
    pipeline._updateIndex = async () => console.log('  [DRY RUN] Would update index');
  }

  const stats = await pipeline.run(options.source);

  return stats;
}

async function validateFile(filePath) {
  console.log(color(`\nValidating: ${filePath}\n`, 'bright'));

  if (!fs.existsSync(filePath)) {
    console.error(color(`File not found: ${filePath}`, 'red'));
    process.exit(1);
  }

  const validator = new Validator(config);
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const products = Array.isArray(data) ? data : [data];

  let validCount = 0;
  let invalidCount = 0;

  for (const product of products) {
    const result = validator.validate(product);
    const id = product.product_id || product.model || 'Unknown';

    if (result.valid) {
      console.log(color(`✓ ${id}`, 'green'), `(score: ${result.completenessScore})`);
      validCount++;
    } else {
      console.log(color(`✗ ${id}`, 'red'));
      for (const error of result.errors) {
        console.log(color(`    - ${error}`, 'red'));
      }
      invalidCount++;
    }

    if (result.warnings.length > 0) {
      for (const warning of result.warnings) {
        console.log(color(`    ⚠ ${warning}`, 'yellow'));
      }
    }
  }

  console.log(`\n${color('Summary:', 'bright')} ${validCount} valid, ${invalidCount} invalid`);
}

async function transformFile(filePath) {
  console.log(color(`\nTransforming: ${filePath}\n`, 'bright'));

  if (!fs.existsSync(filePath)) {
    console.error(color(`File not found: ${filePath}`, 'red'));
    process.exit(1);
  }

  const transformer = new Transformer(config);
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

  const result = transformer.transform(data, 'manual');
  console.log(JSON.stringify(result, null, 2));
}

function showStats() {
  console.log(color('\n=== Database Statistics ===\n', 'bright'));

  const indexPath = path.resolve(__dirname, config.paths.indexFile);

  if (!fs.existsSync(indexPath)) {
    console.log('No product database found. Run ingestion first.');
    return;
  }

  const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const stats = index.statistics;

  console.log(`Total Products:  ${color(stats.total_products.toString(), 'cyan')}`);
  console.log(`Total Brands:    ${color(stats.total_brands.toString(), 'cyan')}`);
  console.log(`Last Updated:    ${index.last_updated}`);
  console.log('');

  console.log(color('By Category:', 'yellow'));
  for (const [cat, count] of Object.entries(stats.by_category).sort((a, b) => b[1] - a[1])) {
    if (count > 0) {
      console.log(`  ${cat.padEnd(15)} ${count}`);
    }
  }

  console.log('');
  console.log(color('By Price Tier:', 'yellow'));
  for (const [tier, count] of Object.entries(stats.by_price_tier)) {
    if (count > 0) {
      console.log(`  ${tier.padEnd(15)} ${count}`);
    }
  }

  console.log('');
  console.log(color('By Motor Type:', 'yellow'));
  for (const [type, count] of Object.entries(stats.by_motor_type)) {
    if (count > 0) {
      console.log(`  ${type.padEnd(15)} ${count}`);
    }
  }

  console.log('');
  console.log(color('Price Range:', 'yellow'));
  console.log(`  Min:     $${stats.price_range.min_usd.toLocaleString()}`);
  console.log(`  Max:     $${stats.price_range.max_usd.toLocaleString()}`);
  console.log(`  Average: $${stats.price_range.average_usd.toLocaleString()}`);

  console.log('');
  console.log(color('Top Brands:', 'yellow'));
  for (const brand of index.brands.slice(0, 10)) {
    console.log(`  ${brand.name.padEnd(25)} ${brand.product_count} products`);
  }
}

function exportCatalog(format) {
  const indexPath = path.resolve(__dirname, config.paths.indexFile);

  if (!fs.existsSync(indexPath)) {
    console.error('No product database found. Run ingestion first.');
    process.exit(1);
  }

  const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));

  if (format === 'json') {
    // Export full products
    const catalogDir = path.resolve(__dirname, config.paths.catalogDir);
    const products = [];

    for (const entry of index.products) {
      const productPath = path.resolve(__dirname, config.paths.dataDir, entry.file);
      if (fs.existsSync(productPath)) {
        products.push(JSON.parse(fs.readFileSync(productPath, 'utf8')));
      }
    }

    console.log(JSON.stringify(products, null, 2));

  } else if (format === 'csv') {
    // Export summary CSV
    const headers = [
      'product_id', 'brand', 'model', 'year', 'category', 'msrp',
      'class', 'motor_type', 'motor_watts', 'battery_wh', 'weight_lbs', 'rating'
    ];

    console.log(headers.join(','));

    for (const product of index.products) {
      const row = headers.map(h => {
        const value = product[h];
        if (value === null || value === undefined) return '';
        if (typeof value === 'string' && value.includes(',')) return `"${value}"`;
        return value;
      });
      console.log(row.join(','));
    }

  } else {
    console.error(`Unknown format: ${format}. Use 'json' or 'csv'`);
    process.exit(1);
  }
}

// Parse command line arguments
const args = process.argv.slice(2);
const command = args[0];

// Parse options
const options = {
  source: null,
  dryRun: false
};

for (let i = 1; i < args.length; i++) {
  if (args[i] === '--source' && args[i + 1]) {
    options.source = args[i + 1];
    i++;
  } else if (args[i] === '--dry-run') {
    options.dryRun = true;
  }
}

// Execute command
switch (command) {
  case 'run':
    runPipeline(options).catch(err => {
      console.error(color(`\nError: ${err.message}`, 'red'));
      process.exit(1);
    });
    break;

  case 'validate':
    if (!args[1] || args[1].startsWith('--')) {
      console.error('Please provide a file path to validate');
      process.exit(1);
    }
    validateFile(args[1]);
    break;

  case 'transform':
    if (!args[1] || args[1].startsWith('--')) {
      console.error('Please provide a file path to transform');
      process.exit(1);
    }
    transformFile(args[1]);
    break;

  case 'stats':
    showStats();
    break;

  case 'export':
    if (!args[1]) {
      console.error('Please specify format: json or csv');
      process.exit(1);
    }
    exportCatalog(args[1]);
    break;

  case 'help':
  case '--help':
  case '-h':
  case undefined:
    printHelp();
    break;

  default:
    console.error(`Unknown command: ${command}`);
    printHelp();
    process.exit(1);
}
