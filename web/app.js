/**
 * E-Bike Regulations Lookup UI
 * Application JavaScript for ebikefacts.com
 */

// ========================================
// State
// ========================================
let allJurisdictions = [];
let currentFilter = 'all';
let compareMode = false;
let compareSelections = [null, null];
let selectedJurisdiction = null;

// ========================================
// DOM Elements
// ========================================
const searchInput = document.getElementById('search-input');
const resultsGrid = document.getElementById('results-grid');
const resultsTitle = document.getElementById('results-title');
const resultsCount = document.getElementById('results-count');
const detailPanel = document.getElementById('detail-panel');
const detailContent = document.getElementById('detail-content');
const overlay = document.getElementById('overlay');
const closeDetailBtn = document.getElementById('close-detail');
const shareBtn = document.getElementById('share-btn');
const comparePanel = document.getElementById('compare-panel');
const compareContent = document.getElementById('compare-content');
const closeCompareBtn = document.getElementById('close-compare');
const compareModeCheckbox = document.getElementById('compare-mode');
const filterTabs = document.querySelectorAll('.filter-tab');
const suggestionBtns = document.querySelectorAll('.suggestion');

// Data file paths
const DATA_FILES = [
  '../data/regulations/us-states.json',
  '../data/regulations/international.json',
  '../data/regulations/us-cities.json'
];

// ========================================
// Initialize
// ========================================
document.addEventListener('DOMContentLoaded', init);

async function init() {
  showLoading();
  await loadAllData();
  updateStats();
  renderResults();
  setupEventListeners();
}

// ========================================
// Data Loading
// ========================================
async function loadAllData() {
  const results = await Promise.allSettled(
    DATA_FILES.map(file => fetch(file).then(r => r.ok ? r.json() : null))
  );

  allJurisdictions = [];

  results.forEach((result) => {
    if (result.status === 'fulfilled' && result.value?.jurisdictions) {
      allJurisdictions.push(...result.value.jurisdictions);
    }
  });

  allJurisdictions.sort((a, b) => a.jurisdiction_name.localeCompare(b.jurisdiction_name));
}

// ========================================
// Event Listeners
// ========================================
function setupEventListeners() {
  // Search
  searchInput.addEventListener('input', debounce(handleSearch, 200));
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      searchInput.value = '';
      handleSearch();
      searchInput.blur();
    }
  });

  // Keyboard shortcut for search
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== searchInput) {
      e.preventDefault();
      searchInput.focus();
    }
    if (e.key === 'Escape' && detailPanel.classList.contains('open')) {
      closeDetail();
    }
  });

  // Filter tabs
  filterTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      filterTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentFilter = tab.dataset.filter;
      updateResultsTitle();
      renderResults();
    });
  });

  // Suggestion buttons (Try: California, NYC, etc.)
  suggestionBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      searchInput.value = btn.dataset.search;
      handleSearch();
      // Scroll to results
      document.getElementById('regulations')?.scrollIntoView({ behavior: 'smooth' });
    });
  });

  // Detail panel
  closeDetailBtn.addEventListener('click', closeDetail);
  overlay.addEventListener('click', closeDetail);

  // Share button
  shareBtn.addEventListener('click', () => {
    if (selectedJurisdiction) {
      const url = `${window.location.origin}${window.location.pathname}?id=${selectedJurisdiction.jurisdiction_id}`;
      navigator.clipboard.writeText(url).then(() => {
        shareBtn.textContent = 'Copied!';
        setTimeout(() => {
          shareBtn.textContent = 'Share 🔗';
        }, 2000);
      });
    }
  });

  // Compare mode
  compareModeCheckbox.addEventListener('change', (e) => {
    compareMode = e.target.checked;
    if (!compareMode) {
      resetCompare();
    } else {
      comparePanel.classList.add('open');
    }
    renderResults();
  });

  closeCompareBtn.addEventListener('click', () => {
    compareModeCheckbox.checked = false;
    compareMode = false;
    resetCompare();
    renderResults();
  });

  // Check URL for direct link
  checkUrlParams();
}

function resetCompare() {
  compareSelections = [null, null];
  comparePanel.classList.remove('open');
  updateCompareSlots();
  compareContent.innerHTML = '';
}

function checkUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  if (id) {
    const jurisdiction = allJurisdictions.find(j => j.jurisdiction_id === id);
    if (jurisdiction) {
      showDetail(jurisdiction);
    }
  }
}

// ========================================
// Search & Filter
// ========================================
function handleSearch() {
  renderResults();
}

function getFilteredJurisdictions() {
  let filtered = [...allJurisdictions];
  const query = searchInput.value.toLowerCase().trim();

  if (query) {
    filtered = filtered.filter(j =>
      j.jurisdiction_name.toLowerCase().includes(query) ||
      j.jurisdiction_id.toLowerCase().includes(query) ||
      (j.country_code && j.country_code.toLowerCase().includes(query))
    );
  }

  if (currentFilter !== 'all') {
    if (currentFilter === 'city') {
      filtered = filtered.filter(j => j.jurisdiction_type === 'city' || j.jurisdiction_type === 'district');
    } else {
      filtered = filtered.filter(j => j.jurisdiction_type === currentFilter);
    }
  }

  return filtered;
}

function updateResultsTitle() {
  const titles = {
    all: '',
    state: 'US States',
    city: 'Cities',
    country: 'Countries',
    province: 'Provinces'
  };
  if (resultsTitle) {
    resultsTitle.textContent = titles[currentFilter] || '';
  }
}

