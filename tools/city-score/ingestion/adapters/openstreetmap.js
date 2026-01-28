/**
 * OpenStreetMap Adapter
 *
 * Fetches bike infrastructure data from OpenStreetMap via Overpass API.
 * Free, no API key required: https://wiki.openstreetmap.org/wiki/Overpass_API
 *
 * Rate limits: Be respectful - max 1 request per second recommended
 */

const OVERPASS_API_URL = 'https://overpass-api.de/api/interpreter';

// Radius in meters for city queries (adjust based on city size)
const DEFAULT_RADIUS = 15000; // 15km default radius

/**
 * Fetch bike infrastructure data for a city
 * @param {number} lat - City center latitude
 * @param {number} lng - City center longitude
 * @param {object} [options] - Additional options
 * @returns {Promise<object>} - Infrastructure factors for scoring
 */
export async function fetchBikeInfrastructure(lat, lng, options = {}) {
  const radius = options.radius || DEFAULT_RADIUS;
  const timeout = options.timeout || 60;

  // Build Overpass QL query for bike infrastructure
  const query = buildInfrastructureQuery(lat, lng, radius, timeout);

  try {
    const response = await fetch(OVERPASS_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: `data=${encodeURIComponent(query)}`
    });

    if (!response.ok) {
      throw new Error(`Overpass API error: ${response.status}`);
    }

    const data = await response.json();
    return transformOSMData(data, { lat, lng, radius });
  } catch (error) {
    console.error(`OSM fetch failed for (${lat}, ${lng}):`, error.message);

    return {
      factors: {},
      completeness: 0,
      source: {
        name: 'OpenStreetMap',
        url: 'https://www.openstreetmap.org/',
        accessed_at: new Date().toISOString(),
        error: error.message
      }
    };
  }
}

/**
 * Build Overpass QL query for bike infrastructure
 */
function buildInfrastructureQuery(lat, lng, radius, timeout) {
  return `
[out:json][timeout:${timeout}];

// Define the search area
(
  // Bike lanes and cycleways
  way["highway"="cycleway"](around:${radius},${lat},${lng});
  way["cycleway"](around:${radius},${lat},${lng});
  way["cycleway:left"](around:${radius},${lat},${lng});
  way["cycleway:right"](around:${radius},${lat},${lng});
  way["bicycle"="designated"](around:${radius},${lat},${lng});

  // Bike parking
  node["amenity"="bicycle_parking"](around:${radius},${lat},${lng});
  way["amenity"="bicycle_parking"](around:${radius},${lat},${lng});

  // Bike rental/sharing
  node["amenity"="bicycle_rental"](around:${radius},${lat},${lng});

  // Bike shops
  node["shop"="bicycle"](around:${radius},${lat},${lng});
  way["shop"="bicycle"](around:${radius},${lat},${lng});

  // E-bike charging (if tagged)
  node["amenity"="charging_station"]["bicycle"="yes"](around:${radius},${lat},${lng});
);

out body;
>;
out skel qt;
`;
}

/**
 * Transform OSM data to infrastructure factors
 */
