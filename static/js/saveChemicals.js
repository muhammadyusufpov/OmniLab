const button = document.getElementById('save-chemicals');
const status = document.getElementById('save-chemicals-status');
button?.addEventListener('click', async () => {
    let chemicals;
    try { chemicals = JSON.parse(localStorage.getItem('savedChemicals') || 'null'); } catch { chemicals = null; }
    if (!Array.isArray(chemicals) || chemicals.length === 0) {
        status.textContent = 'Select chemicals first.';
        return;
    }
    const csrf = document.cookie.split('; ').find(part => part.startsWith('csrftoken='))?.slice(10) || '';
    button.disabled = true;
    status.textContent = 'Saving…';
    try {
        const response = await fetch(button.dataset.endpoint, {
            method: 'POST', credentials: 'same-origin',
            headers: {'Content-Type': 'application/json', 'X-CSRFToken': decodeURIComponent(csrf)},
            body: JSON.stringify({chemicals})
        });
        const result = await response.json();
        status.textContent = response.ok ? 'Saved. Open Dashboard to find it.' : (result.error || 'Could not save.');
    } catch { status.textContent = 'Could not save. Try again.'; }
    finally { button.disabled = false; }
});
