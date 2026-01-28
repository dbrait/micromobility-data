# E-Bike Product Database

Comprehensive database of e-bike models with detailed specifications for ebikefacts.com.

## Schema Overview

The product schema (`schema.json`) defines a complete data structure for e-bike products with the following major sections:

### Core Identification
| Field | Description | Required |
|-------|-------------|----------|
| `product_id` | Unique identifier (brand-model-year format) | Yes |
| `brand` | Brand/manufacturer information | Yes |
| `model` | Model name | Yes |
| `model_variant` | Trim level (e.g., "Step-Thru", "ST") | No |
| `year` | Model year | Yes |
| `category` | Primary category | Yes |

### Categories
```
commuter, city, cruiser, cargo, mountain, road, gravel,
folding, fat_tire, hunting, trike, tandem, kids,
speed_pedelec, moped_style, other
```

### Pricing
- MSRP and sale price
- Price tier (budget, mid_range, premium, luxury)
- Price history tracking

### Classification
- US e-bike class (1, 2, 3)
- EU type (epac, speed_pedelec, l1e-a, l1e-b)
- UL 2849 certification status

### Motor Specifications
| Field | Description | Example |
|-------|-------------|---------|
| `type` | mid_drive, rear_hub, front_hub, dual | mid_drive |
| `brand` | Bosch, Shimano, Bafang, etc. | Bosch |
| `model` | Specific motor model | Performance Line CX |
| `nominal_watts` | Continuous power | 250, 500, 750 |
| `peak_watts` | Maximum power | 500, 750, 1000 |
| `torque_nm` | Max torque in Nm | 85 |
| `torque_sensor` | Has torque sensing | true/false |

### Battery Specifications
| Field | Description | Example |
|-------|-------------|---------|
| `capacity_wh` | Capacity in watt-hours | 500, 625, 720 |
| `voltage` | Nominal voltage | 36, 48, 52 |
| `removable` | Can remove for charging | true/false |
| `integrated` | Built into frame | true/false |
| `dual_battery` | Supports second battery | true/false |
| `charge_time_hours` | Time to full charge | 4.5 |

### Range & Speed
- Manufacturer claimed range (min/max)
- Independent tested range
- User-reported average
- Maximum assisted speed (mph and km/h)
- Throttle max speed (if equipped)

### Physical Specifications
- Frame material and style
- Available sizes
- Rider height/weight limits
- Total bike weight
- Dimensions (length, width, wheelbase)
- Folded dimensions (if applicable)

### Components
- **Wheels**: Size, rim material, spokes
- **Tires**: Brand, model, width, type, puncture protection
- **Brakes**: Type (hydraulic/mechanical disc), brand, rotor sizes
- **Drivetrain**: Type, brand, speeds, gearing
- **Suspension**: Front/rear travel, lockout

### Electronics & Connectivity
- **Display**: Type, size, metrics shown
- **Connectivity**: Bluetooth, ANT+, GPS, cellular
- **App**: Companion app features
- **Lights**: Front/rear, integrated, lumens

### Cargo & Accessories
- Rack capacities
- Passenger capability
- Child seat compatibility
- Included accessories

### Ratings & Reviews
- Aggregated scores from multiple sources
- Category breakdowns (value, performance, comfort, etc.)
- Pros and cons summary

### Availability
- Stock status
- Direct purchase URL
- Retailer listings with prices
- Available regions

---

## File Structure

```
data/products/
├── schema.json              # JSON Schema definition
├── README.md                # This file
├── DATA-SOURCES.md          # Legal data sources guide
├── examples/                # Example product entries
│   ├── rad-power-radrunner-3-plus-2024.json
│   └── trek-domane-plus-slr-7-2024.json
├── brands/                  # Brand metadata
│   └── index.json
└── catalog/                 # Full product catalog
    ├── index.json           # Product index
    ├── commuter/            # Products by category
    ├── cargo/
    ├── mountain/
    └── ...
```

---

## Product ID Convention

Format: `{brand-slug}-{model-slug}-{year}`

Examples:
- `rad-power-radrunner-3-plus-2024`
- `trek-domane-plus-slr-7-2024`
- `specialized-turbo-vado-sl-5-0-2024`
- `lectric-xp-3-0-st-2024`

Rules:
- All lowercase
- Hyphens for spaces
- Remove special characters
- Include year as 4 digits

---

## Data Quality Guidelines

### Completeness Score
Each product has a `completeness_score` (0-100) calculated based on populated fields:

| Score | Status |
|-------|--------|
| 90-100 | Complete - Ready for display |
| 70-89 | Good - Minor gaps |
| 50-69 | Partial - Needs enrichment |
| < 50 | Stub - Needs major work |

### Required Fields for Display
Minimum viable product entry requires:
- product_id, brand, model, year, category
- pricing.msrp
- motor.type, motor.nominal_watts
- battery.capacity_wh
- At least one image

### Verification Status
- `verified: true` - Data confirmed from official source
- `verified: false` - Data from secondary sources, needs review

---

## Price Tiers

| Tier | Price Range (USD) | Examples |
|------|-------------------|----------|
| budget | < $1,500 | Lectric XP, Ride1Up Core-5 |
| mid_range | $1,500 - $3,000 | RadRunner, Aventon Aventure |
| premium | $3,000 - $7,000 | Trek Verve+, Specialized Vado |
| luxury | > $7,000 | Trek Domane+ SLR, Specialized Creo |

---

## Motor Types

| Type | Description | Best For |
|------|-------------|----------|
| `mid_drive` | Motor at crankset | Hills, efficiency, natural feel |
| `rear_hub` | Motor in rear wheel | Throttle use, simplicity |
| `front_hub` | Motor in front wheel | Budget bikes, conversions |
| `dual` | Front + rear motors | Maximum power |

---

## US E-Bike Classes

| Class | Max Speed | Throttle | Typical Access |
|-------|-----------|----------|----------------|
| 1 | 20 mph | No | Bike paths, trails |
| 2 | 20 mph | Yes | Bike lanes, roads |
| 3 | 28 mph | No* | Roads, some bike lanes |

*Some Class 3 bikes have throttle limited to 20 mph

---

## API Endpoints (Planned)

```
GET /api/products                    # List all products
GET /api/products/{id}               # Get single product
GET /api/products?category=cargo     # Filter by category
GET /api/products?brand=trek         # Filter by brand
GET /api/products?min_price=1000&max_price=2000
GET /api/products?motor_type=mid_drive
GET /api/brands                      # List all brands
GET /api/compare?ids=product1,product2
```

---

## Contributing

### Adding a New Product

1. Copy an example from `examples/`
2. Fill in all available specifications
3. Set appropriate `completeness_score`
4. Add to category folder in `catalog/`
5. Update `catalog/index.json`

### Data Sources Priority

1. Official manufacturer website (best)
2. Authorized dealer sites
3. Review sites (ElectricBikeReview, etc.)
4. User submissions (needs verification)

### Verification Checklist

- [ ] All specs match official product page
- [ ] Pricing is current
- [ ] Images are from official source
- [ ] Links are working
- [ ] Classification is correct for target market

---

## Changelog

### v1.0.0 (2025-01-27)
- Initial schema design
- Core product fields defined
- Example products: RadRunner 3 Plus, Trek Domane+ SLR 7
