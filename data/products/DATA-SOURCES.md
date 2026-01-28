# E-Bike Product Database - Legal Data Sources

This document outlines the best legal sources for building a comprehensive e-bike product database with specifications, pricing, and reviews.

---

## Recommended Data Sources (By Priority)

### Tier 1: APIs with Structured Data (Best Option)

#### 1. 99 Spokes API
**The single best source for e-bike specifications data.**

- **Website:** https://99spokes.com/data
- **API Docs:** https://api.99spokes.com/docs
- **Database Size:** 27,000+ bike models including e-bikes
- **Data Includes:**
  - Complete specifications
  - Frame geometry for all sizes
  - Photos
  - Prices (monitored daily for 40,000+ bikes)
  - Gear charts
  - Side-by-side comparison data
- **Access:** Subscription-based (API, OData, Excel integration)
- **Data Source:** Directly from manufacturers + user community
- **Update Frequency:** Real-time

**Recommendation:** Contact 99 Spokes for data licensing. They serve as a data broker for the bike industry and may offer partnership terms.

---

#### 2. Affiliate Network Product Feeds

These networks provide structured product data feeds when you join as an affiliate:

| Network | E-Bike Brands Available | Feed Format | Commission |
|---------|------------------------|-------------|------------|
| **AvantLink** | Trek, Aventon, Competitive Cyclist | XML/CSV | 4-8% |
| **Rakuten** | Specialized | CSV/TSV | 3-12% |
| **ShareASale** | ICAN, Engwe | XML/CSV | 5% |
| **Impact Radius** | Jenson USA | XML/CSV | 3% |
| **FlexOffers** | Rad Power Bikes | XML/CSV/API | 5% |
| **CJ Affiliate** | Various retailers | XML/CSV | Varies |

**Key E-Bike Brand Programs:**

| Brand | Network | Commission | Cookie | Product Feed |
|-------|---------|-----------|--------|--------------|
| **Rad Power Bikes** | FlexOffers | 5% | 30 days | Yes |
| **Trek** | AvantLink | 4-8% | 30 days | Yes |
| **Specialized** | Rakuten | 3-12% | 30 days | Yes |
| **Aventon** | AvantLink | 4% | 30 days | Yes (Datafeeds) |

**How to Access:**
1. Sign up as an affiliate on each network
2. Apply to individual merchant programs
3. Once approved, access product feeds via FTP, API, or download

