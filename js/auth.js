(function () {
  'use strict';
  var cc = window.CareerConnect;
  if (!cc) return;

  document.querySelectorAll('[data-password-toggle]').forEach(function (button) {
    button.addEventListener('click', function () {
      var input = button.parentElement.querySelector('input');
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.textContent = show ? 'Hide' : 'Show';
      button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });

  function error(input, message) {
    var field = input.closest('.field');
    field.classList.toggle('invalid', Boolean(message));
    field.querySelector('.field-error').textContent = message || '';
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }
  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  }

  var login = document.getElementById('login-form');
  if (login) login.addEventListener('submit', function (event) {
    event.preventDefault();
    var email = login.elements.email;
    var password = login.elements.password;
    var valid = true;
    if (!validEmail(email.value)) { error(email, 'Enter a valid email address.'); valid = false; } else error(email, '');
    if (password.value.length < 8) { error(password, 'Password must be at least 8 characters.'); valid = false; } else error(password, '');
    if (!valid) {
      login.querySelector('[aria-invalid="true"]').focus();
      return;
    }
    var profile = cc.getStored('cc-demo-profile', {});
    if (!profile || typeof profile !== 'object') profile = {};
    profile.email = email.value.trim();
    if (!profile.name) profile.name = email.value.trim().split('@')[0];
    if (!cc.setStored('cc-demo-profile', profile)) return;
    if (!cc.setStored('cc-demo-session', { email: profile.email, remember: Boolean(login.elements.remember.checked), signedInAt: new Date().toISOString() })) return;
    cc.showToast('Demo sign-in complete. No real authentication service is connected.');
    window.setTimeout(function () { window.location.href = 'dashboard.html'; }, 650);
  });

  var register = document.getElementById('register-form');
  if (register) register.addEventListener('submit', function (event) {
    event.preventDefault();
    var name = register.elements.name;
    var email = register.elements.email;
    var phone = register.elements.phone;
    var password = register.elements.password;
    var confirm = register.elements.confirm;
    var valid = true;
    [[name, name.value.trim() ? '' : 'Enter your full name.'],
      [email, validEmail(email.value) ? '' : 'Enter a valid email address.'],
      [phone, /^[+()\d.\-\s]{7,20}$/.test(phone.value.trim()) ? '' : 'Enter a valid phone number.'],
      [password, password.value.length >= 8 ? '' : 'Use at least 8 characters.'],
      [confirm, confirm.value === password.value && confirm.value ? '' : 'Passwords must match.']
    ].forEach(function (entry) {
      error(entry[0], entry[1]);
      if (entry[1]) valid = false;
    });
    var terms = register.elements.terms;
    var termsError = document.getElementById('register-terms-error');
    if (!terms.checked) {
      terms.setAttribute('aria-invalid', 'true');
      if (termsError) termsError.textContent = 'Accept the demo terms to continue.';
      valid = false;
    } else {
      terms.setAttribute('aria-invalid', 'false');
      if (termsError) termsError.textContent = '';
    }
    if (!valid) {
      var invalid = register.querySelector('[aria-invalid="true"]');
      if (invalid) invalid.focus();
      return;
    }
    var profile = { name: name.value.trim(), email: email.value.trim(), phone: phone.value.trim(), location: '', skills: '', portfolio: '' };
    if (!cc.setStored('cc-demo-profile', profile)) return;
    if (!cc.setStored('cc-demo-session', { email: profile.email, remember: true, signedInAt: new Date().toISOString() })) return;
    cc.showToast('Demo profile saved in this browser. No real account was created.');
    window.setTimeout(function () { window.location.href = 'dashboard.html'; }, 650);
  });

  var profileForm = document.getElementById('profile-form');
  if (profileForm) profileForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var name = profileForm.elements.name;
    var email = profileForm.elements.email;
    var phone = profileForm.elements.phone;
    var portfolio = profileForm.elements.portfolio;
    var valid = true;
    if (!name.value.trim()) { error(name, 'Enter your full name.'); valid = false; } else error(name, '');
    if (!validEmail(email.value)) { error(email, 'Enter a valid email address.'); valid = false; } else error(email, '');
    if (phone.value.trim() && !/^[+()\d.\-\s]{7,20}$/.test(phone.value.trim())) { error(phone, 'Enter a valid phone number.'); valid = false; } else error(phone, '');
    if (portfolio.value.trim()) {
      try {
        var portfolioUrl = new URL(portfolio.value);
        if (portfolioUrl.protocol !== 'http:' && portfolioUrl.protocol !== 'https:') throw new Error('Unsupported protocol');
        error(portfolio, '');
      } catch (validationError) {
        error(portfolio, 'Enter a valid URL starting with https://.');
        valid = false;
      }
    } else error(portfolio, '');
    if (!valid) {
      var firstInvalid = profileForm.querySelector('[aria-invalid="true"]');
      if (firstInvalid) firstInvalid.focus();
      return;
    }
    var profile = {
      name: name.value.trim(),
      email: email.value.trim(),
      phone: phone.value.trim(),
      location: profileForm.elements.location.value.trim(),
      skills: profileForm.elements.skills.value.trim(),
      portfolio: portfolio.value.trim()
    };
    if (!cc.setStored('cc-demo-profile', profile)) return;
    var session = cc.getStored('cc-demo-session', null);
    if (session && typeof session === 'object') {
      session.email = profile.email;
      if (!cc.setStored('cc-demo-session', session)) return;
    }
    if (typeof cc.renderDashboard === 'function') cc.renderDashboard();
    cc.showToast('Your demo profile was updated in this browser.');
  });

  var logout = document.getElementById('logout-button');
  if (logout) logout.addEventListener('click', function () {
    if (!cc.removeStored('cc-demo-session')) return;
    cc.showToast('You have logged out of the demo session.');
    window.setTimeout(function () { window.location.href = 'login.html'; }, 500);
  });
}());