// ========================================
// Render Results
// ========================================
function renderResults() {
  const filtered = getFilteredJurisdictions();

  resultsCount.textContent = `${filtered.length} location${filtered.length !== 1 ? 's' : ''}`;

  if (filtered.length === 0) {
    resultsGrid.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔍</div>
        <h3>No results found</h3>
        <p>Try a different search term or filter</p>
      </div>
    `;
    return;
  }

  resultsGrid.innerHTML = filtered.map(j => createResultCard(j)).join('');

  // Add click handlers
  document.querySelectorAll('.result-card').forEach(card => {
    card.addEventListener('click', () => handleCardClick(card.dataset.id));
  });
}

function createResultCard(j) {
  const isCompareSelected = compareSelections.includes(j.jurisdiction_id);
  const quickFacts = getQuickFacts(j);
  const maxSpeed = getMaxSpeed(j);
  const maxPower = getMaxPower(j);
  const classCount = getClassCount(j);

  return `
    <article class="result-card ${isCompareSelected ? 'compare-selected' : ''}" data-id="${j.jurisdiction_id}">
      <div class="card-header">
        <div class="card-title-row">
          <h3 class="card-title">${j.jurisdiction_name}</h3>
          <span class="card-type ${j.jurisdiction_type}">${formatType(j.jurisdiction_type)}</span>
        </div>
      </div>

      <div class="card-highlights">
        <div class="highlight">
          <span class="highlight-value">${maxSpeed}</span>
          <span class="highlight-label">Max Speed</span>
        </div>
        <div class="highlight">
          <span class="highlight-value">${maxPower}</span>
          <span class="highlight-label">Max Power</span>
        </div>
        <div class="highlight">
          <span class="highlight-value">${classCount}</span>
          <span class="highlight-label">${classCount === 1 ? 'Class' : 'Classes'}</span>
        </div>
      </div>

      <div class="card-tags">
        ${quickFacts.map(f => `
          <span class="card-tag ${f.type}">${f.icon} ${f.text}</span>
        `).join('')}
      </div>

      <div class="card-footer">
        <span class="view-details">View details →</span>
      </div>
    </article>
  `;
}

// ========================================
// Helper Functions
// ========================================
function getJurisdiction(id) {
  return allJurisdictions.find(j => j.jurisdiction_id === id);
}

function formatType(type) {
  const types = {
    state: 'State',
    city: 'City',
    country: 'Country',
    province: 'Province',
    district: 'District'
  };
  return types[type] || type;
}

function getMaxSpeed(j) {
  if (!j.classification_system?.classes?.length) return '-';
  const max = Math.max(...j.classification_system.classes.map(c => c.max_speed_mph || 0));
  return max ? `${max} mph` : '-';
}

function getMaxPower(j) {
  if (!j.classification_system?.classes?.length) return '-';
  const max = Math.max(...j.classification_system.classes.map(c => c.max_power_watts || 0));
  return max ? `${max}W` : '-';
}

function getClassCount(j) {
  return j.classification_system?.classes?.length || '-';
}

function getQuickFacts(j) {
  const facts = [];

  // Throttle
  if (j.classification_system?.classes?.some(c => c.throttle_allowed)) {
    facts.push({ text: 'Throttle OK', type: 'good', icon: '✓' });
  }

  // Helmet
  if (j.helmet_requirements) {
    const h = j.helmet_requirements.required;
    if (h === 'none') {
      facts.push({ text: 'No helmet req', type: 'good', icon: '✓' });
    } else if (h === 'all_ages') {
      facts.push({ text: 'Helmet required', type: 'caution', icon: '!' });
    }
  }

  // License
  if (j.licensing_registration) {
    if (!j.licensing_registration.license_required) {
      facts.push({ text: 'No license', type: 'good', icon: '✓' });
    } else {
      facts.push({ text: 'License needed', type: 'restricted', icon: '✗' });
    }
  }

  return facts.slice(0, 3);
}

function getClassificationLabel(systemType) {
  const labels = {
    'us_three_class': 'US 3-Class',
    'eu_epac': 'EU EPAC',
    'custom': 'Custom',
  };
  return labels[systemType] || systemType || '-';
}

// ========================================
// Card Click Handler
// ========================================
function handleCardClick(id) {
  const jurisdiction = allJurisdictions.find(j => j.jurisdiction_id === id);
  if (!jurisdiction) return;

  if (compareMode) {
    handleCompareSelection(jurisdiction);
  } else {
    showDetail(jurisdiction);
  }
}

// ========================================
// Detail Panel
// ========================================
function showDetail(jurisdiction) {
  selectedJurisdiction = jurisdiction;
  detailContent.innerHTML = createDetailContent(jurisdiction);
  detailPanel.classList.add('open');
  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';

  // Update URL
  const url = new URL(window.location);
  url.searchParams.set('id', jurisdiction.jurisdiction_id);
  window.history.pushState({}, '', url);
}

function closeDetail() {
  detailPanel.classList.remove('open');
  overlay.classList.remove('open');
  document.body.style.overflow = '';
  selectedJurisdiction = null;

  // Clear URL param
  const url = new URL(window.location);
  url.searchParams.delete('id');
  window.history.pushState({}, '', url);
}

function createDetailContent(j) {
  const parent = j.parent_jurisdiction_id ? getJurisdiction(j.parent_jurisdiction_id) : null;

  let html = `
    <div class="detail-hero">
      <span class="detail-type ${j.jurisdiction_type}">${formatType(j.jurisdiction_type)}</span>
      <h2>${j.jurisdiction_name}</h2>
      ${parent ? `<p class="detail-parent">Part of ${parent.jurisdiction_name}</p>` : ''}
    </div>
  `;

  // Quick Stats Bar
  html += `
    <div class="detail-quick-stats">
      <div class="quick-stat">
        <span class="quick-stat-value">${getMaxSpeed(j)}</span>
        <span class="quick-stat-label">Max Speed</span>
      </div>
      <div class="quick-stat">
        <span class="quick-stat-value">${getMaxPower(j)}</span>
        <span class="quick-stat-label">Max Power</span>
      </div>
      <div class="quick-stat">
        <span class="quick-stat-value">${hasThrottle(j)}</span>
        <span class="quick-stat-label">Throttle</span>
      </div>
      <div class="quick-stat">
        <span class="quick-stat-value">${j.licensing_registration?.license_required ? 'Yes' : 'No'}</span>
        <span class="quick-stat-label">License Req</span>
      </div>
    </div>
  `;

  // E-Bike Classes
  if (j.classification_system?.classes?.length > 0) {
    html += `
      <div class="detail-section">
        <h3 class="section-label">E-Bike Classes</h3>
        <div class="detail-class-grid">
          ${j.classification_system.classes.map(cls => `
            <div class="detail-class-card">
              <div class="detail-class-header">
                <span class="detail-class-name">${cls.class_name}</span>
              </div>
              <div class="detail-class-specs">
                <div class="detail-class-spec">
                  <span class="spec-label">Max Speed</span>
                  <span class="spec-value">${cls.max_speed_mph || '-'} mph</span>
                </div>
                <div class="detail-class-spec">
                  <span class="spec-label">Max Power</span>
                  <span class="spec-value">${cls.max_power_watts || '-'}W</span>
                </div>
                <div class="detail-class-spec">
                  <span class="spec-label">Throttle</span>
                  <span class="spec-value ${cls.throttle_allowed ? 'yes' : 'no'}">${cls.throttle_allowed ? '✓ Yes' : '✗ No'}</span>
                </div>
                <div class="detail-class-spec">
                  <span class="spec-label">Pedal Assist</span>
                  <span class="spec-value">${cls.pedal_assist_required ? 'Required' : 'Optional'}</span>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Where Allowed
  if (j.where_allowed) {
    const wa = j.where_allowed;
    html += `
      <div class="detail-section">
        <h3 class="section-label">Where You Can Ride</h3>
        <div class="access-grid">
          ${createAccessRow('Roads', wa.roads)}
          ${createAccessRow('Bike Lanes', wa.bike_lanes)}
          ${createAccessRow('Bike Paths', wa.bike_paths)}
          ${createAccessRow('Multi-use Trails', wa.multi_use_trails)}
          ${createAccessRow('Sidewalks', wa.sidewalks)}
        </div>
        ${wa.notes ? `<p class="section-note">${wa.notes}</p>` : ''}
      </div>
    `;
  }

  // Requirements
  html += `
    <div class="detail-section">
      <h3 class="section-label">Requirements</h3>
      <div class="requirements-grid">
        ${createRequirementCard('Helmet', formatHelmetReq(j.helmet_requirements), getHelmetIcon(j.helmet_requirements))}
        ${createRequirementCard('Minimum Age', formatAgeReq(j.age_requirements), '👤')}
        ${createRequirementCard('License', j.licensing_registration?.license_required ? 'Required' : 'Not required', j.licensing_registration?.license_required ? '⚠️' : '✓')}
        ${createRequirementCard('Registration', j.licensing_registration?.registration_required ? 'Required' : 'Not required', j.licensing_registration?.registration_required ? '⚠️' : '✓')}
      </div>
      ${j.helmet_requirements?.notes ? `<p class="section-note">${j.helmet_requirements.notes}</p>` : ''}
      ${j.licensing_registration?.notes ? `<p class="section-note">${j.licensing_registration.notes}</p>` : ''}
    </div>
  `;

  // Equipment
  if (j.equipment_requirements) {
    const eq = j.equipment_requirements;
    html += `
      <div class="detail-section">
        <h3 class="section-label">Equipment Requirements</h3>
        <div class="equipment-list">
          ${createEquipmentItem('Lights', eq.lights_required)}
          ${createEquipmentItem('Reflectors', eq.reflectors_required)}
          ${createEquipmentItem('Bell / Horn', eq.bell_horn_required)}
          ${createEquipmentItem('Mirror', eq.mirror_required)}
        </div>
        ${eq.notes ? `<p class="section-note">${eq.notes}</p>` : ''}
      </div>
    `;
  }

  // Special Rules
  if (j.special_rules) {
    const sr = j.special_rules;
    const hasRules = sr.cargo_ebikes || sr.conversion_kits || sr.speed_pedelecs || sr.other;
    if (hasRules) {
      html += `
        <div class="detail-section">
          <h3 class="section-label">Special Rules</h3>
          <div class="special-rules">
            ${sr.cargo_ebikes ? `<div class="special-rule"><strong>Cargo E-bikes:</strong> ${sr.cargo_ebikes}</div>` : ''}
            ${sr.conversion_kits ? `<div class="special-rule"><strong>Conversion Kits:</strong> ${sr.conversion_kits}</div>` : ''}
            ${sr.speed_pedelecs ? `<div class="special-rule"><strong>Speed Pedelecs:</strong> ${sr.speed_pedelecs}</div>` : ''}
            ${sr.other ? `<div class="special-rule">${sr.other}</div>` : ''}
          </div>
        </div>
      `;
    }
  }

  // Notes
  if (j.notes) {
    html += `
      <div class="detail-section">
        <h3 class="section-label">Additional Notes</h3>
        <p class="section-note">${j.notes}</p>
      </div>
    `;
  }

  // Sources
  if (j.sources?.length > 0) {
    html += `
      <div class="detail-section">
        <h3 class="section-label">Official Sources</h3>
        <div class="sources-list">
          ${j.sources.map(s => `
            <a href="${s.url}" target="_blank" rel="noopener" class="source-link">
              📄 ${s.title}
            </a>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Last Updated
  html += `
    <div class="detail-footer">
      <p class="last-updated">
        Last updated: ${j.last_updated || 'Unknown'}
        ${j.effective_date ? ` · Effective: ${j.effective_date}` : ''}
      </p>
    </div>
  `;

  return html;
}

function createAccessRow(label, value) {
  const statusClass = getAccessStatusClass(value);
  const statusText = formatAccessStatus(value);
  return `
    <div class="access-row">
      <span class="access-label">${label}</span>
      <span class="access-value ${statusClass}">${statusText}</span>
    </div>
  `;
}

function getAccessStatusClass(value) {
  const classes = {
    'all_classes': 'allowed',
    'class_1_2': 'partial',
    'class_1_only': 'partial',
    'prohibited': 'prohibited',
    'varies_locally': 'varies',
  };
  return classes[value] || 'varies';
}

function formatAccessStatus(value) {
  const labels = {
    'all_classes': '✓ All classes',
    'class_1_2': 'Class 1 & 2 only',
    'class_1_only': 'Class 1 only',
    'prohibited': '✗ Prohibited',
    'varies_locally': '~ Varies locally',
  };
  return labels[value] || value || 'Not specified';
}

function createRequirementCard(label, value, icon) {
  return `
    <div class="requirement-card">
      <span class="requirement-icon">${icon}</span>
      <span class="requirement-label">${label}</span>
      <span class="requirement-value">${value}</span>
    </div>
  `;
}

function createEquipmentItem(label, required) {
  return `
    <div class="equipment-item">
      <span class="equipment-status ${required ? 'required' : 'optional'}">${required ? '✓' : '○'}</span>
      <span class="equipment-label">${label}</span>
      <span class="equipment-value">${required ? 'Required' : 'Not required'}</span>
    </div>
  `;
}

function formatHelmetReq(hr) {
  if (!hr) return 'Not specified';
  const labels = {
    'all_ages': 'All ages',
    'under_18': 'Under 18',
    'under_17': 'Under 17',
    'under_16': 'Under 16',
    'under_15': 'Under 15',
    'under_15_class_3': 'Under 15 (Class 3)',
    'under_12': 'Under 12',
    'none': 'Not required',
    'class_3_only': 'Class 3 only',
    'varies_locally': 'Varies locally'
  };
  return labels[hr.required] || hr.required || 'Not specified';
}

function getHelmetIcon(hr) {
  if (!hr) return '🪖';
  if (hr.required === 'none') return '✓';
  if (hr.required === 'all_ages') return '⚠️';
  return '🪖';
}

function formatAgeReq(ar) {
  if (!ar) return 'None';
  if (ar.minimum_age) return `${ar.minimum_age}+`;
  if (ar.minimum_age_class_3) return `${ar.minimum_age_class_3}+ (Class 3)`;
  return 'None';
}

// ========================================
// Compare Functionality
// ========================================
function handleCompareSelection(jurisdiction) {
  const id = jurisdiction.jurisdiction_id;
  const existingIndex = compareSelections.indexOf(id);

  if (existingIndex !== -1) {
    compareSelections[existingIndex] = null;
  } else {
    const emptyIndex = compareSelections.indexOf(null);
    if (emptyIndex !== -1) {
      compareSelections[emptyIndex] = id;
    } else {
      compareSelections[0] = id;
    }
  }

  updateCompareSlots();
  renderResults();

  if (compareSelections[0] && compareSelections[1]) {
    showComparison();
  } else {
    compareContent.innerHTML = '';
  }
}

function updateCompareSlots() {
  const slot1 = document.getElementById('compare-slot-1');
  const slot2 = document.getElementById('compare-slot-2');

  [slot1, slot2].forEach((slot, i) => {
    const id = compareSelections[i];
    if (id) {
      const j = getJurisdiction(id);
      slot.innerHTML = `
        <span class="slot-name">${j.jurisdiction_name}</span>
        <button class="slot-remove" onclick="event.stopPropagation(); removeCompareSelection(${i})">✕</button>
      `;
      slot.classList.add('filled');
    } else {
      slot.innerHTML = `<span class="slot-placeholder">Select ${i === 0 ? 'first' : 'second'} location</span>`;
      slot.classList.remove('filled');
    }
  });
}

function removeCompareSelection(index) {
  compareSelections[index] = null;
  updateCompareSlots();
  renderResults();
  compareContent.innerHTML = '';
}

function showComparison() {
  const j1 = getJurisdiction(compareSelections[0]);
  const j2 = getJurisdiction(compareSelections[1]);
  if (!j1 || !j2) return;

  const rows = [
    { label: 'Classification', v1: getClassificationLabel(j1.classification_system?.system_type), v2: getClassificationLabel(j2.classification_system?.system_type) },
    { label: 'Max Speed', v1: getMaxSpeed(j1), v2: getMaxSpeed(j2) },
    { label: 'Max Power', v1: getMaxPower(j1), v2: getMaxPower(j2) },
    { label: 'Throttle', v1: hasThrottle(j1), v2: hasThrottle(j2) },
    { label: 'Helmet', v1: formatHelmetReq(j1.helmet_requirements), v2: formatHelmetReq(j2.helmet_requirements) },
    { label: 'Min Age', v1: formatAgeReq(j1.age_requirements), v2: formatAgeReq(j2.age_requirements) },
    { label: 'License', v1: j1.licensing_registration?.license_required ? 'Required' : 'Not required', v2: j2.licensing_registration?.license_required ? 'Required' : 'Not required' },
    { label: 'Registration', v1: j1.licensing_registration?.registration_required ? 'Required' : 'Not required', v2: j2.licensing_registration?.registration_required ? 'Required' : 'Not required' },
    { label: 'Bike Paths', v1: formatAccessStatus(j1.where_allowed?.bike_paths), v2: formatAccessStatus(j2.where_allowed?.bike_paths) },
    { label: 'Sidewalks', v1: formatAccessStatus(j1.where_allowed?.sidewalks), v2: formatAccessStatus(j2.where_allowed?.sidewalks) },
  ];

  compareContent.innerHTML = `
    <table class="compare-table">
      <thead>
        <tr>
          <th></th>
          <th>${j1.jurisdiction_name}</th>
          <th>${j2.jurisdiction_name}</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(row => `
          <tr class="${row.v1 === row.v2 ? 'same' : 'different'}">
            <td class="compare-label">${row.label}</td>
            <td>${row.v1}</td>
            <td>${row.v2}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function hasThrottle(j) {
  if (!j.classification_system?.classes?.length) return '-';
  return j.classification_system.classes.some(c => c.throttle_allowed) ? 'Yes' : 'No';
}

// ========================================
// Stats
// ========================================
function updateStats() {
  const counts = {
    total: allJurisdictions.length,
    states: allJurisdictions.filter(j => j.jurisdiction_type === 'state').length,
    cities: allJurisdictions.filter(j => j.jurisdiction_type === 'city' || j.jurisdiction_type === 'district').length,
    countries: allJurisdictions.filter(j => j.jurisdiction_type === 'country').length
  };

  // Update hero stat
  const heroTotal = document.getElementById('stat-total-hero');
  if (heroTotal) heroTotal.textContent = counts.total;

  // Update stats section
  const statesEl = document.getElementById('stat-states');
  const citiesEl = document.getElementById('stat-cities');
  const countriesEl = document.getElementById('stat-countries');

  if (statesEl) statesEl.textContent = counts.states;
  if (citiesEl) citiesEl.textContent = counts.cities;
  if (countriesEl) countriesEl.textContent = counts.countries;
}

// ========================================
// Loading State
// ========================================
function showLoading() {
  resultsGrid.innerHTML = `
    <div class="loading-state">
      <div class="loading-spinner"></div>
      <p>Loading regulations database...</p>
    </div>
  `;
}

// ========================================
// Utilities
// ========================================
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Make functions available globally for inline handlers
window.showDetail = showDetail;
window.getJurisdiction = getJurisdiction;
window.removeCompareSelection = removeCompareSelection;