**Resources:**
- [Rakuten Product Feed Spec](https://rakutenadvertising.com/product-feed-specification/)
- [CJ Product Feeds Documentation](https://developers.cj.com/docs/data-imports/product-feeds)
- [Datafeedr](https://www.datafeedr.com/) - Aggregates 913M+ products from 27,000+ merchants

---

#### 3. Amazon Product Advertising API

- **Documentation:** https://webservices.amazon.com/paapi5/documentation/
- **Data Available:**
  - Product titles, descriptions, images
  - Pricing (list price, sale price)
  - Customer reviews and ratings
  - Technical specifications
  - Availability
- **Requirements:**
  - Active Amazon Associates account
  - Must generate sales within 30 days to maintain access
  - Rate limit: 1 request/second (increases with sales)
- **Cost:** Free (commission-based)
- **Limitation:** Only products sold on Amazon

---

### Tier 2: Direct Manufacturer Data

Many manufacturers publish specification sheets that can be legally accessed:

#### Manufacturers with Public Spec Sheets
- **Rad Power Bikes:** https://www.radpowerbikes.com/ (detailed specs on product pages)
- **Lectric eBikes:** https://lectricebikes.com/
- **Aventon:** https://www.aventon.com/
- **Trek:** https://www.trekbikes.com/
- **Specialized:** https://www.specialized.com/
- **Giant:** https://www.giant-bicycles.com/
- **Cannondale:** https://www.cannondale.com/
- **Bulls:** https://www.bullsbikesusa.com/
- **Gazelle:** https://www.gazellebikes.com/
- **Riese & Muller:** https://www.r-m.de/en-us/

**Legal Approach for Manufacturer Data:**
1. Check robots.txt for crawling permissions
2. Review Terms of Service
3. Respect rate limits (1 request per 2-3 seconds minimum)
4. Cache data to minimize requests
5. Attribute the source
6. Consider reaching out for partnership/data sharing

---

### Tier 3: Review Sites (With Permission)

#### ElectricBikeReview.com (EBR)
- **URL:** https://electricbikereview.com/
- **Data:** Specs, ratings, detailed reviews
- **Approach:** Contact for data licensing or partnership
- **Coverage:** Comprehensive US market coverage

#### Electric Bike Report
- **URL:** https://electricbikereport.com/
- **Data:** 130+ bikes tested annually, specs, ratings
- **Testing Data:** Range tests, hill tests, brake tests, speed tests
- **Approach:** Contact for syndication agreement

#### BikeRadar
- **URL:** https://www.bikeradar.com/reviews/bikes/electric-bikes
- **Coverage:** International, especially UK/EU market

---

### Tier 4: Open Datasets

#### GitHub Repositories

1. **E-Bike Dataset (Offset-Fang)**
   - URL: https://github.com/Offset-Fang/ebike_dataset
   - Contains: Technical specs (battery, motor, weight, dimensions)
   - Format: CSV/JSON
   - License: Check repository

2. **DualEMobilityData**
   - URL: https://github.com/SFIEssential/DualEMobilityData-datasets
   - Contains: Trip data, energy consumption
   - Use: For range estimation algorithms

#### Kaggle Datasets
- [2023 Bike Model Dataset](https://www.kaggle.com/datasets/peshimaammuzammil/2023-bike-model-dataset-all-data-you-need)
- [Bay Wheels E-Bike Data](https://www.kaggle.com/datasets/dcshah/bay-wheels-2019-data)

#### Data.world
- [65 Bike Datasets](https://data.world/datasets/bike)

#### Government Data
- [E-Bike Field Study Data (Data.gov)](https://catalog.data.gov/dataset/e-bike-field-study-data)

---

## Legal Considerations

### Web Scraping Best Practices

Based on legal precedents (hiQ v. LinkedIn 2022, Meta v. Bright Data 2024):

**Generally Permissible:**
- Scraping publicly accessible data (no login required)
- Data that isn't personal/private information
- Transformative use (aggregation, analysis, comparison)
- Respecting robots.txt directives
- Rate-limited requests that don't harm servers

**Avoid:**
- Scraping behind login walls
- Copying copyrighted content verbatim (reviews, descriptions)
- Overloading servers with requests
- Circumventing technical protections
- Scraping personal user data

**Best Practices:**
1. Always check robots.txt before scraping
2. Review and respect Terms of Service
3. Use rate limiting (1-2 seconds between requests)
4. Identify your scraper with a proper User-Agent
5. Cache responses to minimize repeat requests
6. Transform/aggregate data rather than republish verbatim
7. Provide attribution to sources
8. Build relationships with data providers when possible

---

## Recommended Implementation Strategy

### Phase 1: Foundation (Weeks 1-2)
1. Apply to affiliate programs (Trek, Rad Power, Specialized, Aventon)
2. Sign up for 99 Spokes data services trial
3. Register for Amazon Product Advertising API
4. Download available open datasets from GitHub/Kaggle

### Phase 2: Affiliate Data Integration (Weeks 2-4)
1. Set up product feed ingestion from approved affiliate programs
2. Map product feed fields to your schema
3. Build automated feed refresh (daily/weekly)
4. Implement affiliate link generation

### Phase 3: Supplementary Data (Weeks 4-6)
1. Build respectful scrapers for manufacturer spec pages
2. Aggregate data from multiple sources
3. Create deduplication logic
4. Fill gaps with manual research for top 100 models

### Phase 4: User-Generated Data (Ongoing)
1. Allow community spec submissions
2. Implement verification workflow
3. Collect real-world range data from users

---

## Data Schema Mapping

| Your Field | 99 Spokes | Affiliate Feed | Amazon API |
|------------|-----------|----------------|------------|
| brand | manufacturer | brand | brand |
| model | model | name | title |
| msrp | msrp | price | listPrice |
| motor_type | motor.type | - | - |
| motor_watts | motor.power | - | - |
| battery_wh | battery.capacity | - | - |
| range_miles | - | - | - |
| weight_lbs | weight | weight | - |
| category | category | category | productGroup |
| image_url | images[] | imageUrl | images |

---

## Cost Estimates

| Source | Cost | Data Quality | Coverage |
|--------|------|--------------|----------|
| 99 Spokes API | $$-$$$ (subscription) | Excellent | 27,000+ bikes |
| Affiliate Feeds | Free (earn commission) | Good | Major brands |
| Amazon PA API | Free | Good | Amazon inventory |
| Manual Scraping | Time cost | Variable | Unlimited |
| Open Datasets | Free | Variable | Limited |

---

## Contacts & Resources

- **99 Spokes Data Services:** https://99spokes.com/data
- **AvantLink:** https://www.avantlink.com/
- **Rakuten Advertising:** https://rakutenadvertising.com/
- **ShareASale:** https://www.shareasale.com/
- **FlexOffers:** https://www.flexoffers.com/
- **CJ Affiliate:** https://www.cj.com/
- **Datafeedr (Aggregator):** https://www.datafeedr.com/

---

## Next Steps

1. [ ] Contact 99 Spokes for API trial/pricing
2. [ ] Apply to AvantLink (Trek, Aventon)
3. [ ] Apply to Rakuten (Specialized)
4. [ ] Apply to FlexOffers (Rad Power Bikes)
5. [ ] Set up Amazon Associates account
6. [ ] Design product database schema
7. [ ] Build data ingestion pipeline
