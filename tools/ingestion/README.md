# E-Bike Product Data Ingestion Pipeline

Automated system for collecting, transforming, validating, and storing e-bike product data from multiple sources.

## Quick Start

```bash
cd tools/ingestion

# Run the full pipeline
node cli.js run

# Run only manual imports
node cli.js run --source manual

# Validate a product file
node cli.js validate ./imports/my-bikes.json

# Show database statistics
node cli.js stats

# Export catalog
node cli.js export csv > catalog.csv
```

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     INGESTION PIPELINE                          │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐       │
│  │  Manual  │  │   Mfr    │  │ 99Spokes │  │ Affiliate│       │
│  │  Import  │  │ Scraper  │  │   API    │  │  Feeds   │       │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘       │
│       │             │             │             │              │
│       └─────────────┴──────┬──────┴─────────────┘              │
│                            ▼                                    │
│                    ┌──────────────┐                            │
│                    │  Transformer │                            │
│                    │  (normalize) │                            │
│                    └──────┬───────┘                            │
│                           ▼                                    │
│                    ┌──────────────┐                            │
│                    │   Validator  │                            │
│                    │   (schema)   │                            │
│                    └──────┬───────┘                            │
│                           ▼                                    │
│                    ┌──────────────┐                            │
│                    │ Deduplicator │                            │
│                    └──────┬───────┘                            │
│                           ▼                                    │
│              ┌────────────────────────┐                        │
│              │     Product Catalog    │                        │
│              │  (data/products/...)   │                        │
│              └────────────────────────┘                        │
└─────────────────────────────────────────────────────────────────┘
```

## Data Sources

### 1. Manual Import (Default: Enabled)

Place CSV or JSON files in `./imports/` directory.

**CSV Format:**
```csv
brand,model,year,category,price,motor_type,motor_watts,battery_wh,...
Rad Power Bikes,RadRunner 3 Plus,2024,moped_style,1999,rear_hub,750,672,...
```

**JSON Format:**
```json
{
  "brand": "Rad Power Bikes",
  "model": "RadRunner 3 Plus",
  "year": 2024,
  "category": "moped_style",
  "price": 1999,
  "motor_type": "rear_hub",
  "motor_watts": 750,
  "battery_wh": 672
}
```

### 2. Manufacturer Scraping (Default: Enabled)

Respectfully scrapes product data from manufacturer websites.

**Configured Sites:**
- Rad Power Bikes
- Lectric eBikes
- Aventon

**Features:**
- Respects robots.txt
- Rate limited (1 request per 5 seconds)
- Proper User-Agent identification

### 3. BikeBook.io (Free, Open Source)

Open source bicycle database with ~11,000+ bikes. E-bike coverage is growing.

```bash
# No signup required - just enable and run
node cli.js run --source bikebook
```

**Data Available:**
- Frame material, wheel size, weight
- Full component specs (fork, brakes, drivetrain, etc.)
- MSRP pricing
- Limited e-bike specific data (motor/battery)

**Brands with E-Bikes:**
Trek, Specialized, Giant, Cannondale, Scott, Bulls, Gazelle, Riese & Muller, and more.

### 4. AvantLink Affiliate API (Free with Signup)

Best free source for product data from major e-bike brands.

**Setup:**
1. Sign up as affiliate at https://www.avantlink.com
2. Join e-bike merchant programs (Rad Power Bikes, Aventon, Trek, etc.)
3. Get your affiliate_id and website_id from dashboard
4. Set environment variables and run:

```bash
export AVANTLINK_AFFILIATE_ID=your_affiliate_id
export AVANTLINK_WEBSITE_ID=your_website_id
node cli.js run --source avantlink
```

**Available Brands on AvantLink:**
- Rad Power Bikes
- Aventon
- Trek Bicycle
- Diamondback
- And many more...

### 4. 99 Spokes API (Requires Paid Subscription)

Most comprehensive spec data (if you have budget).

```bash
export SPOKES_API_KEY=your_api_key
node cli.js run --source 99spokes
```

### 5. Other Affiliate Feeds (Requires Signup)

Product feeds from affiliate networks.

```bash
export AVANTLINK_FEED_URL=https://...
export FLEXOFFERS_FEED_URL=https://...
node cli.js run --source affiliate
```

### 5. Amazon PA-API (Requires Signup)

```bash
export AMAZON_ACCESS_KEY=...
export AMAZON_SECRET_KEY=...
export AMAZON_PARTNER_ID=...
node cli.js run --source amazon
```

## CLI Commands

### `run` - Execute Pipeline

```bash
# Full pipeline (all enabled sources)
node cli.js run

