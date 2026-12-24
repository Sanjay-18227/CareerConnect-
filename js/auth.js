(function () {
  'use strict';
  var cc = window.CareerConnect;
  if (!cc) return;

  document.querySelectorAll('.google-sign-in').forEach(function (button) {
    if (cc.apiBase || !/\.github\.io$/i.test(window.location.hostname)) {
      button.href = cc.apiUrl('/auth/google');
    } else {
      button.href = '#';
      button.setAttribute('aria-disabled', 'true');
      button.addEventListener('click', function (event) {
        event.preventDefault();
        cc.showToast('Google login needs the public Railway backend URL.');
      });
    }
  });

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
  var accountRoles = ['student', 'professor', 'employer_recruiter', 'career_services'];
  function requestJson(path, options) {
    options = options || {};
    options.credentials = 'include';
    options.headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    return fetch(cc.apiUrl(path), options).then(function (response) {
      return response.json().then(function (payload) {
        if (!response.ok) throw new Error(payload.error || 'The request could not be completed.');
        return payload;
      });
    });
  }
  function saveSignedInUser(user) {
    var profile = cc.getStored('cc-demo-profile', {});
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) profile = {};
    profile.id = user.id;
    profile.name = user.name;
    profile.email = user.email;
    profile.phone = user.phone;
    profile.role = user.role;
    profile.date_of_birth = user.date_of_birth || profile.date_of_birth;
    profile.gender = user.gender || profile.gender;
    profile.location = user.location || profile.location;
    profile.address = user.address || profile.address;
    profile.location_accuracy = user.location_accuracy || profile.location_accuracy;
    return cc.setStored('cc-demo-profile', profile);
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
    var submit = login.querySelector('[type="submit"]');
    submit.disabled = true;
    requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: email.value.trim(),
        password: password.value,
        remember: Boolean(login.elements.remember.checked)
      })
    }).then(function (result) {
      if (!saveSignedInUser(result.user)) return;
      cc.showToast('You are signed in.');
      window.setTimeout(function () { window.location.href = 'dashboard.html'; }, 350);
    }).catch(function (requestError) {
      cc.showToast(requestError.message);
    }).then(function () {
      submit.disabled = false;
    });
  });

  var register = document.getElementById('register-form');
  var googleCompletion = new URLSearchParams(window.location.search).get('google') === 'complete';
  if (register && googleCompletion) {
    var googleButton = document.querySelector('.google-sign-in');
    var googleName = register.elements.name;
    var googleEmail = register.elements.email;
    register.querySelector('#register-password').closest('.field').hidden = true;
    register.querySelector('#register-confirm').closest('.field').hidden = true;
    if (googleButton) googleButton.hidden = true;
    register.querySelector('[type="submit"]').textContent = 'Complete account';
    requestJson('/api/auth/google/pending').then(function (pending) {
      googleName.value = pending.name || '';
      googleEmail.value = pending.email;
      googleEmail.readOnly = true;
      var authPanel = register.closest('.auth-panel');
      authPanel.querySelector('h1').textContent = 'Complete your account';
      register.previousElementSibling.textContent =
        'Confirm your name, add a phone number, and accept the terms to finish creating your account.';
    }).catch(function (requestError) {
      cc.showToast(requestError.message);
      window.setTimeout(function () { window.location.href = 'login.html'; }, 1200);
    });
  }
  if (register) register.addEventListener('submit', function (event) {
    event.preventDefault();
    var name = register.elements.name;
    var email = register.elements.email;
    var phone = register.elements.phone;
    var role = register.elements.role;
    var dateOfBirth = register.elements.date_of_birth;
    var gender = register.elements.gender;
    var password = register.elements.password;
    var confirm = register.elements.confirm;
    var valid = true;
    var entries = [
      [name, name.value.trim() ? '' : 'Enter your full name.'],
      [phone, /^[+()\d.\-\s]{7,20}$/.test(phone.value.trim()) ? '' : 'Enter a valid phone number.'],
      [role, accountRoles.indexOf(role.value) >= 0 ? '' : 'Choose an account role.'],
      [dateOfBirth, dateOfBirth.value ? '' : 'Enter your date of birth.'],
      [gender, ['male', 'female'].indexOf(gender.value) >= 0 ? '' : 'Choose Male or Female.']
    ];
    if (!googleCompletion) {
      entries.push([email, validEmail(email.value) ? '' : 'Enter a valid email address.']);
      entries.push([password, password.value.length >= 8 ? '' : 'Use at least 8 characters.']);
      entries.push([confirm, confirm.value === password.value && confirm.value ? '' : 'Passwords must match.']);
    }
    entries.forEach(function (entry) {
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
    var requestBody = googleCompletion ? {
      name: name.value.trim(),
      phone: phone.value.trim(),
      role: role.value,
      date_of_birth: dateOfBirth.value,
      gender: gender.value,
      terms_accepted: terms.checked
    } : {
      name: name.value.trim(),
      email: email.value.trim(),
      phone: phone.value.trim(),
      role: role.value,
      date_of_birth: dateOfBirth.value,
      gender: gender.value,
      password: password.value,
      terms_accepted: terms.checked
    };
    var submit = register.querySelector('[type="submit"]');
    submit.disabled = true;
    requestJson(googleCompletion ? '/api/auth/google/complete' : '/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(requestBody)
    }).then(function (result) {
      if (!saveSignedInUser(result.user)) return;
      cc.showToast('Your account is ready.');
      window.setTimeout(function () { window.location.href = 'dashboard.html'; }, 350);
    }).catch(function (requestError) {
      cc.showToast(requestError.message);
    }).then(function () {
      submit.disabled = false;
    });
  });

  var profileForm = document.getElementById('profile-form');
  if (profileForm) {
    var locationButton = document.getElementById('profile-use-location');
    if (locationButton) locationButton.addEventListener('click', function () {
      var status = document.getElementById('profile-location-status');
      if (!navigator.geolocation) {
        if (status) status.textContent = 'This browser does not support accurate location access.';
        cc.showToast('Location services are not available in this browser.');
        return;
      }
      locationButton.disabled = true;
      if (status) status.textContent = 'Getting your current location…';
      navigator.geolocation.getCurrentPosition(function (position) {
        var coords = position.coords;
        profileForm.elements.location.value =
          'Lat ' + coords.latitude.toFixed(6) + ', Long ' + coords.longitude.toFixed(6);
        profileForm.elements.location_accuracy.value =
          'Coordinates: ' + coords.latitude.toFixed(6) + ', ' + coords.longitude.toFixed(6) +
          ' (accuracy within ' + Math.round(coords.accuracy) + ' m)';
        if (status) status.textContent =
          'Location captured with ' + Math.round(coords.accuracy) + ' m accuracy. Enter your full address.';
        locationButton.disabled = false;
      }, function (locationError) {
        if (status) status.textContent =
          locationError.code === 1 ? 'Location permission was denied.' :
          'Could not determine an accurate location.';
        locationButton.disabled = false;
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    });
  }
  if (profileForm) profileForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var name = profileForm.elements.name;
    var email = profileForm.elements.email;
    var phone = profileForm.elements.phone;
    var location = profileForm.elements.location;
    var address = profileForm.elements.address;
    var portfolio = profileForm.elements.portfolio;
    var valid = true;
    if (!name.value.trim()) { error(name, 'Enter your full name.'); valid = false; } else error(name, '');
    if (!validEmail(email.value)) { error(email, 'Enter a valid email address.'); valid = false; } else error(email, '');
    if (phone.value.trim() && !/^[+()\d.\-\s]{7,20}$/.test(phone.value.trim())) { error(phone, 'Enter a valid phone number.'); valid = false; } else error(phone, '');
    if (!location.value.trim()) { error(location, 'Enter your city or area.'); valid = false; } else error(location, '');
    if (!address.value.trim()) { error(address, 'Enter your full address.'); valid = false; } else error(address, '');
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
      location: location.value.trim(),
      address: address.value.trim(),
      location_accuracy: profileForm.elements.location_accuracy.value.trim(),
      skills: profileForm.elements.skills.value.trim(),
      portfolio: portfolio.value.trim()
    };
    if (!cc.setStored('cc-demo-profile', profile)) return;
    if (typeof cc.renderDashboard === 'function') cc.renderDashboard();
    requestJson('/api/auth/profile', {
      method: 'POST',
      body: JSON.stringify(profile)
    }).then(function (result) {
      saveSignedInUser(result.user);
      cc.showToast('Your profile was saved.');
    }).catch(function (requestError) {
      cc.showToast(requestError.message.includes('Unexpected') ? 'Profile saved in this browser.' : requestError.message);
    });
  });

  var logout = document.getElementById('logout-button');
  if (logout) logout.addEventListener('click', function () {
    requestJson('/api/auth/logout', { method: 'POST', body: '{}' }).then(function () {
      cc.showToast('You have logged out.');
      window.setTimeout(function () { window.location.href = 'login.html'; }, 500);
    }).catch(function (requestError) {
      cc.showToast(requestError.message);
    });
  });
}());
