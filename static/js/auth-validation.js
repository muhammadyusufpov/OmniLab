(() => {
  const form = document.querySelector('.auth-card form[novalidate]');
  if (!form) return;
  const fields = [...form.querySelectorAll('input[id]')].filter(field => document.getElementById(`${field.id}-error`));
  const errorFor = field => document.getElementById(`${field.id}-error`);
  const messageFor = field => {
    const value = field.value.trim();
    if (!value) return field.type === 'email' ? 'Enter your email address.' : field.name === 'new_password2' ? 'Confirm your password.' : 'Enter your password.';
    if (field.type === 'email' && !field.validity.valid) return 'Enter a valid email address.';
    if (field.validity.tooShort || (field.minLength > 0 && value.length < field.minLength)) return 'Use at least 8 characters.';
    if (field.name === 'new_password2' && value !== form.elements.new_password1.value) return 'Passwords do not match.';
    return '';
  };
  const show = (field, message) => {
    const error = errorFor(field);
    if (!error) return;
    error.textContent = message;
    error.hidden = !message;
    if (message) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  };
  fields.forEach(field => field.addEventListener('input', () => {
    const error = errorFor(field);
    if (error && !error.hidden) show(field, messageFor(field));
    if (field.name === 'new_password1') {
      const confirm = form.elements.new_password2;
      if (confirm && errorFor(confirm) && !errorFor(confirm).hidden) show(confirm, messageFor(confirm));
    }
  }));
  form.addEventListener('submit', event => {
    let firstInvalid;
    for (const field of fields) {
      if (field.closest('[hidden]')) continue;
      const message = messageFor(field);
      show(field, message);
      if (message && !firstInvalid) firstInvalid = field;
    }
    if (firstInvalid) {
      event.preventDefault();
      firstInvalid.focus();
    }
  });
})();
