(function () {
  'use strict';
  var cc = window.CareerConnect;
  if (!cc) return;

  var companies = [
    { name: 'Internshala', industry: 'Internship Marketplace', location: 'India', description: 'Internship and entry-level jobs platform connecting students and graduates with organizations.', website: 'https://internshala.com/', careersUrl: 'https://internshala.com/internships/' },
    { name: 'Google', industry: 'Technology', location: 'Mountain View, California', description: 'Technology company focused on internet services, software, and cloud computing.', website: 'https://about.google/', careersUrl: 'https://careers.google.com/' },
    { name: 'Microsoft', industry: 'Software & Cloud', location: 'Redmond, Washington', description: 'Technology company developing software, cloud services, and devices.', website: 'https://www.microsoft.com/', careersUrl: 'https://careers.microsoft.com/' },
    { name: 'Amazon', industry: 'E-commerce & Cloud', location: 'Seattle, Washington', description: 'Company operating in e-commerce, cloud computing, and digital services.', website: 'https://www.aboutamazon.com/', careersUrl: 'https://www.amazon.jobs/' },
    { name: 'Infosys', industry: 'IT Services', location: 'Bengaluru, India', description: 'Global technology services and consulting company headquartered in Bengaluru.', website: 'https://www.infosys.com/', careersUrl: 'https://www.infosys.com/careers/' },
    { name: 'TCS', industry: 'IT Services', location: 'Mumbai, India', description: 'Tata Consultancy Services provides IT services, consulting, and business solutions.', website: 'https://www.tcs.com/', careersUrl: 'https://www.tcs.com/careers' },
    { name: 'Wipro', industry: 'IT Services & Consulting', location: 'Bengaluru, India', description: 'Technology services and consulting company headquartered in Bengaluru.', website: 'https://www.wipro.com/', careersUrl: 'https://careers.wipro.com/' },
    { name: 'Zoho', industry: 'Business Software', location: 'Chennai, India', description: 'Software company building online productivity and business applications.', website: 'https://www.zoho.com/', careersUrl: 'https://www.zoho.com/careers.html' },
    { name: 'Accenture', industry: 'Consulting & Technology', location: 'Dublin, Ireland', description: 'Global professional services company focused on consulting and technology services.', website: 'https://www.accenture.com/', careersUrl: 'https://www.accenture.com/careers' },
    { name: 'Freshworks', industry: 'Business Software', location: 'San Mateo, California', description: 'Software company providing customer and employee experience products.', website: 'https://www.freshworks.com/', careersUrl: 'https://www.freshworks.com/company/careers/' },
    { name: 'IBM', industry: 'Technology & AI', location: 'Armonk, New York', description: 'Technology company focused on software, consulting, cloud, and research.', website: 'https://www.ibm.com/', careersUrl: 'https://www.ibm.com/careers' }
  ];

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function jobCount(company) {
    var jobs = Array.isArray(cc.jobs) ? cc.jobs : [];
    return jobs.filter(function (job) { return job.company === company; }).length;
  }

  function internshipCount(company) {
    var internships = Array.isArray(cc.internships) ? cc.internships : [];
    return internships.filter(function (internship) { return internship.company === company; }).length;
  }

  function companyMarkup(company) {
    var initials = company.name.split(' ').map(function (part) { return part[0]; }).join('').slice(0, 3);
    var count = jobCount(company.name);
    var isInternshipProvider = company.name === 'Internshala';
    var providerCount = isInternshipProvider ? internshipCount(company.name) : count;
    var providerType = isInternshipProvider ? 'source-linked internship' : 'source-linked job';
    var providerTypePlural = isInternshipProvider ? 'source-linked internships' : 'source-linked jobs';
    var logo = cc.companyLogoPath(company.name);
    var destination = isInternshipProvider
      ? 'internships.html'
      : 'jobs.html?company=' + encodeURIComponent(company.name);
    return '<article class="company-card">' +
      '<div class="company-card-head"><span class="company-logo company-logo-brand">' +
      (logo ? '<img src="' + logo + '" alt="' + escapeHtml(company.name) + ' logo" width="48" height="40">' : '<span aria-hidden="true">' + escapeHtml(initials) + '</span>') +
      '</span><div><h3>' + escapeHtml(company.name) + '</h3><span class="tag tag-blue">' + escapeHtml(company.industry) + '</span></div></div>' +
      '<p>' + escapeHtml(company.description) + '</p><div class="meta-list"><span>⌖ ' + escapeHtml(company.location) + '</span></div>' +
      '<div class="company-jobs"><strong>' + providerCount + '</strong> ' + (providerCount === 1 ? providerType : providerTypePlural) + '</div>' +
      '<span class="company-profile-note">Company profile · hiring relationship not implied</span>' +
      '<div class="company-card-actions"><a class="button button-secondary button-small" href="' + escapeHtml(company.careersUrl || company.website) + '" target="_blank" rel="noopener noreferrer">Official careers ↗</a> <a class="text-link" href="' + destination + '">Explore listings</a></div></article>';
  }

  cc.companyFallbackMarkup = function (type, title, description) {
    var featuredCompanies = type === 'internships'
      ? companies.filter(function (company) {
        return ['Internshala', 'Google', 'Infosys'].indexOf(company.name) !== -1;
      })
      : companies.filter(function (company) {
        return company.name !== 'Internshala';
      }).slice(0, 3);
    return '<div class="featured-company-message"><strong>' + escapeHtml(title) + '</strong><p>' + escapeHtml(description) + '</p></div>' +
      featuredCompanies.map(companyMarkup).join('');
  };

  function renderCompanies() {
    var stat = document.querySelector('[data-demo-stat="companies"]');
    if (stat) stat.textContent = String(companies.length);

    var strip = document.getElementById('company-logo-strip');
    if (strip) {
      strip.innerHTML = companies.map(function (company) {
        var logo = cc.companyLogoPath(company.name);
        return '<a class="company-tile" href="' + escapeHtml(company.website) + '" target="_blank" rel="noopener noreferrer" aria-label="Visit ' + escapeHtml(company.name) + ' official website">' +
          '<span class="company-logo company-logo-brand">' + (logo ? '<img src="' + logo + '" alt="" width="32" height="28">' : '') + '</span>' +
          escapeHtml(company.name) + '</a>';
      }).join('');
    }

    var homeCompanies = document.getElementById('home-companies');
    if (homeCompanies) homeCompanies.innerHTML = companies.slice(0, 4).map(companyMarkup).join('');

    var directory = document.getElementById('company-directory');
    if (directory) {
      directory.innerHTML = companies.map(companyMarkup).join('');
      var count = document.getElementById('company-directory-count');
      if (count) count.textContent = companies.length + (companies.length === 1 ? ' company profile' : ' company profiles');
    }
  }

  renderCompanies();
  document.addEventListener('careerconnect:jobs-loaded', renderCompanies);
  document.addEventListener('careerconnect:internships-loaded', renderCompanies);
  fetch('/api/companies')
    .then(function (response) {
      if (!response.ok) throw new Error('Company API request failed');
      return response.json();
    })
    .then(function (records) {
      if (!Array.isArray(records) || !records.length) return;
      records.forEach(function (record) {
        if (!record.name) return;
        var existing = companies.find(function (company) {
          return company.name.toLowerCase() === record.name.toLowerCase();
        });
        if (existing) {
          Object.assign(existing, {
            description: record.description || existing.description,
            industry: record.industry || existing.industry,
            location: record.headquarters || existing.location,
            website: record.website || existing.website,
            careersUrl: record.careers_url || existing.careersUrl
          });
        } else {
          companies.push({
            name: record.name,
            industry: record.industry || 'Industry not provided',
            location: record.headquarters || 'Headquarters not provided',
            description: record.description || 'Company information from a public source.',
            website: record.website || '',
            careersUrl: record.careers_url || '',
            logoUrl: record.logo_url || ''
          });
        }
      });
      renderCompanies();
    })
    .catch(function () {
      var count = document.getElementById('company-directory-count');
      if (count) count.textContent = companies.length + ' company profiles · live directory unavailable';
    });
}());
