(function () {
  'use strict';
  var cc = window.CareerConnect;
  if (!cc) return;
  var page = document.body.getAttribute('data-page') || '';

  var jobs = [];
  cc.jobs = jobs;
  fetch('/api/jobs')
    .then(function (response) { if (!response.ok) throw new Error('Could not load jobs'); return response.json(); })
    .then(function (records) {
      jobs = records.map(function (record) {
        return {
          id: record.id,
          title: record.title,
          company: record.company || 'Employer',
          initials: (record.company || 'E').split(' ').map(function (part) { return part[0]; }).join('').slice(0, 3),
          location: record.location || 'Location not specified',
          arrangement: record.work_mode || 'Not specified',
          salary: record.salary_min || 0,
          salaryLabel: record.salary_label || 'Not published',
          category: record.category === 'job' ? 'Technology' : (record.category || 'Technology'),
          experience: record.experience || 'Experience not specified',
          type: record.employment_type || 'Full-time',
          skills: record.skills || [],
          posted: record.posting_date ? 0 : 0,
          postedDate: record.posting_date || '',
          applicationUrl: record.application_url,
          description: record.description || '',
          sourceName: record.source_name,
          sourceUrl: record.source_url,
          verified: record.verified
        };
      });
      cc.jobs = jobs;
      document.dispatchEvent(new Event('careerconnect:jobs-loaded'));
      var stat = document.querySelector('[data-demo-stat="jobs"]');
      if (stat) stat.textContent = String(jobs.length);
      if (typeof renderFeatured === 'function') renderFeatured();
      var results = document.getElementById('job-results');
      if (results && typeof drawResults === 'function') drawResults();
      if (page === 'job-details') renderJobDetail();
    })
    .catch(function () {
      var count = document.getElementById('job-result-count');
      if (count) count.textContent = 'Job listings are unavailable. Start the CareerConnect server to load verified opportunities.';
      var results = document.getElementById('job-results');
      if (results) results.innerHTML = '<div class="empty-state"><strong>Could not load verified jobs</strong><p>Check that the CareerConnect server is running, then refresh this page.</p></div>';
      var featured = document.getElementById('featured-jobs');
      if (featured) featured.innerHTML = cc.companyFallbackMarkup
        ? cc.companyFallbackMarkup('jobs', 'Job feed unavailable', 'Start the CareerConnect server to load source-linked opportunities. Explore these companies in the meantime.')
        : '<div class="empty-state"><strong>Job feed unavailable</strong><p>Start the CareerConnect server to load source-linked opportunities.</p></div>';
      if (page === 'job-details') {
        var detail = document.querySelector('.detail-main');
        if (detail) detail.innerHTML = '<div class="empty-state"><strong>Opportunity details unavailable</strong><p>Start the CareerConnect server, then open a verified opportunity from the jobs list.</p></div>';
      }
    });
  var jobStat = document.querySelector('[data-demo-stat="jobs"]');
  if (jobStat) jobStat.textContent = String(jobs.length);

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
    var value = cc.getStored('cc-saved-jobs', []);
    return Array.isArray(value) ? value : [];
  }

  function cardMarkup(job, listing) {
    var saved = getSaved().indexOf(job.id) !== -1;
    var link = 'job-details.html?role=' + encodeURIComponent(job.id);
    var actionLink = job.applicationUrl || link;
    var actionLabel = job.applicationUrl ? 'Apply now' : 'View details';
    return '<article class="' + (listing ? 'listing-card' : 'opportunity-card') + '">' +
      '<div><div class="card-top">' + companyLogoMarkup(job.company, job.initials) +
      '<button class="save-button ' + (saved ? 'is-saved' : '') + '" type="button" data-save-job="' + escapeHtml(job.id) + '" aria-label="' + (saved ? 'Remove saved ' : 'Save ') + escapeHtml(job.title) + '" aria-pressed="' + saved + '"><span aria-hidden="true">' + (saved ? '♥' : '♡') + '</span></button>' +
      '</div><h3 class="card-title"><a href="' + link + '">' + escapeHtml(job.title) + '</a></h3><p class="company-line"><a href="jobs.html?company=' + encodeURIComponent(job.company) + '">' + escapeHtml(job.company) + '</a></p>' +
      '<div class="meta-list"><span>⌖ ' + escapeHtml(job.location) + '</span><span>◷ ' + escapeHtml(job.type) + '</span><span>✦ ' + escapeHtml(job.experience) + '</span><span>◷ Posted ' + (job.posted === 0 ? 'today' : job.posted + (job.posted === 1 ? ' day ago' : ' days ago')) + '</span></div>' +
      '<div class="tag-row"><span class="tag tag-blue">' + escapeHtml(job.category) + '</span><span class="tag">Verified source</span>' + job.skills.map(function (skill) { return '<span class="tag">' + escapeHtml(skill) + '</span>'; }).join('') + '</div>' +
      '</div><div class="' + (listing ? 'listing-actions' : 'card-bottom') + '"><span class="salary">' + escapeHtml(job.salaryLabel) + '<small>Salary, if published</small></span><a class="button button-small" href="' + escapeHtml(actionLink) + '"' + (job.applicationUrl ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + actionLabel + '</a></div></article>';
  }

  function renderFeatured() {
    var featured = document.getElementById('featured-jobs');
    if (featured) featured.innerHTML = jobs.length
      ? jobs.slice(0, 3).map(function (job) { return cardMarkup(job, false); }).join('')
      : (cc.companyFallbackMarkup
        ? cc.companyFallbackMarkup('jobs', 'No verified jobs are listed right now', 'Explore these companies and their official careers pages while new opportunities are reviewed.')
        : '');
    var recommendations = document.getElementById('dashboard-recommendations');
    if (recommendations) recommendations.innerHTML = jobs.slice(0, 3).map(function (job) { return cardMarkup(job, false); }).join('');
  }

  function renderJobDetail() {
    var detailParams = new URLSearchParams(window.location.search);
    var roleId = detailParams.get('role');
    if (detailParams.get('type') === 'internship') {
      var internship = Array.isArray(cc.internships) && cc.internships.find(function (item) { return item.id === roleId; });
      var internshipMain = document.querySelector('.detail-main');
      var internshipAside = document.querySelector('.detail-aside');
      if (!internshipMain || !internshipAside) return;
      if (!internship) {
        internshipMain.innerHTML = '<div class="empty-state"><strong>Internship listing unavailable</strong><p>This opportunity is not in the current verified feed.</p><a class="button button-secondary button-small" href="internships.html">Browse internships</a></div>';
        internshipAside.innerHTML = '';
        return;
      }
      var internshipSkills = internship.skills.map(function (skill) { return '<span class="tag">' + escapeHtml(skill) + '</span>'; }).join('');
      internshipMain.innerHTML = '<header class="detail-heading">' + companyLogoMarkup(internship.company, internship.initials) + '<div><h2>' + escapeHtml(internship.title) + '</h2><p>' + escapeHtml(internship.company) + ' · ' + escapeHtml(internship.location) + ' · ' + escapeHtml(internship.work) + '</p></div></header>' +
        '<h3>About the internship</h3><p>' + escapeHtml(internship.description.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() || 'The source did not provide an internship description.') + '</p>' +
        '<h3>Skills</h3><div class="tag-row">' + (internshipSkills || '<span class="demo-note">Not provided by source</span>') + '</div>' +
        '<p class="demo-note">Source: ' + escapeHtml(internship.sourceName || 'Public job feed') + (internship.sourceUrl ? ' · <a href="' + escapeHtml(internship.sourceUrl) + '" target="_blank" rel="noopener noreferrer">View original posting ↗</a>' : '') + '</p>';
      internshipAside.innerHTML = '<h3>Internship overview</h3><div class="detail-fact"><small>Stipend</small><strong>' + escapeHtml(internship.stipendLabel || 'Not published') + '</strong></div><div class="detail-fact"><small>Duration</small><strong>' + escapeHtml(internship.duration) + '</strong></div><div class="detail-fact"><small>Work arrangement</small><strong>' + escapeHtml(internship.work) + ' · ' + escapeHtml(internship.location) + '</strong></div><div class="detail-fact"><small>Application deadline</small><strong>' + escapeHtml(internship.deadline) + '</strong></div>' + (internship.applicationUrl ? '<a class="button" href="' + escapeHtml(internship.applicationUrl) + '" target="_blank" rel="noopener noreferrer">Apply on employer site <span aria-hidden="true">→</span></a>' : '<p class="demo-note">No application link supplied by the source.</p>');
      var backLink = document.querySelector('.page-hero .text-link');
      if (backLink) {
        backLink.href = 'internships.html';
        backLink.textContent = '← Back to internships';
      }
      cc.renderJobDetail = renderJobDetail;
      document.title = internship.title + ' | CareerConnect';
      return;
    }
    var job = jobs.find(function (item) { return item.id === roleId; });
    var main = document.querySelector('.detail-main');
    var aside = document.querySelector('.detail-aside');
    if (!main || !aside) return;
    if (!job) {
      main.innerHTML = '<div class="empty-state"><strong>Job listing unavailable</strong><p>This opportunity is not in the current verified feed.</p><a class="button button-secondary button-small" href="jobs.html">Browse jobs</a></div>';
      aside.innerHTML = '';
      return;
    }
    var skills = job.skills.map(function (skill) { return '<span class="tag">' + escapeHtml(skill) + '</span>'; }).join('');
    main.innerHTML = '<header class="detail-heading">' + companyLogoMarkup(job.company, job.initials) + '<div><h2>' + escapeHtml(job.title) + '</h2><p>' + escapeHtml(job.company) + ' · ' + escapeHtml(job.location) + ' · ' + escapeHtml(job.arrangement) + '</p></div></header>' +
      '<h3>About the role</h3><p>' + escapeHtml(job.description.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() || 'The source did not provide a role description.') + '</p>' +
      '<h3>Skills</h3><div class="tag-row">' + (skills || '<span class="demo-note">Not provided by source</span>') + '</div>' +
      '<p class="demo-note">Source: ' + escapeHtml(job.sourceName || 'Public job feed') + (job.sourceUrl ? ' · <a href="' + escapeHtml(job.sourceUrl) + '" target="_blank" rel="noopener noreferrer">View original posting ↗</a>' : '') + '</p>';
    aside.innerHTML = '<h3>Role overview</h3><div class="detail-fact"><small>Salary range</small><strong>' + escapeHtml(job.salaryLabel) + '</strong></div><div class="detail-fact"><small>Experience</small><strong>' + escapeHtml(job.experience) + '</strong></div><div class="detail-fact"><small>Employment type</small><strong>' + escapeHtml(job.type) + '</strong></div><div class="detail-fact"><small>Work arrangement</small><strong>' + escapeHtml(job.arrangement) + ' · ' + escapeHtml(job.location) + '</strong></div><div class="detail-fact"><small>Posting date</small><strong>' + escapeHtml(job.postedDate || 'Not provided') + '</strong></div>' + (job.applicationUrl ? '<a class="button" href="' + escapeHtml(job.applicationUrl) + '" target="_blank" rel="noopener noreferrer">Apply on employer site <span aria-hidden="true">→</span></a>' : '<p class="demo-note">No application link supplied by the source.</p>') + '<p class="demo-note" style="margin-top:13px">Check the original posting for current status.</p>';
    document.title = job.title + ' | CareerConnect';
  }

  cc.renderJobDetail = renderJobDetail;
  cc.renderDashboard = renderDashboard;
  window.addEventListener('storage', function () {
    renderFeatured();
    renderDashboard();
  });
  document.addEventListener('change', function (event) {
    var select = event.target.closest('[data-application-status]');
    if (!select) return;
    var applications = cc.getStored('cc-applications', []);
    var index = Number(select.getAttribute('data-application-status'));
    if (!Array.isArray(applications) || !applications[index]) return;
    applications[index].status = select.value;
    if (cc.setStored('cc-applications', applications)) {
      select.className = 'status' +
        (select.value === 'Under Review' ? ' review' : '') +
        (select.value === 'Shortlisted' ? ' accepted' : '') +
        (select.value === 'Rejected' ? ' rejected' : '');
      cc.showToast('Demo application status updated locally.');
    }
  });

  var results = document.getElementById('job-results');
  if (!results) {
    renderFeatured();
    if (page === 'job-details') renderJobDetail();
    document.addEventListener('click', handleBookmark);
    var homeSearch = document.getElementById('home-search');
    if (homeSearch) homeSearch.addEventListener('submit', function (event) {
      event.preventDefault();
      var data = new FormData(homeSearch);
      var params = new URLSearchParams();
      if (data.get('query')) params.set('q', data.get('query'));
      if (data.get('location')) params.set('location', data.get('location'));
      window.location.href = 'jobs.html' + (params.toString() ? '?' + params.toString() : '');
    });
    renderDashboard();
    return;
  }

  var controls = {
    location: document.getElementById('job-location'),
    category: document.getElementById('job-category'),
    salary: document.getElementById('job-salary'),
    experience: document.getElementById('job-experience'),
    type: document.getElementById('job-type'),
    sort: document.getElementById('job-sort')
  };
  var count = document.getElementById('job-result-count');
  var visibleLimit = 5;
  var params = new URLSearchParams(window.location.search);
  var queryField = document.createElement('input');
  queryField.type = 'search';
  queryField.id = 'job-query';
  queryField.placeholder = 'Search title, company or skill';
  queryField.setAttribute('aria-label', 'Search job listings');
  queryField.value = params.get('q') || params.get('company') || '';
  var queryGroup = document.createElement('div');
  queryGroup.className = 'filter-group';
  var queryLabel = document.createElement('label');
  queryLabel.htmlFor = 'job-query';
  queryLabel.textContent = 'Search';
  queryGroup.appendChild(queryLabel);
  queryGroup.appendChild(queryField);
  document.querySelector('.filter-panel').insertBefore(queryGroup, document.querySelector('.filter-panel').children[1]);
  if (params.get('location')) controls.location.value = params.get('location');
  if (params.get('category')) controls.category.value = params.get('category');

  function matchingJobs() {
    var query = queryField.value.trim().toLowerCase();
    var location = controls.location.value.trim().toLowerCase();
    var filtered = jobs.filter(function (job) {
      var searchable = [job.title, job.company, job.category].concat(job.skills).join(' ').toLowerCase();
      return (!query || searchable.indexOf(query) !== -1) &&
        (!location || job.location.toLowerCase().indexOf(location) !== -1 || job.arrangement.toLowerCase().indexOf(location) !== -1) &&
        (!controls.category.value || job.category === controls.category.value) &&
        (!controls.salary.value || job.salary >= Number(controls.salary.value)) &&
        (!controls.experience.value || job.experience === controls.experience.value) &&
        (!controls.type.value || job.type === controls.type.value);
    });
    if (controls.sort.value === 'newest') filtered.sort(function (a, b) { return a.posted - b.posted; });
    return filtered;
  }

  function drawResults() {
    var filtered = matchingJobs();
    var shown = filtered.slice(0, visibleLimit);
    count.textContent = filtered.length + (filtered.length === 1 ? ' verified opportunity' : ' verified opportunities');
    results.innerHTML = shown.length ? shown.map(function (job) { return cardMarkup(job, true); }).join('') : '<div class="empty-state"><span class="empty-illustration" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m15.5 15.5 5 5"></path></svg></span><strong>No matching opportunities yet</strong><p>Try a different title, location or filter.</p><button class="button button-secondary button-small" type="button" id="empty-clear-filters">Clear filters</button></div>';
    var more = document.getElementById('load-more-jobs');
    if (more) more.remove();
    if (filtered.length > visibleLimit) {
      more = document.createElement('button');
      more.id = 'load-more-jobs';
      more.className = 'button button-secondary';
      more.type = 'button';
      more.textContent = 'Load more opportunities';
      more.style.marginTop = '18px';
      more.addEventListener('click', function () { visibleLimit += 5; drawResults(); });
      results.after(more);
    }
  }

  function clearFilters() {
    queryField.value = '';
    Object.keys(controls).forEach(function (key) { controls[key].value = ''; });
    visibleLimit = 5;
    drawResults();
  }
  document.querySelectorAll('#job-location,#job-category,#job-salary,#job-experience,#job-type,#job-sort,#job-query').forEach(function (control) {
    control.addEventListener(control.tagName === 'INPUT' ? 'input' : 'change', function () { visibleLimit = 5; drawResults(); });
  });
  document.getElementById('clear-job-filters').addEventListener('click', clearFilters);
  results.addEventListener('click', function (event) { if (event.target.closest('#empty-clear-filters')) clearFilters(); });
  document.addEventListener('click', handleBookmark);
  window.addEventListener('storage', drawResults);
  drawResults();

  function handleBookmark(event) {
    var button = event.target.closest('[data-save-job]');
    if (!button) return;
    var id = button.getAttribute('data-save-job');
    var saved = getSaved();
    if (saved.indexOf(id) !== -1) saved = saved.filter(function (item) { return item !== id; });
    else saved.push(id);
    if (cc.setStored('cc-saved-jobs', saved)) {
      cc.showToast(saved.indexOf(id) !== -1 ? 'Opportunity saved to your demo dashboard.' : 'Opportunity removed from saved items.');
      renderFeatured();
      renderDashboard();
      if (results) drawResults();
    }
  }

  function renderDashboard() {
    var savedCount = document.getElementById('saved-count');
    if (!savedCount) return;
    var profile = cc.getStored('cc-demo-profile', {});
    if (!profile || typeof profile !== 'object') profile = {};
    var welcome = document.querySelector('.dashboard-head h1');
    if (welcome && profile && profile.name) welcome.textContent = 'Welcome back, ' + profile.name;
    var profileForm = document.getElementById('profile-form');
    if (profileForm && !profileForm.dataset.loaded) {
      ['name', 'email', 'phone', 'location', 'skills', 'portfolio'].forEach(function (name) {
        if (profileForm.elements[name]) profileForm.elements[name].value = profile[name] || '';
      });
      profileForm.dataset.loaded = 'true';
    }
    var profileFields = ['name', 'email', 'phone', 'location', 'skills', 'portfolio'];
    var completion = Math.round(profileFields.filter(function (name) { return String(profile[name] || '').trim(); }).length / profileFields.length * 100);
    var completionText = document.getElementById('profile-completion');
    if (completionText) completionText.textContent = completion + '%';
    var completionLabel = document.getElementById('profile-completion-label');
    if (completionLabel) completionLabel.textContent = completion + '% complete based on the profile fields below.';
    var progress = document.querySelector('.profile-progress span');
    if (progress) progress.style.width = completion + '%';
    var profileSummary = document.getElementById('profile-summary');
    if (profileSummary) profileSummary.textContent = profile.name || 'Add your name to your demo profile';
    var savedIds = getSaved();
    var savedJobs = jobs.filter(function (job) { return savedIds.indexOf(job.id) !== -1; });
    var savedInternshipIds = cc.getStored('cc-saved-internships', []);
    if (!Array.isArray(savedInternshipIds)) savedInternshipIds = [];
    var internships = Array.isArray(cc.internships) ? cc.internships : [];
    var savedInternships = internships.filter(function (item) { return savedInternshipIds.indexOf(item.id) !== -1; });
    savedCount.textContent = savedJobs.length + savedInternships.length;
    var savedContainer = document.getElementById('saved-opportunities');
    if (savedContainer) savedContainer.innerHTML = savedJobs.length ? savedJobs.map(function (job) {
      var detailLink = 'job-details.html?role=' + encodeURIComponent(job.id);
      return '<div class="history-row"><div><strong><a href="' + detailLink + '">' + escapeHtml(job.title) + '</a></strong><small>' + escapeHtml(job.company) + ' · ' + escapeHtml(job.location) + '</small></div><button class="save-button is-saved" data-save-job="' + escapeHtml(job.id) + '" aria-label="Remove saved ' + escapeHtml(job.title) + '" aria-pressed="true" type="button">♥</button></div>';
    }).join('') : '<div class="empty-state"><strong>No saved jobs yet</strong><p>Save a job with its bookmark to find it here.</p><a class="button button-secondary button-small" href="jobs.html">Browse jobs</a></div>';
    var savedInternshipContainer = document.getElementById('saved-internships');
    if (savedInternshipContainer) savedInternshipContainer.innerHTML = savedInternships.length ? savedInternships.map(function (item) {
      var detailLink = 'job-details.html?type=internship&role=' + encodeURIComponent(item.id);
      return '<div class="history-row"><div><strong><a href="' + detailLink + '">' + escapeHtml(item.title) + '</a></strong><small>' + escapeHtml(item.company) + ' · ' + escapeHtml(item.location) + '</small></div><button class="save-button is-saved" data-save-internship="' + escapeHtml(item.id) + '" aria-label="Remove saved ' + escapeHtml(item.title) + '" aria-pressed="true" type="button">♥</button></div>';
    }).join('') : '<div class="empty-state"><strong>No saved internships yet</strong><p>Save an internship with its bookmark to find it here.</p><a class="button button-secondary button-small" href="internships.html">Browse internships</a></div>';
    var applications = cc.getStored('cc-applications', []);
    var applicationCount = document.getElementById('application-count');
    var history = document.getElementById('application-history');
    if (applicationCount) applicationCount.textContent = Array.isArray(applications) ? applications.length : 0;
    if (history) {
      history.innerHTML = Array.isArray(applications) && applications.length ? applications.map(function (item, index) {
        var status = ['Submitted', 'Under Review', 'Shortlisted', 'Rejected'].indexOf(item.status) === -1 ? 'Submitted' : item.status;
        var statusClass = status === 'Under Review' ? ' review' : (status === 'Shortlisted' ? ' accepted' : (status === 'Rejected' ? ' rejected' : ''));
        var statusOptions = ['Submitted', 'Under Review', 'Shortlisted', 'Rejected'].map(function (option) {
          return '<option' + (option === status ? ' selected' : '') + '>' + option + '</option>';
        }).join('');
        return '<div class="application-history-row"><div class="application-history-main"><strong>' + escapeHtml(item.role || 'Demo application') + '</strong><small>' + escapeHtml(item.company || 'CareerConnect') + ' · ' + escapeHtml(item.date || '') + '</small><details><summary>View application details</summary><div class="application-details"><p><strong>Applicant:</strong> ' + escapeHtml(item.name || 'Not provided') + '</p><p><strong>Email:</strong> ' + escapeHtml(item.email || 'Not provided') + '</p><p><strong>Skills:</strong> ' + escapeHtml(item.skills || 'Not provided') + '</p><p><strong>Resume:</strong> ' + escapeHtml(item.resumeName || 'Not provided') + '</p></div></details></div><label class="application-status">Demo status <select data-application-status="' + index + '" class="status' + statusClass + '">' + statusOptions + '</select></label></div>';
      }).reverse().join('') : '<div class="empty-state"><strong>No demo applications yet</strong><p>Applications you prepare in this browser will appear here.</p><a class="button button-secondary button-small" href="jobs.html">Explore jobs</a></div>';
    }
  }
}());
