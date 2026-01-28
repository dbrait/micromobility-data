/**
 * Data Ingestion Pipeline Configuration
 */

module.exports = {
  // Base paths
  paths: {
    dataDir: '../../data/products',
    schemaFile: '../../data/products/schema.json',
    indexFile: '../../data/products/index.json',
    catalogDir: '../../data/products/catalog',
    cacheDir: './.cache',
    logsDir: './logs'
  },

  // Rate limiting defaults (requests per second)
  rateLimits: {
    default: 1,
    aggressive: 0.5,  // 1 request per 2 seconds
    gentle: 0.2       // 1 request per 5 seconds
  },

  // Source configurations
  sources: {
    // 99 Spokes API (requires subscription)
    '99spokes': {
      enabled: false,
      baseUrl: 'https://api.99spokes.com/v1',
      authType: 'bearer',
      rateLimit: 1,
      // Set these via environment variables
      apiKey: process.env.SPOKES_API_KEY || null
    },

    // Amazon Product Advertising API
    amazon: {
      enabled: false,
      baseUrl: 'https://webservices.amazon.com/paapi5',
      region: 'us-east-1',
      // Set via environment variables
      accessKey: process.env.AMAZON_ACCESS_KEY || null,
      secretKey: process.env.AMAZON_SECRET_KEY || null,
      partnerId: process.env.AMAZON_PARTNER_ID || null
    },

    // Manufacturer websites (scraping)
    manufacturers: {
      enabled: true,
      rateLimit: 0.2, // Very gentle - 1 request per 5 seconds
      respectRobotsTxt: true,
      userAgent: 'EbikeFacts/1.0 (https://ebikefacts.com; data@ebikefacts.com)',
      sites: {
        'rad-power-bikes': {
          baseUrl: 'https://www.radpowerbikes.com',
          productsPath: '/collections/electric-bikes',
          enabled: true
        },
        'lectric': {
          baseUrl: 'https://lectricebikes.com',
          productsPath: '/collections/ebikes',
          enabled: true
        },
        'aventon': {
          baseUrl: 'https://www.aventon.com',
          productsPath: '/collections/electric-bikes',
          enabled: true
        },
        'trek': {
          baseUrl: 'https://www.trekbikes.com',
          productsPath: '/us/en_US/bikes/electric-bikes/c/B507',
          enabled: false // Requires dealer API
        },
        'specialized': {
          baseUrl: 'https://www.specialized.com',
          productsPath: '/us/en/shop/bikes/electric-bikes',
          enabled: false // Complex JS rendering
        }
      }
    },

    // BikeBook.io (free, open source)
    bikebook: {
      enabled: false,
      rateLimit: 2, // 2 req/sec
      yearsBack: 3, // How many years back to fetch
      useGithubFallback: true // Fall back to GitHub if API is down
    },

    // AvantLink API (free with affiliate signup)
    avantlink: {
      enabled: false,
      affiliateId: process.env.AVANTLINK_AFFILIATE_ID || null,
      websiteId: process.env.AVANTLINK_WEBSITE_ID || null,
      rateLimit: 1, // 1 req/sec (max 3600/hour)
      searchTerms: ['electric bike', 'ebike', 'e-bike'],
      // Optionally filter to specific merchants
      merchantIds: null // e.g., [12345, 67890] for specific e-bike merchants
    },

    // Other affiliate feed sources (direct feed URLs)
    affiliateFeeds: {
      enabled: false,
      feeds: {
        shareasale: {
          feedUrl: process.env.SHAREASALE_FEED_URL || null,
          format: 'csv'
        },
        flexoffers: {
          // Rad Power Bikes
          feedUrl: process.env.FLEXOFFERS_FEED_URL || null,
          format: 'xml'
        }
      }
    },

    // Manual/CSV imports
    manual: {
      enabled: true,
      importDir: './imports'
    }
  },

  // Field mappings for common sources
  fieldMappings: {
    // Standard affiliate feed to our schema
    affiliateFeed: {
      'sku': 'product_id',
      'name': 'model',
      'brand': 'brand.name',
      'price': 'pricing.msrp',
      'sale_price': 'pricing.sale_price',
      'description': '_description',
      'image_url': 'media.images[0].url',
      'product_url': 'availability.direct_purchase_url',
      'category': '_raw_category',
      'in_stock': 'availability.status'
    }
  },

  // Validation settings
  validation: {
    strict: false, // If true, reject products missing required fields
    minCompletenessScore: 30, // Minimum score to accept product
    requiredFields: [
      'product_id',
      'brand.name',
      'model',
      'year',
      'category',
      'pricing.msrp'
    ]
  },

  // Deduplication settings
  deduplication: {
    // Fields used to identify duplicates
    matchFields: ['brand.slug', 'model', 'year'],
    // Strategy: 'keep_newest', 'keep_most_complete', 'merge'
    strategy: 'keep_most_complete'
  },

  // Category mappings from raw data to our categories
  categoryMappings: {
    // Common variations -> our category
    'electric city bike': 'city',
    'city ebike': 'city',
    'urban e-bike': 'city',
    'commuter': 'commuter',
    'commuter e-bike': 'commuter',
    'electric commuter': 'commuter',
    'cargo': 'cargo',
    'cargo e-bike': 'cargo',
    'electric cargo bike': 'cargo',
    'longtail': 'cargo',
    'front loader': 'cargo',
    'mountain': 'mountain',
    'emtb': 'mountain',
    'electric mountain bike': 'mountain',
    'e-mtb': 'mountain',
    'hardtail': 'mountain',
    'full suspension': 'mountain',
    'road': 'road',
    'electric road bike': 'road',
    'e-road': 'road',
    'gravel': 'gravel',
    'electric gravel': 'gravel',
    'folding': 'folding',
    'foldable': 'folding',
    'electric folding bike': 'folding',
    'fat tire': 'fat_tire',
    'fat bike': 'fat_tire',
    'electric fat bike': 'fat_tire',
    'cruiser': 'cruiser',
    'beach cruiser': 'cruiser',
    'moped': 'moped_style',
    'moped style': 'moped_style',
    'utility': 'moped_style',
    'speed pedelec': 'speed_pedelec',
    's-pedelec': 'speed_pedelec'
  }
};
