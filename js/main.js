(function () {
  'use strict';

  var page = document.body.getAttribute('data-page') || '';
  var header = document.getElementById('site-header');
  var footer = document.getElementById('site-footer');
  var favicon = document.createElement('link');
  favicon.rel = 'icon';
  favicon.type = 'image/png';
  favicon.href = 'assets/logos/careerconnect-mark.png';
  document.head.appendChild(favicon);

  var navItems = [
    ['Home', 'index.html', 'home'],
    ['Find Jobs', 'jobs.html', 'jobs'],
    ['Internships', 'internships.html', 'internships'],
    ['Companies', 'companies.html', 'companies'],
    ['Startups', 'startups.html', 'startups'],
    ['About Us', 'about.html', 'about']
  ];

  if (header) {
    var links = navItems.map(function (item) {
      var isCurrent = page === item[2] || (page === 'job-details' && item[2] === 'jobs');
      return '<a href="' + item[1] + '"' + (isCurrent ? ' aria-current="page"' : '') + '>' + item[0] + '</a>';
    }).join('');
    header.className = 'site-header';
    header.innerHTML = '<div class="container nav-wrap">' +
      '<a class="brand" href="index.html" aria-label="CareerConnect home"><img class="brand-mark" src="assets/logos/careerconnect-mark.png" alt=""><span class="brand-wordmark">Career<span>Connect</span></span></a>' +
      '<button class="menu-toggle" type="button" aria-label="Open navigation menu" aria-expanded="false"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>' +
      '<nav class="nav-links" aria-label="Main navigation">' + links +
      '<div class="nav-actions"><a class="nav-login" href="login.html">Log in</a><a class="button button-small" href="register.html">Create account</a></div></nav></div>';
    var toggle = header.querySelector('.menu-toggle');
    var nav = header.querySelector('.nav-links');
    toggle.addEventListener('click', function () {
      var expanded = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!expanded));
      toggle.setAttribute('aria-label', expanded ? 'Open navigation menu' : 'Close navigation menu');
      nav.classList.toggle('is-open', !expanded);
    });
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) {
        nav.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Open navigation menu');
      }
    });
  }

  if (footer) {
    footer.className = 'site-footer';
    footer.innerHTML = '<div class="container"><div class="footer-grid">' +
      '<div class="footer-about"><a class="brand brand-footer" href="index.html" aria-label="CareerConnect home"><img class="brand-full-logo" src="assets/logos/careerconnect-brand.png" alt="CareerConnect — Discover, Apply, Grow"></a><p>Explore verified company profiles and opportunities from public, source-linked listings.</p></div>' +
      '<div class="footer-col"><h4>Explore</h4><a href="jobs.html">Find jobs</a><a href="internships.html">Internships</a><a href="companies.html">Companies</a><a href="startups.html">Startups</a></div>' +
      '<div class="footer-col"><h4>CareerConnect</h4><a href="about.html">About us</a><a href="contact.html">Contact</a><a href="dashboard.html">Dashboard</a></div>' +
      '<div class="footer-col"><h4>Your account</h4><a href="login.html">Log in</a><a href="register.html">Create account</a><a href="apply.html">Demo application</a></div>' +
      '</div><div class="footer-bottom"><span>© <span data-current-year></span> CareerConnect</span><span>Source-linked listings · Demo account and application tracking</span><span>Designed by Sanjay</span></div></div>';
    footer.querySelector('[data-current-year]').textContent = new Date().getFullYear();
  }

  var toastTimer;
  window.CareerConnect = {
    apiBase: (function () {
      var meta = document.querySelector('meta[name="careerconnect-api-base"]');
      var value = meta ? meta.getAttribute('content') : '';
      return value ? value.trim().replace(/\/+$/, '') : '';
    })(),
    apiUrl: function (path) {
      var apiBase = window.CareerConnect.apiBase || '';
      if (!apiBase && /\.github\.io$/i.test(window.location.hostname)) {
        throw new Error('CareerConnect API is not configured for GitHub Pages. Set CAREERCONNECT_API_BASE and redeploy.');
      }
      return apiBase + path;
    },
    getCurrentUser: function (refresh) {
      if (!refresh && this.currentUserPromise) return this.currentUserPromise;
      this.currentUserPromise = fetch(this.apiUrl('/api/auth/me'), { credentials: 'include' })
        .then(function (response) { return response.ok ? response.json() : null; })
        .then(function (result) {
          window.CareerConnect.currentUser = result && result.user ? result.user : null;
          return window.CareerConnect.currentUser;
        })
        .catch(function () {
          window.CareerConnect.currentUser = null;
          return null;
        });
      return this.currentUserPromise;
    },
    loadSavedOpportunities: function () {
      var api = this;
      return this.getCurrentUser().then(function (user) {
        if (!user) {
          api.savedOpportunityIds = null;
          return [];
        }
        return fetch(api.apiUrl('/api/me/saved'), { credentials: 'include' })
          .then(function (response) {
            if (response.status === 401) { window.location.href = 'login.html'; throw new Error('Sign-in required'); }
            if (!response.ok) throw new Error('Could not load saved opportunities');
            return response.json();
          })
          .then(function (result) {
            api.savedOpportunityIds = (result.saved || []).map(function (item) { return item.opportunity_id; });
            return api.savedOpportunityIds;
          });
      });
    },
    toggleSavedOpportunity: function (opportunityId) {
      var api = this;
      return this.getCurrentUser().then(function (user) {
        if (!user) {
          window.location.href = 'login.html';
          return false;
        }
        return api.loadSavedOpportunities().then(function (savedIds) {
          var isSaved = savedIds.indexOf(opportunityId) !== -1;
          var options = isSaved
            ? { method: 'DELETE', credentials: 'include' }
            : { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ opportunity_id: opportunityId }) };
          var endpoint = api.apiUrl('/api/me/saved') + (isSaved ? '/' + encodeURIComponent(opportunityId) : '');
          return fetch(endpoint, options).then(function (response) {
            if (!response.ok) throw new Error('Could not update saved opportunities');
            return api.loadSavedOpportunities();
          }).then(function () { return !isSaved; });
        });
      });
    },
    companyLogoPath: function (name) {
      var logos = {
        Google: 'google.svg',
        Microsoft: 'microsoft.svg',
        Amazon: 'amazon.svg',
        Infosys: 'infosys.svg',
        TCS: 'tcs.svg',
        Wipro: 'wipro.svg',
        Zoho: 'zoho.svg',
        Accenture: 'accenture.svg',
        Freshworks: 'freshworks.svg',
        IBM: 'ibm.svg'
      };
      return logos[name] ? 'assets/logos/companies/' + logos[name] : '';
    },
    showToast: function (message) {
      var toast = document.getElementById('toast');
      if (!toast) return;
      toast.textContent = message;
      toast.classList.add('show');
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(function () { toast.classList.remove('show'); }, 3400);
    },
    getStored: function (key, fallback) {
      try {
        var value = window.localStorage.getItem(key);
        return value ? JSON.parse(value) : fallback;
      } catch (error) {
        this.showToast('Browser storage is unavailable. This demo cannot save your activity.');
        return fallback;
      }
    },
    setStored: function (key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (error) {
        this.showToast('Could not save this demo activity in browser storage.');
        return false;
      }
    },
    removeStored: function (key) {
      try {
        window.localStorage.removeItem(key);
        return true;
      } catch (error) {
        this.showToast('Could not clear this demo session from browser storage.');
        return false;
      }
    }
  };

  var navActions = header ? header.querySelector('.nav-actions') : null;
  if (navActions) {
    try {
      fetch(window.CareerConnect.apiUrl('/api/auth/me'), { credentials: 'include' })
        .then(function (response) {
          if (!response.ok) return null;
          return response.json();
        })
        .then(function (result) {
          if (!result || !result.user) return;
          var loginLink = navActions.querySelector('.nav-login');
          var accountLink = navActions.querySelector('.button');
          if (loginLink) {
            loginLink.textContent = 'Dashboard';
            loginLink.href = 'dashboard.html';
          }
          if (accountLink) {
            accountLink.textContent = 'Log out';
            accountLink.href = 'login.html';
            accountLink.addEventListener('click', function (event) {
              event.preventDefault();
              fetch(window.CareerConnect.apiUrl('/api/auth/logout'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: '{}'
              }).then(function (response) {
                if (!response.ok) throw new Error('Could not log out.');
                window.location.href = 'login.html';
              }).catch(function (error) {
                window.CareerConnect.showToast(error.message);
              });
            });
          }
        })
        .catch(function (error) {
          console.error('Could not check the current sign-in session.', error);
        });
    } catch (error) {
      console.error('Could not check the current sign-in session.', error);
    }
  }

  document.querySelectorAll('[data-demo-action]').forEach(function (element) {
    element.addEventListener('click', function (event) {
      event.preventDefault();
      window.CareerConnect.showToast(element.getAttribute('data-demo-action'));
    });
  });

  // Load the chatbot once on every page that includes the shared main script.
  // Resolve paths from main.js so they work from both the project root and
  // the GitHub Pages project subpath.
  var mainScript = document.currentScript;
  var assetBase = mainScript ? new URL('../', mainScript.src) : new URL('./', window.location.href);
  if (!document.getElementById('careerconnect-chatbot-loader')) {
    var chatbotStyles = document.createElement('link');
    chatbotStyles.rel = 'stylesheet';
    chatbotStyles.href = new URL('css/chatbot.css?v=2', assetBase).href;
    document.head.appendChild(chatbotStyles);

    var chatbotScript = document.createElement('script');
    chatbotScript.id = 'careerconnect-chatbot-loader';
    chatbotScript.src = new URL('js/chatbot.js?v=2', assetBase).href;
    chatbotScript.async = true;
    document.body.appendChild(chatbotScript);
  }
}());
