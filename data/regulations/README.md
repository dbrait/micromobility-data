# E-Bike Regulations Database

This database contains e-bike laws and regulations for jurisdictions worldwide.

## Structure

```
regulations/
├── schema.json          # JSON Schema defining the data structure
├── us-states.json       # US state-level regulations
├── international.json   # Countries and provinces outside US
└── README.md           # This file
```

## Data Coverage

### United States
- Federal definition
- California, New York, Texas, Colorado, Florida (initial set)
- More states to be added

### International
- European Union (framework)
- Germany
- Netherlands
- United Kingdom
- Canada (federal + Ontario, British Columbia)
- Australia

## Schema Overview

Each jurisdiction record includes:

| Field | Description |
|-------|-------------|
| `jurisdiction_id` | Unique ID (e.g., `us-ca`, `de`, `ca-on`) |
| `jurisdiction_type` | `country`, `state`, `province`, or `city` |
| `classification_system` | How e-bikes are categorized (US 3-class, EU EPAC, etc.) |
| `where_allowed` | Where each class can legally ride |
| `helmet_requirements` | Helmet laws by age/class |
| `age_requirements` | Minimum ages to operate |
| `licensing_registration` | License, registration, insurance requirements |
| `equipment_requirements` | Lights, reflectors, bells, etc. |
| `special_rules` | Cargo e-bikes, conversion kits, speed pedelecs |
| `sources` | Citations to official legal sources |

## Classification Systems

### US Three-Class System
Most US states use this system:
- **Class 1**: Pedal-assist only, max 20 mph
- **Class 2**: Throttle allowed, max 20 mph
- **Class 3**: Pedal-assist only, max 28 mph

### EU EPAC System
- **EPAC/Pedelec**: 250W, 25 km/h, pedal-assist only (treated as bicycle)
- **Speed Pedelec (L1e-B)**: Up to 45 km/h (treated as moped)

## Contributing

To add or update jurisdiction data:

1. Follow the schema in `schema.json`
2. Include official sources with URLs
3. Note the `last_updated` date
4. Flag any `pending_changes` for upcoming law changes

## Disclaimer

This database is for informational purposes only. Laws change frequently. Always verify current regulations with official government sources before riding.