function transformOSMData(data, { lat, lng, radius }) {
  const elements = data.elements || [];

  // Categorize elements
  const bikeways = [];
  const bikeParking = [];
  const bikeRental = [];
  const bikeShops = [];
  const chargingStations = [];

  for (const element of elements) {
    const tags = element.tags || {};

    // Bikeways (ways only)
    if (element.type === 'way') {
      if (
        tags.highway === 'cycleway' ||
        tags.cycleway ||
        tags['cycleway:left'] ||
        tags['cycleway:right'] ||
        tags.bicycle === 'designated'
      ) {
        bikeways.push({
          id: element.id,
          tags,
          isProtected: isProtectedBikeway(tags),
          nodes: element.nodes
        });
      }
    }

    // Bike parking
    if (tags.amenity === 'bicycle_parking') {
      const capacity = parseInt(tags.capacity) || estimateParkingCapacity(tags);
      bikeParking.push({
        id: element.id,
        capacity,
        covered: tags.covered === 'yes',
        access: tags.access || 'public'
      });
    }

    // Bike rental/sharing
    if (tags.amenity === 'bicycle_rental') {
      bikeRental.push({
        id: element.id,
        name: tags.name || 'Bike share station',
        operator: tags.operator,
        capacity: parseInt(tags.capacity) || null
      });
    }

    // Bike shops
    if (tags.shop === 'bicycle') {
      bikeShops.push({
        id: element.id,
        name: tags.name,
        repairService: tags['service:bicycle:repair'] === 'yes' || tags.repair === 'yes'
      });
    }

    // E-bike charging
    if (tags.amenity === 'charging_station' && tags.bicycle === 'yes') {
      chargingStations.push({
        id: element.id,
        name: tags.name
      });
    }
  }

  // Calculate metrics
  const bikeLaneKm = estimateBikeLaneKm(bikeways, elements);
  const protectedLanes = bikeways.filter(b => b.isProtected);
  const protectedLanesPct = bikeways.length > 0
    ? Math.round((protectedLanes.length / bikeways.length) * 100)
    : null;

  const totalParkingSpots = bikeParking.reduce((sum, p) => sum + (p.capacity || 5), 0);

  const factors = {
    bike_lane_km: Math.round(bikeLaneKm * 10) / 10,
    protected_lanes_pct: protectedLanesPct,
    bike_parking_spots: totalParkingSpots,
    charging_stations: chargingStations.length,
    bike_share_stations: bikeRental.length
  };

  // Calculate network connectivity (simplified metric)
  // Based on density of bikeways relative to area
  const areaKm2 = Math.PI * Math.pow(radius / 1000, 2);
  const bikewayDensity = bikeLaneKm / areaKm2;
  // Score: 0-2 km/km2 = 0-100
  factors.network_connectivity = Math.min(100, Math.round(bikewayDensity * 50));

  // Calculate completeness
  const expectedFactors = 6;
  const availableFactors = Object.values(factors).filter(v => v !== null && v !== undefined).length;
  const completeness = Math.round((availableFactors / expectedFactors) * 100);

  return {
    factors,
    raw_counts: {
      bikeways: bikeways.length,
      protected_bikeways: protectedLanes.length,
      parking_locations: bikeParking.length,
      bike_share_stations: bikeRental.length,
      bike_shops: bikeShops.length,
      charging_stations: chargingStations.length
    },
    completeness,
    source: {
      name: 'OpenStreetMap',
      url: 'https://www.openstreetmap.org/',
      accessed_at: new Date().toISOString(),
      query_radius_m: radius
    }
  };
}

/**
 * Check if a bikeway is protected/separated from traffic
 */
function isProtectedBikeway(tags) {
  // Dedicated cycleways are protected
  if (tags.highway === 'cycleway') {
    return tags.segregated !== 'no';
  }

  // Check for explicit separation tags
  if (
    tags.cycleway === 'track' ||
    tags['cycleway:left'] === 'track' ||
    tags['cycleway:right'] === 'track' ||
    tags.cycleway === 'separated' ||
    tags.separation === 'yes'
  ) {
    return true;
  }

  // Shared lanes are not protected
  if (
    tags.cycleway === 'shared_lane' ||
    tags.cycleway === 'share_busway' ||
    tags.bicycle === 'use_sidepath'
  ) {
    return false;
  }

  // Default: assume lane-type cycleways are not protected
  return tags.cycleway !== 'lane';
}

/**
 * Estimate parking capacity if not tagged
 */
function estimateParkingCapacity(tags) {
  // Based on type
  if (tags.bicycle_parking === 'building' || tags.bicycle_parking === 'shed') {
    return 20;
  }
  if (tags.bicycle_parking === 'stands') {
    return 10;
  }
  if (tags.bicycle_parking === 'rack') {
    return 6;
  }
  if (tags.bicycle_parking === 'wall_loops') {
    return 4;
  }
  return 5; // Default estimate
}

/**
 * Estimate total bike lane kilometers
 * This is approximate since we don't have full way geometry
 */
function estimateBikeLaneKm(bikeways, allElements) {
  // Build a map of node IDs to coordinates
  const nodeCoords = new Map();
  for (const element of allElements) {
    if (element.type === 'node' && element.lat && element.lon) {
      nodeCoords.set(element.id, { lat: element.lat, lng: element.lon });
    }
  }

  let totalLength = 0;

  for (const bikeway of bikeways) {
    if (!bikeway.nodes || bikeway.nodes.length < 2) continue;

    // Calculate length from nodes
    for (let i = 0; i < bikeway.nodes.length - 1; i++) {
      const node1 = nodeCoords.get(bikeway.nodes[i]);
      const node2 = nodeCoords.get(bikeway.nodes[i + 1]);

      if (node1 && node2) {
        totalLength += haversineDistance(node1.lat, node1.lng, node2.lat, node2.lng);
      }
    }
  }

  return totalLength;
}