# Specific source only
node cli.js run --source manual
node cli.js run --source manufacturers
node cli.js run --source 99spokes
node cli.js run --source affiliate

# Dry run (no saving)
node cli.js run --dry-run
```

### `validate` - Check Product Data

```bash
node cli.js validate ./imports/my-bikes.json
node cli.js validate ../../data/products/examples/rad-power-radrunner-3-plus-2024.json
```

### `transform` - Preview Transformation

```bash
node cli.js transform ./raw-data.json
```

### `stats` - Database Statistics

```bash
node cli.js stats
```

Output:
```
Total Products:  42
Total Brands:    12
Last Updated:    2025-01-27

By Category:
  commuter        15
  cargo           8
  mountain        7
  ...

By Price Tier:
  budget          10
  mid_range       20
  premium         8
  luxury          4
```

### `export` - Export Catalog

```bash
# Export as JSON
node cli.js export json > catalog.json

# Export as CSV
node cli.js export csv > catalog.csv
```

## Configuration

Edit `config.js` to customize:

```javascript
module.exports = {
  // Rate limiting
  rateLimits: {
    default: 1,       // 1 req/sec
    gentle: 0.2       // 1 req/5sec
  },

  // Enable/disable sources
  sources: {
    manufacturers: { enabled: true },
    '99spokes': { enabled: false },
    affiliateFeeds: { enabled: false }
  },

  // Validation settings
  validation: {
    strict: false,
    minCompletenessScore: 30
  },

  // Deduplication
  deduplication: {
    strategy: 'keep_most_complete'  // or 'keep_newest', 'merge'
  }
};
```

## File Structure

```
tools/ingestion/
├── cli.js                 # Command-line interface
├── pipeline.js            # Main orchestration
├── transformer.js         # Data normalization
├── validator.js           # Schema validation
├── config.js              # Configuration
├── README.md              # This file
├── imports/               # Manual import files
│   └── sample-import.csv
├── adapters/              # Source-specific adapters
│   └── manufacturer-scraper.js
├── .cache/                # Cached responses
└── logs/                  # Pipeline logs
```

## Output

Products are stored in:
```
data/products/
├── index.json             # Master index
├── catalog/
│   ├── commuter/
│   │   ├── index.json
│   │   ├── product-1.json
│   │   └── product-2.json
│   ├── cargo/
│   ├── mountain/
│   └── ...
```

## Completeness Scoring

Each product receives a completeness score (0-100) based on populated fields:

| Score | Status |
|-------|--------|
| 90-100 | Complete - all key specs |
| 70-89 | Good - minor gaps |
| 50-69 | Partial - needs enrichment |
| < 50 | Stub - needs work |

**Weighted Fields:**
- Core identity (25%): product_id, brand, model, year, category
- Pricing (10%): msrp, price_tier
- Motor (15%): type, brand, watts, torque
- Battery (12%): capacity, voltage, removable
- Range/Speed (8%): range, top speed
- Frame/Weight (10%): material, style, weight
- Components (8%): wheels, brakes, drivetrain
- Media (5%): images
- Availability (2%): purchase URL

## Adding New Sources

1. Create adapter in `adapters/` directory
2. Add configuration in `config.js`
3. Add fetch method in `pipeline.js`
4. Add transform method in `transformer.js`

Example adapter:
```javascript
class MySourceAdapter {
  async fetch() {
    // Return array of raw product objects
    return [
      { name: 'Product 1', price: 1999, ... },
      { name: 'Product 2', price: 2499, ... }
    ];
  }
}
module.exports = MySourceAdapter;
```

## Troubleshooting

**"No products found"**
- Check if source is enabled in config
- Verify API keys are set
- Check network connectivity

**"Validation failed"**
- Run with `--dry-run` to see errors
- Use `validate` command on individual files
- Check required fields in config

**"Rate limited"**
- Increase delay in config.rateLimits
- Run sources separately with delays

## Legal Notes

This tool is designed for legal data collection:
- Respects robots.txt directives
- Uses proper rate limiting
- Identifies itself with User-Agent
- Only accesses public data

Always verify you have permission to use data from each source.
