(function () {
  'use strict';
  var cc = window.CareerConnect;
  if (!cc) return;

  function setError(input, message) {
    var field = input.closest('.field');
    if (!field) return;
    field.classList.toggle('invalid', Boolean(message));
    var target = field.querySelector('.field-error');
    if (target) target.textContent = message || '';
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function validateRequired(form) {
    var valid = true;
    form.querySelectorAll('.field input[required], .field textarea[required], .field select[required]').forEach(function (input) {
      var message = '';
      if (!input.value.trim()) message = 'This field is required.';
      else if (input.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim())) message = 'Enter a valid email address.';
      if (message) valid = false;
      setError(input, message);
    });
    return valid;
  }

  var applicationForm = document.getElementById('application-form');
  if (applicationForm) {
    var applicationParams = new URLSearchParams(window.location.search);
    var applicationId = applicationParams.get('role');
    var applicationCompany = applicationParams.get('company');
    var applicationType = applicationParams.get('type');
    var roleNames = {
      'frontend-developer-google': 'Frontend Developer',
      'software-engineer-microsoft': 'Software Engineer',
      'backend-developer-amazon': 'Backend Developer',
      'java-developer-infosys': 'Java Developer',
      'full-stack-developer-tcs': 'Full Stack Developer',
      'cloud-engineer-wipro': 'Cloud Engineer',
      'ui-ux-designer-zoho': 'UI/UX Designer',
      'python-developer-accenture': 'Python Developer',
      'data-analyst-freshworks': 'Data Analyst',
      'ai-ml-engineer-ibm': 'AI/ML Engineer',
      'product-designer': 'Product Designer',
      'frontend-engineer': 'Frontend Engineer',
      'growth-marketer': 'Growth Marketing Associate',
      'data-analyst': 'Data Analyst',
      'people-operations': 'People Operations Coordinator',
      'visual-designer': 'Visual Designer',
      'customer-success': 'Customer Success Partner',
      'qa-engineer': 'QA Engineer',
      'web-development-intern': 'Web Development Intern',
      'python-development-intern': 'Python Development Intern',
      'ai-ml-intern': 'AI/ML Intern',
      'data-science-intern': 'Data Science Intern',
      'ui-ux-design-intern': 'UI/UX Design Intern',
      'java-development-intern': 'Java Development Intern',
      'cybersecurity-intern': 'Cybersecurity Intern',
      'cloud-computing-intern': 'Cloud Computing Intern'
    };
    var applicationRole = applicationParams.get('title') || roleNames[applicationId] || (applicationType === 'internship' ? applicationId : '');
    var cancelLink = applicationForm.querySelector('a.button-secondary');
    if (cancelLink) cancelLink.href = applicationType === 'internship'
      ? 'job-details.html?type=internship&role=' + encodeURIComponent(applicationId || '')
      : (applicationId ? 'job-details.html?role=' + encodeURIComponent(applicationId) : 'job-details.html');
    if (applicationRole) {
      document.querySelector('.page-hero h1').textContent = 'Apply for ' + applicationRole;
      document.querySelector('.page-hero p').textContent = (applicationCompany || (applicationType === 'internship' ? 'Sample internship' : 'Sample opportunity')) + ' · This demo form does not send your information to an employer.';
    } else {
      applicationRole = 'Product Designer';
      applicationCompany = 'Northstar Labs';
    }
    var profile = cc.getStored('cc-demo-profile', {});
    if (profile && typeof profile === 'object') {
      ['name', 'email', 'phone', 'location'].forEach(function (name) {
        if (applicationForm.elements[name] && !applicationForm.elements[name].value && profile[name]) {
          applicationForm.elements[name].value = profile[name];
        }
      });
    }
    applicationForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      var valid = validateRequired(applicationForm);
      var phone = applicationForm.elements.phone;
      if (phone.value.trim() && !/^[+()\d.\-\s]{7,20}$/.test(phone.value.trim())) {
        setError(phone, 'Enter a valid phone number.');
        valid = false;
      } else if (phone.value.trim()) setError(phone, '');
      ['linkedin', 'portfolio'].forEach(function (name) {
        var input = applicationForm.elements[name];
        if (input.value.trim()) {
          try {
            var url = new URL(input.value);
            if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Unsupported protocol');
            setError(input, '');
          } catch (error) {
            setError(input, 'Enter a valid URL starting with https://.');
            valid = false;
          }
        } else setError(input, '');
      });
      var resume = applicationForm.elements.resume;
      var file = resume.files && resume.files[0];
      if (!file) {
        setError(resume, 'Please attach your resume.');
        valid = false;
      } else if (!/\.(pdf|doc|docx)$/i.test(file.name) ||
        (file.type && ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].indexOf(file.type) === -1) ||
        file.size > 5 * 1024 * 1024) {
        setError(resume, file.size > 5 * 1024 * 1024 ? 'Resume must be 5 MB or smaller.' : 'Choose a PDF, DOC or DOCX file.');
        valid = false;
      } else setError(resume, '');
      if (!valid) {
        var firstInvalid = applicationForm.querySelector('[aria-invalid="true"]');
        if (firstInvalid) firstInvalid.focus();
        return;
      }
      var record = {
        role: applicationRole,
        company: applicationCompany || 'CareerConnect',
        type: applicationType === 'internship' ? 'Internship' : 'Job',
        date: new Date().toLocaleDateString(),
        status: 'Submitted',
        name: applicationForm.elements.name.value.trim(),
        email: applicationForm.elements.email.value.trim(),
        phone: applicationForm.elements.phone.value.trim(),
        location: applicationForm.elements.location.value.trim(),
        education: applicationForm.elements.education.value.trim(),
        skills: applicationForm.elements.skills.value.trim(),
        experience: applicationForm.elements.experience.value,
        resumeName: file.name,
        coverLetter: applicationForm.elements.cover.value.trim(),
        linkedin: applicationForm.elements.linkedin.value.trim(),
        portfolio: applicationForm.elements.portfolio.value.trim()
      };
      var signedInUser = await cc.getCurrentUser();
      if (signedInUser) {
        try {
          var apiResponse = await fetch(cc.apiUrl('/api/me/applications'), {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              opportunity_id: applicationId || null,
              title: record.role,
              company: record.company,
              application_url: '',
              status: 'applied',
              notes: 'Tracked from CareerConnect demo application form.'
            })
          });
          if (!apiResponse.ok) throw new Error('Application could not be saved.');
        } catch (error) {
          cc.showToast('Your application could not be saved. Please try again.');
          return;
        }
      } else {
        var applications = cc.getStored('cc-applications', []);
        if (!Array.isArray(applications)) applications = [];
        applications.push(record);
        if (!cc.setStored('cc-applications', applications)) return;
      }
      applicationForm.closest('#application-form-wrap').hidden = true;
      var success = document.getElementById('application-success');
      success.innerHTML = '<span class="success-emblem" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m5 12 4.5 4.5L19 7"/></svg></span><span class="success-kicker">DEMO APPLICATION SAVED</span><h2>Congratulations, <span data-success-name></span>!</h2><p data-application-storage></p><p class="success-disclaimer">It has not been sent to an employer. Your resume was validated but not uploaded.</p><div class="success-actions"><a class="button button-small" href="dashboard.html">View My Applications</a><a class="button button-secondary button-small" href="' + (applicationType === 'internship' ? 'internships.html' : 'jobs.html') + '">Continue exploring</a></div>';
      success.querySelector('[data-success-name]').textContent = record.name;
      success.querySelector('[data-success-role]').textContent = record.role;
      success.querySelector('[data-success-company]').textContent = record.company;
      success.querySelector('[data-application-storage]').textContent = signedInUser
        ? 'Your application tracker entry is saved to your account with Applied status.'
        : 'Your demo application is saved in this browser with a Submitted status.';
      success.classList.add('is-visible');
      success.focus();
    });
  }

  var contactForm = document.getElementById('contact-form');
  if (contactForm) contactForm.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!validateRequired(contactForm)) {
      var firstInvalid = contactForm.querySelector('[aria-invalid="true"]');
      if (firstInvalid) firstInvalid.focus();
      return;
    }
    var email = contactForm.elements.email;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
      setError(email, 'Enter a valid email address.');
      email.focus();
      return;
    }
    var confirmation = document.getElementById('contact-confirmation');
    confirmation.textContent = 'Message previewed. Nothing was sent or stored.';
    contactForm.reset();
  });
}());
