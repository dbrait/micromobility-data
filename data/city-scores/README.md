# City E-Bike Friendliness Scores

A comprehensive scoring system that rates cities globally on how suitable they are for e-bike ownership and use. The score aggregates multiple factors into a 0-100 composite score with category breakdowns and data completeness tracking.

## Quick Start

```bash
# Search for a city
node tools/city-score/cli.js search "amsterdam"

# Get detailed city score
node tools/city-score/cli.js get nl-amsterdam

# Compare two cities
node tools/city-score/cli.js compare us-ca-san-francisco nl-amsterdam

# View top 10 cities
node tools/city-score/cli.js top 10

# View rankings by category
node tools/city-score/cli.js top 10 infrastructure
```

## Scoring Methodology

### Score Categories (7 dimensions, weighted to 100%)

| Category | Weight | Description |
|----------|--------|-------------|
| **Infrastructure** | 25% | Bike lanes, paths, parking, charging stations |
| **Safety** | 20% | Accident rates, traffic calming, perceived safety |
| **Regulatory** | 15% | E-bike legal status, where allowed, restrictions |
| **Geography** | 10% | Hilliness (e-bikes excel here), city layout, distances |
| **Weather** | 10% | Rideable days per year, precipitation, temperature |
| **Culture** | 10% | Mode share, bike shops per capita, community |
| **Cost & Practicality** | 10% | Parking costs, gas prices, theft rates, storage |

### Grade Scale

| Score | Grade | Description |
|-------|-------|-------------|
| 90-100 | A+ | Exceptional |
| 80-89 | A | Excellent |
| 70-79 | B | Good |
| 60-69 | C+ | Above Average |
| 50-59 | C | Average |
| 40-49 | D | Below Average |
| 0-39 | F | Poor |

### Data Completeness

Scores are calculated only from available data:
- `data_completeness`: 0-100% indicating how much data we have
- `confidence`: "high" (>80%), "medium" (50-80%), "low" (<50%)
- Missing factors are excluded and weights redistributed

## Data Sources

### Automated Ingestion
- **GeoNames** - City metadata (population, coordinates, country)
- **Open-Meteo** - Historical weather and climate data
- **OpenStreetMap** - Bike infrastructure (lanes, parking, shops)
- **Internal DB** - E-bike regulation data

### Manual Data (where available)
- Safety statistics from national transport agencies
- Mode share from census/surveys
- Cost data from Numbeo and local sources

## File Structure

```
data/city-scores/
├── schema.json              # JSON Schema for validation
├── index.json               # Master index with rankings
├── scoring-methodology.json # Weights and factor definitions
├── README.md                # This file
└── cities/
    ├── us/
    │   ├── san-francisco.json
    │   ├── new-york.json
    │   └── ...
    ├── nl/
    │   └── amsterdam.json
    └── ...

tools/city-score/
├── calculator.js            # Score calculation logic
├── lookup.js                # Query and comparison functions
├── cli.js                   # Command-line interface
└── ingestion/
    ├── pipeline.js          # Data collection orchestration
    ├── transformer.js       # Data normalization
    └── adapters/
        ├── geonames.js      # City metadata
        ├── open-meteo.js    # Weather data
        ├── openstreetmap.js # Infrastructure data
        └── regulations.js   # Regulation data
```

## CLI Reference

### Commands

```bash
# Get a city by ID
city-score get <city-id>

# Search cities by name
city-score search <query>

# List cities in a country
city-score country <country-code>

# Compare two cities
city-score compare <city-id-1> <city-id-2>

# Show rankings
city-score rank [options]
  --limit <n>           Limit results
  --country <code>      Filter by country
  --category <name>     Sort by category score
  --grade <grade>       Filter by grade
  --min-score <n>       Minimum overall score
  --min-completeness <n> Minimum data completeness

# Show top N cities
city-score top <n> [category]

# List cities by grade
city-score grade <grade>

# Show dataset statistics
city-score stats

# Find similar cities
city-score similar <city-id> [limit]
```

### Examples

```bash
# Top 5 cities for infrastructure
node tools/city-score/cli.js top 5 infrastructure

# US cities ranked by weather
node tools/city-score/cli.js rank --country US --category weather

# All A-grade cities
node tools/city-score/cli.js grade A

# Cities similar to Amsterdam
node tools/city-score/cli.js similar nl-amsterdam
```

## Running the Pipeline

### Process a single city

```bash
node tools/city-score/ingestion/pipeline.js --city "San Francisco" --country US
```

### Process all seed cities

```bash
# Full pipeline (30 cities)
node tools/city-score/ingestion/pipeline.js --seed

# Limited run (5 cities)
node tools/city-score/ingestion/pipeline.js --seed --limit 5
```

### Update index only

```bash
node tools/city-score/ingestion/pipeline.js --update-index
```

## API Usage

### JavaScript API

```javascript
import { getCity, searchCities, compareCities, rankCities } from './tools/city-score/lookup.js';

// Get a city
const sf = await getCity('us-ca-san-francisco');
console.log(sf.overall_score, sf.grade);

// Search
const results = await searchCities('paris');

// Compare
const comparison = await compareCities('us-ca-san-francisco', 'nl-amsterdam');

// Rankings
const top10 = await rankCities({ limit: 10 });
const usTop = await rankCities({ limit: 10, country: 'US' });
const byInfra = await rankCities({ limit: 10, sortByCategory: 'infrastructure' });
```

### Score Calculation

```javascript
import { calculateCityScore, loadMethodology } from './tools/city-score/calculator.js';

// Calculate scores for raw city data
const scored = await calculateCityScore({
  city_id: 'us-ca-san-francisco',
  name: 'San Francisco',
  country_code: 'US',
  country: 'United States',
  coordinates: { lat: 37.7749, lng: -122.4194 },
  population: 874961,
  category_scores: {
    infrastructure: {
      factors: {
        bike_lane_km: 450,
        protected_lanes_pct: 35,
        // ...
      }
    },
    // ... other categories
  }
});

console.log(scored.overall_score); // e.g., 72
console.log(scored.grade);         // e.g., "B"
```

## Contributing Data

### Adding a new city manually

1. Create a JSON file in `data/city-scores/cities/<country-code>/`
2. Follow the schema in `schema.json`
3. Run `node tools/city-score/ingestion/pipeline.js --update-index`

### Improving data quality

- Add missing factor values to existing city files
- Update outdated information
- Add sources for manual data

## Schema

See `schema.json` for the complete JSON Schema. Key fields:

```json
{
  "city_id": "us-ca-san-francisco",
  "name": "San Francisco",
  "country_code": "US",
  "country": "United States",
  "overall_score": 72,
  "grade": "B",
  "data_completeness": 65,
  "confidence": "medium",
  "category_scores": {
    "infrastructure": { "score": 78, "completeness": 85, "factors": {...} },
    "safety": { "score": 65, "completeness": 50, "factors": {...} },
    ...
  },
  "highlights": ["Strong infrastructure (78/100)"],
  "challenges": ["Safety needs improvement (65/100)"],
  "metadata": {
    "created_at": "2026-01-28T00:00:00Z",
    "updated_at": "2026-01-28T00:00:00Z",
    "sources": [...]
  }
}
```

## License

This data is provided under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). You are free to share and adapt the data with attribution.
