1# ebikefacts.com - Data Resources & Tools Plan

## Overview

This document outlines planned datasets and tools for ebikefacts.com to serve electric bike enthusiasts, researchers, city planners, and potential buyers with comprehensive micromobility information.

---

## Datasets

### 1. Regulatory Database (Priority: High)

Comprehensive e-bike laws and regulations by jurisdiction.

**Data points:**
- E-bike classification system (Class 1/2/3, EU categories, or custom)
- Maximum motor wattage allowed
- Maximum assisted speed limits
- Throttle regulations (allowed/prohibited)
- Where riding is permitted (bike lanes, roads, trails, sidewalks, multi-use paths)
- Helmet requirements (age-based or universal)
- Age restrictions for riders
- Licensing/registration requirements
- Insurance requirements
- Cargo e-bike specific rules
- E-bike conversion kit regulations

**Jurisdictions to cover:**
- Countries (national-level laws)
- US states
- Canadian provinces
- Major cities with local ordinances
- EU member states

---

### 2. Infrastructure Database

City-level cycling and e-bike infrastructure data.

**Data points:**
- Total bike lane miles/kilometers
- Protected vs unprotected bike lanes
- Bike parking facilities (quantity, security level)
- Public charging stations for e-bikes
- Bike share program coverage
- E-bike specific share programs
- Repair stations and bike shops per capita
- Secure parking/storage locations

**Sources:**
- City transportation departments
- OpenStreetMap
- Bike share company APIs
- Manual research

---

### 3. Market & Adoption Data

Sales, market trends, and adoption statistics.

**Data points:**
- Annual e-bike sales by country/region
- Market share by manufacturer
- Average selling prices by category
- Import/export volumes
- Year-over-year growth rates
- Projected market size

**Categories:**
- Commuter/city e-bikes
- Mountain e-bikes (eMTB)
- Cargo e-bikes
- Folding e-bikes
- Speed pedelecs
- E-bike conversion kits

---

### 4. Safety & Usage Statistics

Ridership and safety data.

**Data points:**
- E-bike involved accidents/injuries (annual)
- Fatalities
- Accident rates per miles traveled (where available)
- Ridership counts/surveys
- Mode shift statistics (car trips replaced)
- Average trip distances
- Commute mode share percentages

**Sources:**
- National transportation safety boards
- City traffic departments
- Academic studies
- Insurance company data

---

### 5. E-Bike Product Database

Comprehensive database of e-bike models and specifications.

**Data points:**
- Brand and model name
- Category (commuter, cargo, mountain, folding, etc.)
- MSRP and street price
- Motor type (hub, mid-drive) and brand
- Motor wattage (nominal and peak)
- Battery capacity (Wh)
- Claimed range
- Top assisted speed
- Weight
- Frame materials
- Brake type
- Drivetrain/gearing
- Display/connectivity features
- Warranty terms
- User ratings/reviews aggregate

---

### 6. Environmental Impact Data

Data for calculating and comparing environmental benefits.

**Data points:**
- E-bike lifecycle emissions (manufacturing, use, disposal)
- Emissions per mile vs other modes
- Energy consumption per mile
- Battery production impact
- Battery recycling rates
- Grid carbon intensity by region (for charging impact)

---

## Tools

### 1. City E-Bike Friendliness Score

**Purpose:** Rate and rank cities on how suitable they are for e-bike ownership and use.

**Scoring factors:**
- Bike infrastructure quality and coverage
- Regulatory friendliness
- Terrain (hilliness - where e-bikes shine)
- Climate/weather patterns
- Theft rates
- Cost of alternatives (parking, gas, transit)
- Air quality
- Population density

**Output:**
- Overall score (0-100)
- Category breakdowns
- Comparison to similar cities
- Trend over time

---

### 2. E-Bike Comparison Tool

**Purpose:** Help buyers find and compare e-bikes matching their needs.

**Features:**
- Filter by category, price range, range, weight
- Side-by-side spec comparison (up to 4 bikes)
- "Best for" recommendations (commuting, hills, cargo, etc.)
- Price history tracking
- Availability by region
- Similar alternatives suggestions

---

### 3. Cost Savings Calculator

**Purpose:** Calculate total cost of ownership and savings vs alternatives.

**Inputs:**
- Current commute distance and frequency
- Current mode (car, transit, rideshare)
- Local gas prices, parking costs, transit fares
- E-bike purchase price
- Estimated maintenance costs
- Electricity costs

**Outputs:**
- Monthly/annual cost comparison
- Break-even timeline
- 5-year total cost of ownership
- Additional benefits (health, time)

---

### 4. Range Estimator

**Purpose:** Provide realistic range estimates based on real-world factors.

**Inputs:**
- Battery capacity (Wh)
- Motor efficiency rating
- Rider + cargo weight
- Terrain profile (flat, hilly, mountainous)
- Average assist level used
- Weather conditions (temperature, wind)
- Tire type

**Output:**
- Estimated range (conservative, typical, optimal)
- Tips to extend range
- Comparison to manufacturer claims

---

### 5. Regulation Lookup Tool

**Purpose:** Instantly answer "Can I ride my e-bike here? What are the rules?"

**Inputs:**
- Location (city, state, country)
- E-bike class or specs

**Outputs:**
- Legal status
- Where you can ride
- Speed limits
- Helmet requirements
- Any registration needed
- Recent or pending law changes
- Links to official sources

---

### 6. Carbon Impact Calculator

**Purpose:** Quantify environmental benefits of e-bike use.

**Inputs:**
- Miles/km ridden per week
- Trips replaced (car, bus, etc.)
- Local grid carbon intensity
- E-bike specs

**Outputs:**
- CO2 saved per month/year
- Equivalents (trees planted, gallons of gas)
- Comparison to other modes
- Cumulative impact over time

---

## Data Architecture Notes

### File Formats
- Primary data: JSON for programmatic access
- Human-readable: Markdown summaries
- API: REST endpoints for tool integrations

### Update Frequency
- Regulations: Quarterly review, immediate updates for major changes
- Market data: Annual
- Infrastructure: Annual or when major changes occur
- Product database: Ongoing as new models release

### Data Quality
- Source citations required for all data points
- Last verified date tracked
- Confidence level indicators where data is estimated
- Community contribution/correction system planned

---

## Implementation Priority

1. **Regulatory Database** - Foundational, high search value
2. **Regulation Lookup Tool** - Immediate utility from regulatory data
3. **E-Bike Product Database** - High buyer interest
4. **E-Bike Comparison Tool** - Monetization potential (affiliate)
5. **City E-Bike Score** - Shareable, PR potential
6. **Cost Savings Calculator** - Conversion tool for hesitant buyers
7. **Infrastructure Database** - Supports city score
8. **Range Estimator** - Useful but lower priority
9. **Carbon Calculator** - Nice to have
10. **Market/Safety Data** - Background research, articles

---

## Next Steps

- [ ] Design regulatory database schema
- [ ] Populate initial regulatory data (US states, major countries)
- [ ] Build regulation lookup tool prototype
- [ ] Research data sources for infrastructure data
- [ ] Identify e-bike product data sources/APIs
