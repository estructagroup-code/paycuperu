const response = await fetch(new URL("./productos.json", import.meta.url), {cache: "no-cache"});
if (!response.ok) throw new Error("No se pudo cargar el catálogo.");
const catalogProducts = await response.json();
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const soles = new Intl.NumberFormat('es-PE', {style: 'currency', currency: 'PEN'});
const products = [...catalogProducts,
  {id:'bienvenida', name:'Kit de bienvenida', category:'Kits corporativos', description:'Caja con libreta, taza y accesorios para nuevos integrantes.'},
  {id:'termo', name:'Botella térmica', category:'Termos y tazas', description:'Botella reutilizable con tapa para la oficina o el camino.'},
  {id:'tote', name:'Bolsa de algodón', category:'Bolsas', description:'Bolsa reutilizable para eventos, ferias y campañas.'},
  {id:'libreta', name:'Libreta con lapicero', category:'Escritorio', description:'Set para reuniones, capacitaciones y talleres.'},
  {id:'taza', name:'Taza de cerámica', category:'Termos y tazas', description:'Taza para personalizar con tu logo o mensaje.'},
  {id:'caja', name:'Caja de regalo', category:'Empaques', description:'Presentación con cinta para armar tu propio regalo.'}
];
const filters = document.querySelector('.filters');
const cards = document.querySelector('.products');
const results = document.querySelector('#results');
const search = document.querySelector('#catalog-search');
const more = document.querySelector('.more-products');
const pageSize = 18;
let limit = pageSize;
const normalize = value => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const quote = document.querySelector('#quote');
const selection = document.querySelector('#selection');
const status = document.querySelector('.status');
const form = document.querySelector('#quote-form');
const quoteItems = new Map();
const storageKey = 'paycu-cotizacion';
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
  for (const {id} of products) {
    if (Number.isSafeInteger(saved[id]) && saved[id] > 0) quoteItems.set(id, saved[id]);
  }
} catch {}
let category = 'Todos';
function renderCatalog() {
  const categories = ['Todos', ...new Set(catalogProducts.map(product => product.category))];
  if (!filters.children.length) {
    filters.innerHTML = categories.map(value => '<button class="filter" type="button" data-category="' + escapeHTML(value) + '">' + escapeHTML(value) + '</button>').join('');
  }
  for (const button of filters.children) button.setAttribute('aria-pressed', button.dataset.category === category);
  const query = normalize(search.value.trim());
  const visible = catalogProducts.filter(product =>
    (category === 'Todos' || product.category === category) &&
    normalize(product.name + ' ' + product.code).includes(query)
  );
  results.textContent = visible.length
    ? 'Mostrando ' + Math.min(visible.length, limit) + ' de ' + visible.length + ' productos'
    : 'No encontramos productos con esa búsqueda.';
  more.hidden = limit >= visible.length;
  cards.innerHTML = visible.slice(0, limit).map(product => `
    <article class="card">
      <img src="${escapeHTML(product.image || "assets/retouched/" + product.id + ".webp")}" alt="${escapeHTML(product.name)}" loading="lazy">
      <div class="card-content"><span class="category">${escapeHTML(product.category)}</span><h3>${escapeHTML(product.name)}</h3>
        <p>Código <strong>${escapeHTML(product.code)}</strong> · ${product.cents == null ? "A cotizar" : soles.format(product.cents / 100)}</p>
        <button class="button outline" type="button" data-add="${product.id}" aria-label="Agregar ${escapeHTML(product.name)} a la cotización">Agregar a cotización</button>
      </div>
    </article>`).join('');
}
function saveQuote() {
  for (const count of document.querySelectorAll('.count')) count.textContent = quoteItems.size;
  try { localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(quoteItems))); } catch {}
}
function renderQuote() {
  selection.innerHTML = products.filter(product => quoteItems.has(product.id)).map(product => `
    <div class="selection-row">
      <strong>${escapeHTML(product.name)}${product.code ? " · " + escapeHTML(product.code) : ""}</strong>
      <input type="number" min="1" max="999999" step="1" value="${quoteItems.get(product.id)}" required form="quote-form" data-quantity="${product.id}" aria-label="Cantidad de ${escapeHTML(product.name)}">
      <button type="button" data-remove="${product.id}" aria-label="Quitar ${escapeHTML(product.name)}">Quitar</button>
    </div>`).join('') || '';

}
function openQuote() {
  status.textContent = '';
  renderQuote();
  quote.showModal();
}
filters.addEventListener('click', event => {
  const button = event.target.closest('[data-category]');
  if (button) {
    category = button.dataset.category;
    limit = pageSize;
    renderCatalog();
  }
});
search.addEventListener('input', () => {
  limit = pageSize;
  renderCatalog();
});
more.addEventListener('click', () => {
  const firstNew = limit;
  limit += pageSize;
  renderCatalog();
  cards.children[firstNew]?.querySelector('button').focus();
});
cards.addEventListener('click', event => {
  const button = event.target.closest('[data-add]');
  if (button) {
    const id = button.dataset.add;
    if (!quoteItems.has(id)) quoteItems.set(id, 1);
    saveQuote();
    openQuote();
  }
});
for (const button of document.querySelectorAll('.quote-open')) button.addEventListener('click', openQuote);
selection.addEventListener('input', event => {
  const input = event.target.closest('[data-quantity]');
  if (input?.validity.valid) {
    quoteItems.set(input.dataset.quantity, input.valueAsNumber);
    saveQuote();
    status.textContent = '';
  }
});
selection.addEventListener('click', event => {
  const button = event.target.closest('[data-remove]');
  if (button) {
    quoteItems.delete(button.dataset.remove);
    saveQuote();
    renderQuote();
    status.textContent = '';
    (selection.querySelector('button, a') || quote.querySelector('.close')).focus();
  }
});
form.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(form);
  if (!quoteItems.size && !data.get('detalles').trim()) {
    status.textContent = 'Escribe los códigos y las cantidades que quieres cotizar.';
    form.elements.detalles.focus();
    return;
  }
  const lines = products.filter(product => quoteItems.has(product.id))
    .map(product => '- ' + product.name + (product.code ? ' (' + product.category + ', ' + product.code + ')' : '') + ' × ' + quoteItems.get(product.id));
  const request = [
    'Solicitud de cotización — Paycu Perú',
    '',
    'Nombre o empresa: ' + data.get('empresa').trim(),
    'Correo: ' + data.get('correo').trim(),
    'Fecha estimada: ' + (data.get('fecha') || 'Por definir'),
    '',
    ...lines,
    '',
    'Personalización y otros detalles:',
    data.get('detalles').trim() || 'Por definir'
  ].join('\n');
  if (event.submitter?.value === 'whatsapp') {
    const whatsapp = new URL('https://wa.me/51940649652');
    whatsapp.searchParams.set('text', request);
    window.open(whatsapp.href, '_blank', 'noopener,noreferrer');
    status.textContent = 'Revisa la solicitud y envíala desde WhatsApp.';
    return;
  }
  const url = URL.createObjectURL(new Blob([request], {type:'text/plain;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'cotizacion-paycu-peru.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = 'Solicitud descargada. Puedes compartir el archivo con Paycu Perú.';
});
renderCatalog();
saveQuote();
