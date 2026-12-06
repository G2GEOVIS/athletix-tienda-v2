// Mejoras de usabilidad (precio con IVA, vistos, sugerencias, confirmación y factura a otra persona) con sesión simulada.
// Flujo de compra con una sesión simulada: el servidor de datos se reemplaza en el navegador de prueba (no se escribe en la base
// ni se envían correos). Sirve para ver cómo responde la tienda cuando la base contesta "sin stock", tarda, falla o se pulsa dos veces.
const { chromium } = require('playwright');
const B = process.argv[2] || 'https://g2geovis.github.io/athletix-tienda-v2/';
const ANON = 'sb_publishable_tdCRRgSHKJO6ADcmyeuFeQ_xuGIuhXd';
let fallas = 0; const ver = (ok, t, extra = '') => { if (!ok) fallas++; console.log((ok ? 'ok   ' : 'FALLA') + ' ' + t + (extra ? ' -> ' + extra : '')); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const UID = '11111111-2222-4333-8444-555555555555';
const sesion = () => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UID, role: 'authenticated', exp, email: 'cliente.prueba@example.com' })}.firma`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'falso', user: { id: UID, aud: 'authenticated', role: 'authenticated', email: 'cliente.prueba@example.com', app_metadata: { provider: 'email' }, user_metadata: {} } }; };
const PEDIDO = { ped_numero: 9001, ped_factura: 77, ped_estado: 'Recibido', ped_subtotal: 249, ped_iva: 37.35, ped_total: 286.35, ped_fecha: new Date().toISOString(), ped_codigo_retiro: 'ABC123', ped_hora_estimada: new Date(Date.now() + 3600e3).toISOString(),
  tienda: { tie_nombre: 'ATHLETIX Mall del Sol', tie_direccion: 'Av. Juan Tanca Marengo', tie_horario: 'Lun a dom 10:00 a 21:00', tie_ciudad: 'Guayaquil' }, pago: [{ pag_forma: 'En tienda', pag_estado: 'Pendiente', pag_monto: 286.35 }],
  detalle_pedido: [{ prd_codigo: 'pt', dpe_talla: 'U', dpe_cantidad: 1, dpe_precio: 249 }],
  dato_factura: { dfa_tipo: 'RUC', dfa_identificacion: '1790012345001', dfa_nombre: 'Deportes Andinos S.A.', dfa_direccion: 'Av. Amazonas N34-120 y Atahualpa, Quito', dfa_correo: 'compras@andinos.ec', dfa_telefono: '022345678' },
  cliente: { cli_usuario: '11111111-2222-4333-8444-555555555555', cli_cedula: '1710034065', cli_nombres: 'Cliente', cli_apellidos: 'De Prueba', cli_celular: '0991234567', cli_direccion: 'Av. Siempre Viva 123', cli_correo: 'cliente.prueba@example.com' } };
const CLIENTE = { cli_cedula: '1710034065', cli_usuario: UID, cli_nombres: 'Cliente', cli_apellidos: 'De Prueba', cli_celular: '0991234567', cli_direccion: 'Av. Siempre Viva 123', cli_correo: 'cliente.prueba@example.com', cli_pais: 'Ecuador', cli_tipo_documento: 'Cédula' };
(async () => {
  const b = await chromium.launch();
  // pedido: función que decide qué responde "crear_pedido"; stock: cambios al catálogo (después de la primera respuesta si es función)
  const abrir = async ({ carrito, pedido, stock = () => ({}) }) => {
    const c = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    const p = await c.newPage(); p.errores = []; p.llamadas = []; p.correos = 0; p.on('pageerror', (e) => p.errores.push(e.message));
    await p.route(/emailjs\.com/, (r) => r.abort());
    await p.route(/supabase\.co/, async (r) => {
      const q = r.request(); const u = new URL(q.url()); const ruta = u.pathname; const objeto = /pgrst\.object/.test(q.headers().accept || '');
      const json = (d, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(d) });
      if (ruta.startsWith('/functions/')) { p.correos++; return json({ ok: true }); }
      if (ruta === '/auth/v1/user') return json(sesion().user);
      if (ruta.startsWith('/auth/v1/token')) return json(sesion());
      if (ruta === '/rest/v1/rpc/crear_pedido') { p.llamadas.push(JSON.parse(q.postData())); return pedido(r, json, p.llamadas.length); }
      if (ruta === '/rest/v1/rpc/guardar_dato_factura') { p.facturas = (p.facturas || []); p.facturas.push(JSON.parse(q.postData())); return json(null, 204); }
      if (ruta === '/rest/v1/pedido' && q.method() === 'GET') return json(objeto ? PEDIDO : [PEDIDO]);
      if (ruta === '/rest/v1/rpc/es_admin') return json(false);
      if (ruta === '/rest/v1/rpc/pedidos_nuevos') return json(0);
      if (ruta === '/rest/v1/cliente') return json(objeto ? CLIENTE : [CLIENTE]);
      if (/\/rest\/v1\/(carrito|favorito|metodo_pago|pedido|detalle_pedido|resena)/.test(ruta)) return q.method() === 'GET' ? json(objeto ? null : []) : json([], 201);
      if (/\/rest\/v1\/(producto|vista_calificaciones|tienda|categoria)$/.test(ruta) || ruta === '/auth/v1/settings') {
        const resp = await r.fetch({ headers: { ...q.headers(), authorization: 'Bearer ' + ANON } });
        if (ruta.endsWith('/producto')) { const d = await resp.json(); const m = stock(p.llamadas.length); for (const x of d) if (m[x.prd_codigo]) for (const t of x.producto_talla) if (m[x.prd_codigo][t.pta_talla] !== undefined) t.pta_cantidad = m[x.prd_codigo][t.pta_talla]; return r.fulfill({ response: resp, json: d }); }
        return r.fulfill({ response: resp });
      }
      return json({ message: 'ruta no simulada ' + ruta }, 404);
    });
    await p.addInitScript(([s, ca, uid]) => { if (!sessionStorage.getItem('__ini')) { sessionStorage.setItem('__ini', '1'); sessionStorage.setItem('sb-umujfngetzifneqerirl-auth-token', JSON.stringify(s)); localStorage.setItem('athletix-carrito-v2-' + uid, JSON.stringify(ca)); } }, [sesion(), carrito, UID]);
    await p.goto(B + 'carrito.html', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
    return p;
  };
  const txt = (p, s) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, s);
  const OK = [{ ped_numero: 9001, ped_codigo: 'AX-2026-09001', ped_total: 286.35, ped_codigo_retiro: 'ABC123', ped_hora_estimada: new Date(Date.now() + 3600e3).toISOString(), ped_factura: 77 }];
  const CARRITO = [{ id: 'pt', talla: null, cantidad: 1 }];
  let p, t;

  // 1. Precio con IVA en la ficha, la tarjeta y el carrito
  p = await abrir({ carrito: CARRITO, pedido: (r, json) => json(OK) });
  const base = await p.evaluate(() => producto('pt').precio);
  let dinero_;
  const final = await p.evaluate(() => precioFinal(producto('pt')));
  dinero_ = await p.evaluate((n) => dinero(n), await p.evaluate(() => precioFinal(producto('pt'))));
  t = await txt(p, '.item-carrito');
  ver(Math.abs(final - Math.round(base * 115) / 100) < 0.001 && t.includes(dinero_) && /IVA incluido/.test(t), '1a. Carrito: precio por unidad con IVA incluido', `${base} -> ${final} · ${t.slice(0, 90)}`);
  t = await txt(p, '.resumen');
  ver(/Subtotal sin IVA/.test(t) && /ya incluyen el IVA/.test(t), '1b. Resumen: subtotal sin IVA, IVA y total, con la nota', t.slice(0, 140));
  await p.goto(B + 'producto.html?id=pt', { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  t = await txt(p, '.compra__precio');
  ver(t.includes(dinero_) && /IVA incluido/.test(t), '1c. Ficha del producto: precio final con IVA', t);
  // 2. Vistos recientemente
  await p.goto(B + 'producto.html?id=vx', { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  t = await txt(p, '.vistos');
  ver(t && /Vistos recientemente/.test(t) && t.includes(await p.evaluate(() => producto('pt').nombre)), '2a. En el producto aparece el que se vio antes', (t || '').slice(0, 100));
  await p.goto(B, { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  const nVistos = await p.$$eval('.vistos .tarjeta-producto', (x) => x.length);
  ver(nVistos === 2, '2b. En la portada aparecen los 2 productos vistos', String(nVistos));
  t = await txt(p, '.vistos .tarjeta-producto');
  ver(/IVA incluido/.test(t), '2c. Las tarjetas muestran el precio con IVA', t.slice(0, 90));
  // 3. Sugerencias del buscador con teclado
  await p.click('#buscar-texto'); await p.keyboard.type('reloj', { delay: 40 }); await p.waitForTimeout(500);
  const sug = await p.$$eval('#sugerencias [role=option]', (x) => x.map((o) => o.innerText.replace(/\s+/g, ' ')));
  ver(sug.length >= 2 && /Ver todos los resultados/.test(sug[sug.length - 1]) && (await p.getAttribute('#buscar-texto', 'aria-expanded')) === 'true', '3a. Al escribir "reloj" aparecen sugerencias y "Ver todos"', sug.slice(0, 2).join(' | ').slice(0, 120));
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForURL(/producto\.html/, { timeout: 8000 }).catch(() => {});
  ver(/producto\.html\?id=/.test(p.url()), '3b. Flecha abajo + Enter abre el producto sugerido', p.url().split('/').pop());
  await p.click('#buscar-texto'); await p.fill('#buscar-texto', ''); await p.keyboard.type('zzzzqqq', { delay: 30 }); await p.waitForTimeout(400);
  const sug2 = await p.$$eval('#sugerencias [role=option]', (x) => x.map((o) => o.innerText));
  ver(sug2.length === 1 && /Buscar/.test(sug2[0]), '3c. Sin coincidencias solo ofrece buscar el texto', sug2.join('|'));
  await p.keyboard.press('Escape');
  ver((await p.getAttribute('#buscar-texto', 'aria-expanded')) === 'false', '3d. Escape cierra las sugerencias');
  ver(!p.errores.length, '    sin errores', p.errores.join('|')); await p.context().close();

  // 4. Factura a nombre de otra persona: validación, guardado y confirmación clara
  p = await abrir({ carrito: CARRITO, pedido: (r, json) => json(OK) });
  await p.click('#continuar-compra'); await p.waitForURL(/retiro\.html/, { timeout: 15000 }); await p.waitForSelector('#form-retiro');
  if (process.env.CAPTURA) { await p.check('input[name="factura-a"][value="otra"]', { force: true }); await p.screenshot({ path: '/tmp/retiro.png', fullPage: true }); await p.addScriptTag({ path: '/tmp/claude-0/-home-claude/86623804-5d29-5391-908b-f30835f909e1/scratchpad/auditoria/node_modules/axe-core/axe.min.js' }); console.log('AXE retiro', JSON.stringify(await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((v) => v.id + '(' + v.nodes.length + ')')))); await p.check('input[name="factura-a"][value="yo"]', { force: true }); }
  let vis = await p.$$eval('.opcion-tienda:not([hidden])', (x) => x.map((o) => o.innerText.split('\n')[0]));
  ver(vis.length === 2 && vis.every((v) => /Quicentro|Recreo/.test(v)), '5a. Retiro: con Quito elegida solo se ven sus 2 tiendas', vis.join(' | '));
  await p.check('input[name="ciudad"][value="Guayaquil"]', { force: true }); await p.waitForTimeout(200);
  vis = await p.$$eval('.opcion-tienda:not([hidden])', (x) => x.map((o) => o.innerText.split('\n')[0]));
  const marcada = await p.$eval('input[name="tienda"]:checked', (i) => i.closest('label').innerText.split('\n')[0]).catch(() => '');
  ver(vis.length === 1 && /Mall del Sol/.test(vis[0]) && /Mall del Sol/.test(marcada), '5b. Al elegir Guayaquil se ve y queda elegida su única tienda', vis.join(' | ') + ' · elegida: ' + marcada);
  t = await txt(p, '#aviso-listo');
  { const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Guayaquil', hour: 'numeric', hour12: false }));
    const tarde = h >= 20 || h < 9;
    ver(/estará listo/.test(t || '') && (!tarde || /mañana|Hoy ya no/.test(t)), '5e. Aviso de cuándo estará listo según el horario de la tienda', t); }
  await p.check('input[name="ciudad"][value="Quito"]', { force: true }); await p.waitForTimeout(200);
  ver(!(await p.$('input[name="tienda"]:checked')), '5c. Al volver a Quito no queda elegida una tienda de otra ciudad');
  await p.click('button[form="form-retiro"]'); await p.waitForTimeout(400);
  ver(/retiro\.html/.test(p.url()), '5d. Sin tienda elegida no avanza');
  await p.check('input[name="ciudad"][value="Guayaquil"]', { force: true }); await p.waitForTimeout(200);
  ver(await p.isHidden('#datos-factura'), '4a. Por defecto la factura va a nombre del cliente (campos ocultos)');
  await p.check('input[name="factura-a"][value="otra"]', { force: true });
  ver(await p.isVisible('#datos-factura'), '4b. Al elegir "otra persona" aparecen los campos');
  await p.click('button[form="form-retiro"]'); await p.waitForTimeout(400);
  const errores = await p.$$eval('#datos-factura .campo__error:not([hidden])', (x) => x.map((e) => e.innerText.trim()));
  ver(errores.length === 4 && /retiro\.html/.test(p.url()), '4c. Vacío: 4 avisos junto a cada dato (el teléfono es opcional) y no avanza', errores.join(' | ').slice(0, 200));
  await p.selectOption('#fa-tipo', 'RUC'); await p.fill('#fa-identificacion', '1790012345');
  await p.fill('#fa-nombre', 'Deportes Andinos S.A.'); await p.fill('#fa-direccion', 'Av. Amazonas N34-120 y Atahualpa, Quito'); await p.fill('#fa-correo', 'compras@andinos.ec'); await p.fill('#fa-telefono', '022345678');
  await p.click('button[form="form-retiro"]'); await p.waitForTimeout(400);
  t = await txt(p, '#fa-identificacion-error');
  ver(/13 números/.test(t || ''), '4d. RUC incompleto: avisa que debe tener 13 números', t);
  await p.fill('#fa-identificacion', '1790012345001');
  await p.click('button[form="form-retiro"]'); await p.waitForURL(/pago\.html/, { timeout: 15000 }).catch(() => {});
  ver(/pago\.html/.test(p.url()), '4e. Con datos correctos pasa al pago', p.url().split('/').pop());
  await p.waitForSelector('#form-pago'); await p.check('input[name="forma"][value="tienda"]', { force: true }); await p.waitForTimeout(200);
  await p.click('#boton-pagar'); await p.waitForURL(/confirmacion\.html/, { timeout: 30000 }).catch(() => {});
  const f = (p.facturas || [])[0] || {};
  ver(f.p_numero === 9001 && f.p_tipo === 'RUC' && f.p_identificacion === '1790012345001' && f.p_nombre === 'Deportes Andinos S.A.', '4f. Se guardan los datos de factura del pedido en la base', JSON.stringify(f).slice(0, 160));
  await p.waitForTimeout(800);
  if (process.env.DEP) console.log('CONF', p.url(), (await txt(p, 'main') || '').slice(0, 400));
  t = await txt(p, '.datos-clave');
  ver(/Total a pagar al retirar/.test(t || '') && /286,35/.test(t || '') && /Mall del Sol/.test(t || '') && /Horario de la tienda/.test(t || ''), '4g. Confirmación: total, local y horario destacados', (t || '').slice(0, 200));
  ver((await p.evaluate(() => sessionStorage.getItem('factura'))) === null, '4h. Los datos de factura temporales se borran al terminar');
  await p.goto(B + 'orden.html?pedido=9001', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  t = await txt(p, '#orden-factura') ;
  ver(/Factura a nombre de/.test(await txt(p, 'body')) && /Deportes Andinos/.test(await txt(p, 'body')), '4i. La orden de pedido muestra a nombre de quién va la factura');
  ver(!p.errores.length, '    sin errores', p.errores.join('|')); await p.context().close();

  // 6. Confirmar correo en otro dispositivo: escribe solo la contraseña y vuelve al carrito
  p = await abrir({ carrito: CARRITO, pedido: (r, json) => json(OK) });
  await p.evaluate(() => { Object.keys(sessionStorage).filter((k) => k.includes('auth-token')).forEach((k) => sessionStorage.removeItem(k)); Object.keys(localStorage).filter((k) => k.includes('auth-token')).forEach((k) => localStorage.removeItem(k)); sessionStorage.setItem('correo-pendiente', JSON.stringify('cliente.prueba@example.com')); localStorage.setItem('athletix-volver', JSON.stringify({ v: 'carrito.html', t: Date.now() })); });
  await p.goto(B + 'confirmar-correo.html', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  ver(/confirmar-correo/.test(p.url()) && !!(await p.$('#form-ya-confirme')), '6a. La página de confirmar correo ofrece continuar con la contraseña', p.url().split('/').pop());
  await p.click('#form-ya-confirme button[type=submit]'); await p.waitForTimeout(400);
  t = await txt(p, '#clave-c-error');
  ver(/Escribe tu contraseña/.test(t || ''), '6b. Sin contraseña avisa junto al campo', t);
  await p.fill('#clave-c', 'ClaveSegura123'); await p.click('#form-ya-confirme button[type=submit]');
  await p.waitForURL(/carrito\.html/, { timeout: 15000 }).catch(() => {});
  ver(/carrito\.html/.test(p.url()), '6c. Con la contraseña inicia sesión y vuelve al carrito (sin pasar por el login)', p.url().split('/').pop());
  ver(!p.errores.length, '    sin errores', p.errores.join('|')); await p.context().close();

  await b.close();
  console.log('fallas:', fallas);
})();
