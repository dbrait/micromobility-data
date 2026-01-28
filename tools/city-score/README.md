# City E-Bike Score Tools

Tools for calculating, ingesting, and querying city e-bike friendliness scores.

## Overview

This package provides:
- **Score calculator** - Calculates weighted scores from raw factor data
- **Data ingestion pipeline** - Fetches data from external APIs
- **Lookup functions** - Query, search, and compare city scores
- **CLI** - Command-line interface for all operations

## Installation

```bash
# From the project root
cd tools/city-score

# No additional dependencies needed (uses built-in fetch)
```

## Quick Usage

### CLI

```bash
# View a city's score
node cli.js get us-ca-san-francisco

# Search for cities
node cli.js search portland

# Compare two cities
node cli.js compare nl-amsterdam dk-copenhagen

# View top 10 cities
node cli.js top 10

# Run the data pipeline
node ingestion/pipeline.js --city "Berlin" --country DE
```

### JavaScript API

```javascript
import { getCity, compareCities, rankCities } from './lookup.js';
import { calculateCityScore } from './calculator.js';

// Get a city
const city = await getCity('nl-amsterdam');

// Compare cities
const comparison = await compareCities('nl-amsterdam', 'us-ca-san-francisco');

// Get rankings
const top10 = await rankCities({ limit: 10 });
```

## Module Reference

### calculator.js

Core scoring logic.

```javascript
import {
  calculateCityScore,      // Full city score calculation
  calculateCategoryScore,  // Single category score
  calculateFactorScore,    // Single factor score
  assignGrade,             // Score to grade conversion
  loadMethodology          // Load scoring weights
} from './calculator.js';
```

### lookup.js

Query functions.

```javascript
import {
  getCity,            // Get city by ID
  searchCities,       // Text search
  getCitiesByCountry, // Filter by country
  compareCities,      // Side-by-side comparison
  rankCities,         // Sorted rankings
  getTopCities,       // Top N cities
  getCitiesByGrade,   // Filter by grade
  getStatistics,      // Dataset stats
  findSimilarCities   // Find similar profiles
} from './lookup.js';
```

### ingestion/pipeline.js

Data ingestion.

```javascript
import {
  processCity,      // Process single city
  processCities,    // Batch processing
  saveCityRecord,   // Save to file
  updateIndex,      // Rebuild index
  getSeedCities,    // Get predefined cities
  runSeedPipeline   // Full seed pipeline
} from './ingestion/pipeline.js';
```

### Adapters

Individual data source adapters:

```javascript
// City metadata
import { searchCity } from './ingestion/adapters/geonames.js';

// Weather data
import { fetchClimateData } from './ingestion/adapters/open-meteo.js';

// Infrastructure data
import { fetchBikeInfrastructure } from './ingestion/adapters/openstreetmap.js';

// Regulation data
import { getRegulationFactors } from './ingestion/adapters/regulations.js';
```

## Scoring Categories

| Category | Weight | Key Factors |
|----------|--------|-------------|
| Infrastructure | 25% | Bike lanes, parking, charging, bike share |
| Safety | 20% | Fatality rate, injuries, traffic calming |
| Regulatory | 15% | Legal status, access rights, clarity |
| Geography | 10% | Hilliness, compactness, density |
| Weather | 10% | Rideable days, precipitation, extremes |
| Culture | 10% | Mode share, bike shops, advocacy |
| Cost & Practicality | 10% | Parking costs, theft rate, incentives |

## Data Sources

### GeoNames (geonames.js)
- City coordinates, population
- Country and state/province info
- Free API, 2000 credits/hour

### Open-Meteo (open-meteo.js)
- Historical weather data
- Climate averages
- Free, no API key needed

### OpenStreetMap (openstreetmap.js)
- Bike lanes and paths
- Bike parking locations
- Bike shops and rentals
- Uses Overpass API (rate limit: 1 req/sec)

### Internal Regulations (regulations.js)
- Links to `data/regulations/` database
- E-bike legal status by jurisdiction
- Access rights and restrictions

## Pipeline Flow

```
1. GeoNames → City metadata (name, population, coordinates)
                    ↓
2. Open-Meteo → Weather/climate data
                    ↓
3. OpenStreetMap → Infrastructure data (bike lanes, parking)
                    ↓
4. Regulations DB → Regulatory factors
                    ↓
5. Transformer → Normalize to schema
                    ↓
6. Calculator → Calculate scores
                    ↓
7. Save → Write city file, update index
```

## Rate Limiting

The pipeline includes built-in delays to respect API rate limits:
- GeoNames: 100ms between requests
- Open-Meteo: 200ms between requests
- OpenStreetMap: 2000ms between requests
- Between cities: 3000ms

## Error Handling

- Failed API calls return partial data with error messages
- Pipeline continues processing other cities on errors
- Errors are logged with city name and reason
- Validation warnings for malformed data

## Testing

```bash
# Test a single city
node ingestion/pipeline.js --city "Amsterdam" --country NL

# Test with limited seed cities
node ingestion/pipeline.js --seed --limit 3

# Check CLI commands
node cli.js stats
node cli.js search test
```

## Environment Variables

- `GEONAMES_USERNAME` - GeoNames API username (optional, defaults to 'demo')

## Extending

### Adding a new data source

1. Create an adapter in `ingestion/adapters/`
2. Export a fetch function that returns `{ factors, completeness, source }`
3. Import and call from `pipeline.js`
4. Add factors to `transformer.js`

### Adding new scoring factors

1. Add factor definition to `scoring-methodology.json`
2. Add field to `schema.json`
3. Update relevant adapter to fetch the data
4. Recalculate existing cities with `--update-index`