/**
 * Calculate distance between two points using Haversine formula
 * @returns {number} Distance in kilometers
 */
function haversineDistance(lat1, lng1, lat2, lng2) {
  const R = 6371; // Earth's radius in km

  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

function toRad(deg) {
  return deg * Math.PI / 180;
}

/**
 * Fetch elevation data for terrain analysis
 * @param {number} lat
 * @param {number} lng
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function fetchElevationData(lat, lng, options = {}) {
  const radius = options.radius || 10000; // 10km
  const timeout = options.timeout || 30;

  // Query for elevation points in the area
  const query = `
[out:json][timeout:${timeout}];
(
  node["natural"="peak"](around:${radius},${lat},${lng});
  node["ele"](around:${radius},${lat},${lng});
);
out body;
`;

  try {
    const response = await fetch(OVERPASS_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: `data=${encodeURIComponent(query)}`
    });

    if (!response.ok) {
      throw new Error(`Overpass API error: ${response.status}`);
    }

    const data = await response.json();

    // Extract elevation values
    const elevations = data.elements
      .filter(e => e.tags?.ele)
      .map(e => parseFloat(e.tags.ele))
      .filter(e => !isNaN(e));

    if (elevations.length === 0) {
      return {
        factors: {},
        completeness: 0
      };
    }

    const minElevation = Math.min(...elevations);
    const maxElevation = Math.max(...elevations);
    const avgElevation = elevations.reduce((a, b) => a + b, 0) / elevations.length;
    const elevationChange = maxElevation - minElevation;

    // Calculate hilliness score (0-100)
    // 0-50m change = flat (0-20), 50-200m = moderate (20-60), 200-500m = hilly (60-90), 500m+ = very hilly (90-100)
    let hillinessScore;
    if (elevationChange < 50) {
      hillinessScore = Math.round((elevationChange / 50) * 20);
    } else if (elevationChange < 200) {
      hillinessScore = 20 + Math.round(((elevationChange - 50) / 150) * 40);
    } else if (elevationChange < 500) {
      hillinessScore = 60 + Math.round(((elevationChange - 200) / 300) * 30);
    } else {
      hillinessScore = Math.min(100, 90 + Math.round(((elevationChange - 500) / 500) * 10));
    }

    return {
      factors: {
        min_elevation_m: Math.round(minElevation),
        max_elevation_m: Math.round(maxElevation),
        avg_elevation_change_m: Math.round(elevationChange),
        hilliness_score: hillinessScore
      },
      completeness: 100,
      source: {
        name: 'OpenStreetMap',
        url: 'https://www.openstreetmap.org/',
        accessed_at: new Date().toISOString()
      }
    };
  } catch (error) {
    console.error(`Elevation fetch failed:`, error.message);
    return {
      factors: {},
      completeness: 0,
      source: {
        name: 'OpenStreetMap',
        url: 'https://www.openstreetmap.org/',
        accessed_at: new Date().toISOString(),
        error: error.message
      }
    };
  }
}

/**
 * Batch fetch infrastructure data for multiple cities
 * @param {Array<{lat: number, lng: number, name?: string}>} cities
 * @param {object} [options]
 * @returns {Promise<Map<string, object>>}
 */
export async function batchFetchInfrastructure(cities, options = {}) {
  const results = new Map();
  const delayMs = options.delayMs || 2000; // Respect rate limits - 2 sec between requests

  for (const city of cities) {
    console.log(`Fetching OSM data for ${city.name || `(${city.lat}, ${city.lng})`}...`);

    const result = await fetchBikeInfrastructure(city.lat, city.lng, options);

    const key = city.name || `${city.lat},${city.lng}`;
    results.set(key, result);

    // Rate limiting delay
    if (delayMs > 0 && cities.indexOf(city) < cities.length - 1) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  return results;
}

// Export for testing
export const _internal = {
  buildInfrastructureQuery,
  transformOSMData,
  isProtectedBikeway,
  haversineDistance
};
