const form = document.querySelector('[data-dashboard-form]');
const rows = form.querySelector('[data-editor-rows]');
const template = form.querySelector('[data-editor-template]');
const add = form.querySelector('[data-add]');
let dirty = false;

function updateRows() {
  for (const [index, row] of Array.from(rows.rows).entries()) {
    const number = index + 1;
    row.querySelector('[data-row-number]').textContent = number;
    for (const field of row.querySelectorAll('[data-column]')) {
      field.setAttribute('aria-label', `${field.dataset.column}, row ${number}`);
    }
    row.querySelector('[data-remove]').setAttribute('aria-label', `Remove row ${number}`);
  }
  add.disabled = rows.rows.length >= Number(add.dataset.limit);
}

if (rows) {
  updateRows();
  add.addEventListener('click', () => {
    rows.append(template.content.cloneNode(true));
    updateRows();
    rows.lastElementChild.querySelector('input').focus();
    dirty = true;
  });
  rows.addEventListener('click', event => {
    const button = event.target.closest('[data-remove]');
    if (!button) return;
    const row = button.closest('tr');
    const focus = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    updateRows();
    (focus?.querySelector('input') ?? add).focus();
    dirty = true;
  });
}

form.addEventListener('input', () => { dirty = true; });
form.addEventListener('submit', () => { dirty = false; });
document.querySelector('[data-confirm-restore]')?.addEventListener('submit', event => {
  if (!window.confirm('Replace the saved draft with this previous version?')) event.preventDefault();
});
window.addEventListener('beforeunload', event => {
  if (dirty) event.preventDefault();
});
