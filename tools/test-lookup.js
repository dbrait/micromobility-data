/**
 * Test file for regulation-lookup module
 */

const lookup = require('./regulation-lookup');

console.log('Testing E-Bike Regulation Lookup Tool\n');
console.log('='.repeat(50));

// Test 1: List jurisdictions
console.log('\n1. Testing listJurisdictions()');
const jurisdictions = lookup.listJurisdictions();
console.log(`   Found ${jurisdictions.length} jurisdictions`);
console.log(`   First 5: ${jurisdictions.slice(0, 5).map(j => j.id).join(', ')}`);

// Test 2: Search
console.log('\n2. Testing searchJurisdictions("california")');
const caSearch = lookup.searchJurisdictions('california');
console.log(`   Found ${caSearch.length} result(s): ${caSearch.map(j => j.id).join(', ')}`);

// Test 3: Get regulations
console.log('\n3. Testing getRegulations("us-ca")');
const caRegs = lookup.getRegulations('us-ca');
if (caRegs) {
  console.log(`   Name: ${caRegs.jurisdiction_name}`);
  console.log(`   Classes: ${caRegs.classification_system.classes.length}`);
  console.log(`   System: ${caRegs.classification_system.system_type}`);
} else {
  console.log('   ERROR: Could not load regulations');
}

// Test 4: Quick summary
console.log('\n4. Testing getQuickSummary("de")');
const deSummary = lookup.getQuickSummary('de');
if (deSummary) {
  console.log(`   Jurisdiction: ${deSummary.jurisdiction}`);
  console.log(`   Max Speed: ${deSummary.maxSpeed}`);
  console.log(`   Helmet: ${deSummary.helmetRequired}`);
} else {
  console.log('   ERROR: Could not get summary');
}

// Test 5: Compare
console.log('\n5. Testing compareRegulations("us-ca", "de")');
const comparison = lookup.compareRegulations('us-ca', 'de');
if (comparison) {
  console.log(`   Comparing: ${comparison.jurisdictions.join(' vs ')}`);
  console.log(`   Similarities: ${comparison.similarities.length}`);
  console.log(`   Differences: ${comparison.differences.length}`);
} else {
  console.log('   ERROR: Could not compare');
}

// Test 6: Full summary output
console.log('\n6. Testing getSummary("gb") - UK regulations:');
console.log('-'.repeat(50));
const gbSummary = lookup.getSummary('gb');
if (gbSummary) {
  // Just show first 20 lines
  const lines = gbSummary.split('\n').slice(0, 20);
  console.log(lines.join('\n'));
  console.log('   [... truncated ...]');
} else {
  console.log('   ERROR: Could not get summary');
}

console.log('\n' + '='.repeat(50));
console.log('All tests completed!');
