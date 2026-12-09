(function () {
  'use strict';
  var cc = window.CareerConnect;
  if (!cc) return;
  var internships = [];
  cc.internships = internships;
  fetch('/api/internships')
    .then(function (response) { if (!response.ok) throw new Error('Could not load internships'); return response.json(); })
    .then(function (records) {
      internships = records.map(function (record) {
        return {
          id: record.id,
          title: record.title,
          company: record.company || 'Employer',
          initials: (record.company || 'E').split(' ').map(function (part) { return part[0]; }).join('').slice(0, 3),
          location: record.location || 'Location not specified',
          work: record.work_mode || 'Not specified',
          duration: record.description ? 'See posting' : 'Not specified',
          stipend: record.salary_min || 0,
          stipendLabel: record.salary_label || 'Not published',
          category: record.category === 'internship' ? 'Internship' : (record.category || 'Internship'),
          skills: record.skills || [],
          deadline: record.deadline || 'Not published',
          posted: 0,
          applicationUrl: record.application_url,
          description: record.description || '',
          sourceName: record.source_name,
          sourceUrl: record.source_url
        };
      });
      cc.internships = internships;
      document.dispatchEvent(new Event('careerconnect:internships-loaded'));
      var stat = document.querySelector('[data-demo-stat="internships"]');
      if (stat) stat.textContent = String(internships.length);
      renderFeatured();
      if (document.getElementById('internship-results') && typeof draw === 'function') draw();
      if (document.body.getAttribute('data-page') === 'job-details' && typeof cc.renderJobDetail === 'function') cc.renderJobDetail();
    })
    .catch(function () {
      var count = document.getElementById('internship-result-count');
      if (count) count.textContent = 'Internship listings are unavailable. Start the CareerConnect server to load verified opportunities.';
      if (featured) featured.innerHTML = cc.companyFallbackMarkup
        ? cc.companyFallbackMarkup('internships', 'Internship feed unavailable', 'Start the CareerConnect server to load source-linked opportunities. Explore these companies in the meantime.')
        : '<div class="empty-state"><strong>Internship feed unavailable</strong><p>Start the CareerConnect server to load source-linked opportunities.</p></div>';
      if (results) results.innerHTML = '<div class="empty-state"><strong>Could not load verified internships</strong><p>Check that the CareerConnect server is running, then refresh this page.</p></div>';
    });
  var internshipStat = document.querySelector('[data-demo-stat="internships"]');
  if (internshipStat) internshipStat.textContent = String(internships.length);
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }
  function companyLogoMarkup(company, fallback) {
    var path = cc.companyLogoPath(company);
    if (!path) return '<span class="company-logo company-logo-demo" aria-hidden="true">' + escapeHtml(fallback) + '</span>';
    return '<span class="company-logo company-logo-brand"><img src="' + path + '" alt="' + escapeHtml(company) + ' logo" width="48" height="40"></span>';
  }
  function getSaved() {
    var saved = cc.getStored('cc-saved-internships', []);
    return Array.isArray(saved) ? saved : [];
  }
  function cardMarkup(item) {
    var saved = getSaved().indexOf(item.id) !== -1;
    var detailLink = 'job-details.html?type=internship&role=' + encodeURIComponent(item.id);
    var actionLink = item.applicationUrl || detailLink;
    var actionLabel = item.applicationUrl ? 'Apply now' : 'View details';
    return '<article class="listing-card"><div><div class="card-top">' + companyLogoMarkup(item.company, item.initials) + '<button class="save-button ' + (saved ? 'is-saved' : '') + '" type="button" data-save-internship="' + escapeHtml(item.id) + '" aria-label="' + (saved ? 'Remove saved ' : 'Save ') + escapeHtml(item.title) + '" aria-pressed="' + saved + '"><span aria-hidden="true">' + (saved ? '♥' : '♡') + '</span></button></div><h3 class="card-title"><a href="' + detailLink + '">' + escapeHtml(item.title) + '</a></h3><p class="company-line">' + escapeHtml(item.company) + '</p>' +
      '<div class="meta-list"><span>⌖ ' + escapeHtml(item.location) + '</span><span>◷ ' + escapeHtml(item.work) + '</span><span>◷ ' + escapeHtml(item.duration) + '</span></div><div class="tag-row"><span class="tag tag-blue">' + escapeHtml(item.category) + '</span><span class="tag">Verified source</span>' + item.skills.map(function (skill) { return '<span class="tag">' + escapeHtml(skill) + '</span>'; }).join('') + '</div></div>' +
      '<div class="listing-actions"><span class="salary">' + escapeHtml(item.stipendLabel) + '<small>Stipend, if published</small></span><a class="button button-small" href="' + escapeHtml(actionLink) + '"' + (item.applicationUrl ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + actionLabel + '</a></div><div class="meta-list" style="grid-column:1/-1;margin-top:0"><span>Application deadline: ' + escapeHtml(item.deadline) + '</span></div></article>';
  }
  var featured = document.getElementById('featured-internships');
  function renderFeatured() {
    if (!featured) return;
    featured.innerHTML = internships.length
      ? internships.slice(0, 3).map(cardMarkup).join('')
      : (cc.companyFallbackMarkup
        ? cc.companyFallbackMarkup('internships', 'No verified internships are listed right now', 'Only source-linked listings appear here. Explore these companies while new opportunities are reviewed.')
        : '<div class="empty-state"><strong>No verified internships are listed right now</strong><p>Only source-linked listings appear here. If you have an official opportunity source, an administrator can import it for review.</p><a class="button button-secondary button-small" href="internships.html">Browse internships</a></div>');
  }
  renderFeatured();
  var results = document.getElementById('internship-results');
  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-save-internship]');
    if (!button) return;
    var id = button.getAttribute('data-save-internship');
    var saved = getSaved();
    if (saved.indexOf(id) !== -1) saved = saved.filter(function (item) { return item !== id; });
    else saved.push(id);
    if (cc.setStored('cc-saved-internships', saved)) {
      cc.showToast(saved.indexOf(id) !== -1 ? 'Internship saved to your demo dashboard.' : 'Internship removed from saved items.');
      if (results) draw();
      else renderFeatured();
      if (typeof cc.renderDashboard === 'function') cc.renderDashboard();
    }
  });
  if (!results) return;
  var controls = {
    location: document.getElementById('internship-location'),
    company: document.getElementById('internship-company'),
    category: document.getElementById('internship-category'),
    work: document.getElementById('internship-work'),
    duration: document.getElementById('internship-duration'),
    stipend: document.getElementById('internship-stipend'),
    sort: document.getElementById('internship-sort')
  };
  var count = document.getElementById('internship-result-count');
  var queryGroup = document.createElement('div');
  queryGroup.className = 'filter-group';
  queryGroup.innerHTML = '<label for="internship-query">Search</label><input id="internship-query" placeholder="Title, company or skill">';
  document.querySelector('.filter-panel').insertBefore(queryGroup, document.querySelector('.filter-panel').children[1]);
  var query = document.getElementById('internship-query');
  function getMatches() {
    var term = query.value.trim().toLowerCase();
    var location = controls.location.value.trim().toLowerCase();
    var filtered = internships.filter(function (item) {
      var searchable = [item.title, item.company, item.category].concat(item.skills).join(' ').toLowerCase();
      return (!term || searchable.indexOf(term) !== -1) &&
        (!location || item.location.toLowerCase().indexOf(location) !== -1 || item.work.toLowerCase().indexOf(location) !== -1) &&
        (!controls.company.value || item.company === controls.company.value) &&
        (!controls.category.value || item.category === controls.category.value) &&
        (!controls.work.value || item.work === controls.work.value) &&
        (!controls.duration.value || item.duration === controls.duration.value) &&
        (!controls.stipend.value || item.stipend >= Number(controls.stipend.value));
    });
    if (controls.sort.value === 'newest') filtered.sort(function (a, b) { return a.posted - b.posted; });
    return filtered;
  }
  function draw() {
    var filtered = getMatches();
    count.textContent = filtered.length + (filtered.length === 1 ? ' verified internship' : ' verified internships');
    results.innerHTML = filtered.length ? filtered.map(cardMarkup).join('') : '<div class="empty-state"><span class="empty-illustration" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m15.5 15.5 5 5"></path></svg></span><strong>No matching internships yet</strong><p>Try a different search or update your filters.</p><button class="button button-secondary button-small" id="empty-clear-internships" type="button">Clear filters</button></div>';
  }
  function clear() {
    query.value = '';
    Object.keys(controls).forEach(function (key) { controls[key].value = ''; });
    draw();
  }
  Object.keys(controls).forEach(function (key) {
    controls[key].addEventListener(controls[key].tagName === 'INPUT' ? 'input' : 'change', draw);
  });
  query.addEventListener('input', draw);
  document.getElementById('clear-internship-filters').addEventListener('click', clear);
  results.addEventListener('click', function (event) { if (event.target.closest('#empty-clear-internships')) clear(); });
  window.addEventListener('storage', draw);
  draw();
}());
