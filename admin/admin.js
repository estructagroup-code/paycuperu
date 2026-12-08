const project = 'https://api.github.com/repos/estructagroup-code/paycuperu';
const branch = 'main';
const login = document.querySelector('#login');
const editor = document.querySelector('#editor');
const list = document.querySelector('#list');
const search = document.querySelector('#search');
const message = document.querySelector('#message');
const dialog = document.querySelector('#product');
const edit = document.querySelector('#edit');
const error = document.querySelector('#save-error');
const priceFormat = new Intl.NumberFormat('es-PE', {style:'currency', currency:'PEN'});
let token = '';
let records = [];
let selected = null;

async function git(path, method = 'GET', data) {
  const response = await fetch(project + path, {
    method,
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(data && {'Content-Type': 'application/json'})
    },
    body: data && JSON.stringify(data)
  });
  if (!response.ok) {
    throw new Error({
      401: 'GitHub rechazó el token. Comprueba que siga vigente.',
      403: 'Revisa que el token tenga permiso de escritura en Contents para este repositorio.',
      404: 'No se encontró el catálogo. Verifica que los archivos estén en main y que el token tenga acceso.',
      409: 'El repositorio cambió mientras guardabas. Vuelve a intentar.',
      422: 'GitHub no aceptó el cambio. Revisa los permisos de la rama o vuelve a intentar si hubo otra edición.'
    }[response.status] || 'GitHub respondió con un error (' + response.status + ').');
  }
  return response.json();
}

async function readCatalog(ref = branch) {
  const file = await git('/contents/productos.json?ref=' + encodeURIComponent(ref));
  const bytes = Uint8Array.from(atob(file.content), char => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

function render() {
  const query = search.value.trim().toLocaleLowerCase('es-PE');
  const rows = records.filter(product => (product.name + ' ' + product.code).toLocaleLowerCase('es-PE').includes(query));
  list.replaceChildren();
  for (const product of rows) {
    const row = document.createElement('div');
    row.className = 'admin-row';
    row.style.gridTemplateColumns = 'minmax(0, 1fr) auto auto';
    const name = document.createElement('strong');
    name.textContent = product.name + ' · ' + product.code;
    const price = document.createElement('span');
    price.textContent = product.cents == null ? 'A cotizar' : priceFormat.format(product.cents / 100);
    const button = document.createElement('button');
    button.className = 'button outline';
    button.textContent = 'Editar';
    button.addEventListener('click', () => openProduct(product));
    row.append(name, price, button);
    list.append(row);
  }
  if (!rows.length) list.textContent = 'No encontramos productos.';
}

function openProduct(product) {
  selected = product;
  edit.reset();
  error.textContent = '';
  document.querySelector('#title').textContent = product ? 'Editar producto' : 'Nuevo producto';
  for (const key of ['name', 'code', 'category']) edit.elements[key].value = product?.[key] || '';
  edit.elements.price.value = product?.cents == null ? '' : (product.cents / 100).toFixed(2);
  edit.elements.photo.required = !product;
  document.querySelector('#categories').replaceChildren(...[...new Set(records.map(p => p.category))].map(category => {
    const option = document.createElement('option');
    option.value = category;
    return option;
  }));
  dialog.showModal();
}

async function photoContent(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    throw new Error('Usa una foto JPG, PNG o WebP de hasta 8 MB.');
  }
  const source = await createImageBitmap(file);
  const scale = Math.min(1, 960 / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext('2d', {alpha:false});
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close();
  const url = canvas.toDataURL('image/webp', .88);
  if (!url.startsWith('data:image/webp;base64,')) throw new Error('Usa una versión actual de Chrome, Firefox o Safari para subir fotos.');
  return url.split(',')[1];
}

login.addEventListener('submit', async event => {
  event.preventDefault();
  const button = login.querySelector('button');
  button.disabled = true;
  token = login.elements.token.value.trim();
  login.reset();
  try {
    records = await readCatalog();
    login.hidden = true;
    editor.hidden = false;
    message.textContent = records.length + ' productos';
    render();
  } catch (failure) {
    token = '';
    message.textContent = failure.message;
  } finally {
    button.disabled = false;
  }
});

edit.addEventListener('submit', async event => {
  event.preventDefault();
  const button = edit.querySelector('button');
  button.disabled = true;
  error.textContent = '';
  try {
    const values = new FormData(edit);
    const price = values.get('price').trim();
    if (price && !/^\d{1,6}([.,]\d{1,2})?$/.test(price)) throw new Error('Ingresa un precio en soles con hasta dos decimales.');
    const product = {...selected, id: selected?.id || 'paycu-' + crypto.randomUUID()};
    for (const key of ['name', 'category', 'code']) {
      product[key] = values.get(key).trim();
      if (!product[key]) throw new Error('Completa el nombre, el código y la categoría.');
    }
    product.cents = price ? Math.round(Number(price.replace(',', '.')) * 100) : null;
    const ref = await git('/git/ref/heads/' + branch);
    const head = ref.object.sha;
    const current = await readCatalog(head);
    const existing = current.find(item => item.id === product.id);
    if (selected && JSON.stringify(existing) !== JSON.stringify(selected)) {
      records = current;
      render();
      throw new Error('Otra edición cambió este producto. Cierra la ficha y ábrela otra vez.');
    }
    const tree = [];
    const file = values.get('photo');
    if (file.size) {
      const content = await photoContent(file);
      product.image = 'assets/productos/' + product.id + '.webp';
      const blob = await git('/git/blobs', 'POST', {content, encoding:'base64'});
      tree.push({path:product.image, mode:'100644', type:'blob', sha:blob.sha});
    } else if (!selected) {
      throw new Error('Agrega la foto del producto.');
    }
    const updated = selected ? current.map(item => item.id === product.id ? product : item) : [product, ...current];
    tree.push({path:'productos.json', mode:'100644', type:'blob', content:JSON.stringify(updated, null, 2) + '\n'});
    const commit = await git('/git/commits/' + head);
    const result = await git('/git/trees', 'POST', {base_tree:commit.tree.sha, tree});
    const saved = await git('/git/commits', 'POST', {message:'Actualizar catálogo de Paycu Perú', tree:result.sha, parents:[head]});
    await git('/git/refs/heads/' + branch, 'PATCH', {sha:saved.sha, force:false});
    records = updated;
    dialog.close();
    render();
    message.textContent = 'Producto guardado en GitHub. El cambio aparecerá cuando termine la publicación de GitHub Pages.';
  } catch (failure) {
    error.textContent = failure.message || 'No se pudo guardar el producto.';
  } finally {
    button.disabled = false;
  }
});

search.addEventListener('input', render);
document.querySelector('#add').addEventListener('click', () => openProduct(null));
document.querySelector('#logout').addEventListener('click', () => {
  token = '';
  records = [];
  list.replaceChildren();
  editor.hidden = true;
  login.hidden = false;
  message.textContent = '';
});
dialog.querySelector('.close').addEventListener('click', () => dialog.close());
