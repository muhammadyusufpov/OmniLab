document.addEventListener('DOMContentLoaded', () => {
  const copy = document.getElementById('workspace-id-copy');
  const value = document.getElementById('workspace-id-value');
  const status = document.getElementById('workspace-copy-status');
  copy?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(value.textContent.trim());
      status.textContent = 'Copied';
    } catch {
      status.textContent = 'Copy unavailable';
    }
  });
});
