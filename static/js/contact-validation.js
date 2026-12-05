document.addEventListener('DOMContentLoaded', () => {
    const form = document.querySelector('.contact-page--general .contact-form');
    if (!form) return;

    const fields = ['first_name', 'last_name', 'email', 'message'].map((name) => form.elements.namedItem(name));
    const messages = {
        first_name: 'Please complete this required field.',
        last_name: 'Please complete this required field.',
        email: 'Please complete this required field.',
        message: 'Please complete this required field.',
    };

    function validate(field) {
        const error = document.getElementById(`${field.name}-error`);
        const value = field.value.trim();
        let message = value ? '' : messages[field.name];
        if (field.name === 'email' && value && !field.validity.valid) {
            message = 'Email must be formatted correctly.';
        }
        error.textContent = message;
        if (message) field.setAttribute('aria-invalid', 'true');
        else field.removeAttribute('aria-invalid');
        return !message;
    }

    fields.forEach((field) => {
        field.addEventListener('blur', () => validate(field));
        field.addEventListener('input', () => {
            if (field.getAttribute('aria-invalid') === 'true') validate(field);
        });
    });

    form.addEventListener('submit', (event) => {
        const invalid = fields.filter((field) => !validate(field));
        if (invalid.length) {
            event.preventDefault();
            invalid[0].focus();
        }
    });
});
