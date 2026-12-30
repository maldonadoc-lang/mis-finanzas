// ===== Mis Finanzas =====
// Los datos se guardan solo en este dispositivo (localStorage).

const CLAVE = "misFinanzas.v1";
const VERSION_CONFIG = 2;
const TARJETAS = ["AMEX", "BBVA"];

// Categorías y presupuesto mensual tomados de "Presupuesto_personal_mensual_2026.xlsx" (columna Previsto)
const GRUPOS = [
  { nombre: "Casa", cats: [["Renta", 13500], ["Luz", 500], ["Agua", 1000], ["Gas", 100], ["Teléfono", 500],
                           ["TV e internet", 208], ["Mantenimiento de casa", 1500], ["Limpieza", 1600]] },
  { nombre: "Auto", cats: [["Gasolina", 5200], ["Seguro del auto", 5185.83], ["Mantenimiento del auto", 1040]] },
  { nombre: "Comida", cats: [["Supermercado", 7625], ["Restaurantes", 4000]] },
  { nombre: "Familia", cats: [["Colegiaturas", 18111], ["Pensión alimenticia", 10000]] },
  { nombre: "Salud y personal", cats: [["Médicos", 2000], ["Gimnasio", 950], ["Ropa", 0], ["Cuidado personal", 0]] },
  { nombre: "Pagos de tarjeta", cats: [["AMEX", 4000], ["BBVA", 4000]] },
  { nombre: "Ahorro", cats: [["Portugal 2027", 6315], ["Fondo de emergencia", 6315.17]] },
  { nombre: "Otros", cats: [["Impuestos", 350], ["Entretenimiento", 0], ["Regalos", 0], ["Otros", 0]] }
];
const PRESUPUESTO_EXCEL = Object.fromEntries(GRUPOS.flatMap((g) => g.cats));
const CATEGORIAS = GRUPOS.flatMap((g) => g.cats.map((c) => c[0]));

// Nombres de la versión anterior de la app que cambiaron
const RENOMBRAR = { "Comida": "Supermercado", "Pensión": "Pensión alimenticia" };

const estadoInicial = {
  gastos: [],
  config: {
    version: VERSION_CONFIG,
    ingreso: 94000,
    metaPortugal: 100000,
    fechaViaje: "2027-07",
    metaFondo: 220110,          // 3 meses de gasto de vida, según el Excel
    presupuestos: { ...PRESUPUESTO_EXCEL }
  }
};

let datos = cargar();
let mesVista = mesDeHoy();
let editando = null;   // { id } para un gasto normal o { grupo } para una compra a meses

const $ = (id) => document.getElementById(id);
const dinero = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const dineroCorto = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", notation: "compact", maximumFractionDigits: 1 });
const dineroResumen = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });

// ---------- Almacenamiento ----------
function cargar() {
  let guardado = null;
  try { guardado = JSON.parse(localStorage.getItem(CLAVE)); } catch (e) { console.warn(e); }
  if (!guardado || !Array.isArray(guardado.gastos)) return structuredClone(estadoInicial);

  const config = { ...estadoInicial.config, ...guardado.config };
  if (!config.metaPortugal) config.metaPortugal = 100000;

  // Migración a la versión con categorías del Excel
  const versionGuardada = guardado.config?.version || 1;
  if (versionGuardada < VERSION_CONFIG) {
    config.presupuestos = { ...PRESUPUESTO_EXCEL };
    config.version = VERSION_CONFIG;
    guardado.gastos.forEach((g) => { if (RENOMBRAR[g.categoria]) g.categoria = RENOMBRAR[g.categoria]; });
  }
  const resultado = { gastos: guardado.gastos, config };
  localStorage.setItem(CLAVE, JSON.stringify(resultado));
  return resultado;
}

function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(datos)); }
  catch { avisar("No se pudo guardar en este dispositivo"); }
}

// ---------- Fechas ----------
function hoyISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function mesDeHoy() { return hoyISO().slice(0, 7); }
function ymDe(a, m) { const d = new Date(a, m, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }

function sumarMeses(iso, n) {
  const [a, m, d] = iso.split("-").map(Number);
  const ultimoDia = new Date(a, m - 1 + n + 1, 0).getDate();
  const f = new Date(a, m - 1 + n, Math.min(d, ultimoDia));
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
}

function moverMes(delta) {
  const [a, m] = mesVista.split("-").map(Number);
  mesVista = ymDe(a, m - 1 + delta);
  pintar();
}

function nombreMes(ym) {
  const [a, m] = ym.split("-").map(Number);
  const t = new Date(a, m - 1, 1).toLocaleDateString("es-MX", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function nombreMesCorto(ym) {
  const [a, m] = ym.split("-").map(Number);
  const t = new Date(a, m - 1, 1).toLocaleDateString("es-MX", { month: "short" }).replace(".", "");
  return `${t.charAt(0).toUpperCase() + t.slice(1)} ${a}`;
}
function fechaCorta(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

// ---------- Cálculos ----------
// Las mensualidades a MSI se cuentan en su categoría real. Como el pago de la tarjeta
// ya incluye esa mensualidad, se descuenta del pago de esa tarjeta en el mismo mes.
function calcularMes(ym) {
  const delMes = datos.gastos.filter((g) => g.fecha.startsWith(ym));
  const porCategoria = {};
  const msi = {}, pagos = {};
  delMes.forEach((g) => {
    porCategoria[g.categoria] = (porCategoria[g.categoria] || 0) + g.monto;
    if (g.grupo && g.tarjeta) msi[g.tarjeta] = (msi[g.tarjeta] || 0) + g.monto;
    if (TARJETAS.includes(g.categoria)) pagos[g.categoria] = (pagos[g.categoria] || 0) + g.monto;
  });
  const descontado = {};
  TARJETAS.forEach((t) => {
    descontado[t] = Math.min(msi[t] || 0, pagos[t] || 0);
    if (descontado[t]) porCategoria[t] -= descontado[t];
  });
  const total = Object.values(porCategoria).reduce((s, v) => s + v, 0);
  return { delMes, porCategoria, total, msi, pagos, descontado };
}

function acumulado(categoria) {
  return datos.gastos.filter((g) => g.categoria === categoria).reduce((s, g) => s + g.monto, 0);
}

function mesesHasta(ym) {
  const [va, vm] = ym.split("-").map(Number);
  const hoy = new Date();
  return Math.max(1, (va - hoy.getFullYear()) * 12 + (vm - 1 - hoy.getMonth()));
}

function repartir(total, n) {
  const centavos = Math.round(total * 100);
  const base = Math.floor(centavos / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? centavos - base * (n - 1) : base) / 100);
}

// ---------- Acciones ----------
function guardarGasto(evento) {
  evento.preventDefault();
  const fecha = $("fecha").value;
  const monto = parseFloat($("monto").value);
  const categoria = $("categoria").value;
  const descripcion = $("descripcion").value.trim();
  const esMSI = $("esMSI").checked;

  if (!fecha) return mostrarError("Elige la fecha.");
  if (!(monto > 0)) return mostrarError("Escribe un monto mayor a cero.");
  if (esMSI && TARJETAS.includes(categoria)) return mostrarError("Una compra a meses va en la categoría de lo que compraste, no en el pago de la tarjeta.");
  mostrarError("");

  // Al editar, primero se quita lo anterior (un gasto o toda la compra a meses)
  if (editando?.grupo) datos.gastos = datos.gastos.filter((g) => g.grupo !== editando.grupo);
  if (editando?.id) datos.gastos = datos.gastos.filter((g) => g.id !== editando.id);

  if (esMSI) {
    const meses = parseInt($("mesesMSI").value, 10);
    const tarjeta = $("tarjetaMSI").value;
    const grupo = nuevoId();
    repartir(monto, meses).forEach((parte, i) => {
      datos.gastos.push({
        id: nuevoId(), fecha: sumarMeses(fecha, i), monto: parte, categoria, descripcion,
        grupo, tarjeta, parcialidad: i + 1, parcialidades: meses, montoTotal: monto, fechaCompra: fecha
      });
    });
    avisar(`Compra guardada en ${meses} mensualidades`);
  } else {
    datos.gastos.push({ id: nuevoId(), fecha, monto, categoria, descripcion });
    avisar(editando ? "Gasto actualizado" : "Gasto guardado");
  }

  guardar();
  mesVista = fecha.slice(0, 7);
  limpiarFormulario();
  pintar();
}

function nuevoId() { return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()); }

function mostrarFormulario(abrir) {
  $("seccionGasto").classList.toggle("oculto", !abrir);
  $("btnNuevoGasto").setAttribute("aria-expanded", String(abrir));
  $("btnNuevoGasto").textContent = abrir ? "Cerrar formulario" : "+ Nuevo gasto";
  if (abrir) $("seccionGasto").scrollIntoView({ behavior: "smooth", block: "start" });
}

function editarGasto(id) {
  const g = datos.gastos.find((x) => x.id === id);
  if (!g) return;
  asegurarOpcion(g.categoria);
  $("categoria").value = g.categoria;
  $("descripcion").value = g.descripcion || "";
  if (g.grupo) {
    editando = { grupo: g.grupo };
    $("fecha").value = g.fechaCompra;
    $("monto").value = g.montoTotal;
    $("esMSI").checked = true;
    $("tarjetaMSI").value = g.tarjeta;
    $("mesesMSI").value = String(g.parcialidades);
    $("tituloForm").textContent = "Editar compra a meses";
  } else {
    editando = { id };
    $("fecha").value = g.fecha;
    $("monto").value = g.monto;
    $("esMSI").checked = false;
    $("tituloForm").textContent = "Editar gasto";
  }
  actualizarBloqueMSI();
  $("btnGuardar").textContent = "Guardar cambios";
  $("btnCancelar").classList.remove("oculto");
  mostrarFormulario(true);
}

function eliminarGasto(id) {
  const g = datos.gastos.find((x) => x.id === id);
  if (!g) return;
  if (g.grupo) {
    const texto = g.descripcion || g.categoria;
    if (!confirm(`«${texto}» es una compra a ${g.parcialidades} meses por ${dinero.format(g.montoTotal)}.\n¿Eliminar las ${g.parcialidades} mensualidades?`)) return;
    datos.gastos = datos.gastos.filter((x) => x.grupo !== g.grupo);
  } else {
    if (!confirm(`¿Eliminar ${dinero.format(g.monto)} de ${g.categoria}?`)) return;
    datos.gastos = datos.gastos.filter((x) => x.id !== id);
  }
  limpiarFormulario();
  guardar();
  pintar();
  avisar("Eliminado");
}

function limpiarFormulario() {
  editando = null;
  $("formGasto").reset();
  $("fecha").value = hoyISO();
  $("tituloForm").textContent = "Nuevo gasto";
  $("btnGuardar").textContent = "Guardar gasto";
  $("btnCancelar").classList.add("oculto");
  mostrarFormulario(false);
  actualizarBloqueMSI();
  mostrarError("");
}

function actualizarBloqueMSI() {
  const activo = $("esMSI").checked;
  $("bloqueMSI").classList.toggle("oculto", !activo);
  $("etiquetaMonto").textContent = activo ? "Monto total de la compra" : "Monto";
  if (!activo) return;
  const monto = parseFloat($("monto").value);
  const meses = parseInt($("mesesMSI").value, 10);
  const fecha = $("fecha").value || hoyISO();
  if (!(monto > 0)) { $("vistaMSI").textContent = "Escribe el monto total y la app lo divide por mes."; return; }
  const ultima = nombreMes(sumarMeses(fecha, meses - 1).slice(0, 7)).toLowerCase();
  $("vistaMSI").textContent = `${meses} pagos de ${dinero.format(monto / meses)}, de ${nombreMes(fecha.slice(0, 7)).toLowerCase()} a ${ultima}. ` +
    `Al registrar el pago de ${$("tarjetaMSI").value}, la app descuenta la mensualidad para no contarla dos veces.`;
}

function guardarAjustes(evento) {
  evento.preventDefault();
  const num = (id) => { const v = parseFloat($(id).value); return v >= 0 ? v : 0; };
  datos.config.ingreso = num("cfgIngreso");
  datos.config.metaPortugal = num("cfgMeta");
  datos.config.metaFondo = num("cfgMetaFondo");
  if ($("cfgViaje").value) datos.config.fechaViaje = $("cfgViaje").value;
  datos.config.presupuestos = leerPresupuestos();
  guardar();
  pintar();
  avisar("Ajustes guardados");
}

function leerPresupuestos() {
  const p = {};
  document.querySelectorAll("[data-presupuesto]").forEach((inp) => {
    const v = parseFloat(inp.value);
    if (v > 0) p[inp.dataset.presupuesto] = v;
  });
  return p;
}

function restaurarExcel() {
  if (!confirm("¿Regresar todos los presupuestos a los montos de tu Excel?")) return;
  datos.config.presupuestos = { ...PRESUPUESTO_EXCEL };
  guardar();
  pintar();
  avisar("Presupuesto del Excel restaurado");
}

function exportar() {
  const blob = new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `finanzas-respaldo-${hoyISO()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function importar(evento) {
  const archivo = evento.target.files[0];
  if (!archivo) return;
  const lector = new FileReader();
  lector.onload = () => {
    try {
      const nuevo = JSON.parse(lector.result);
      if (!Array.isArray(nuevo.gastos)) throw new Error("formato");
      if (!confirm(`Esto reemplazará tus datos actuales con ${nuevo.gastos.length} movimientos. ¿Continuar?`)) return;
      localStorage.setItem(CLAVE, JSON.stringify(nuevo));
      datos = cargar();
      pintar();
      avisar("Respaldo restaurado");
    } catch {
      avisar("El archivo no es un respaldo válido");
    }
    evento.target.value = "";
  };
  lector.readAsText(archivo);
}

// ---------- Pantalla ----------
function llenarCategorias() {
  $("categoria").innerHTML = GRUPOS.map((g) =>
    `<optgroup label="${escapar(g.nombre)}">${g.cats.map(([c]) =>
      `<option value="${escapar(c)}">${escapar(TARJETAS.includes(c) ? `Pago ${c}` : c)}</option>`).join("")}</optgroup>`
  ).join("");
}

function asegurarOpcion(cat) {
  if ([...$("categoria").options].some((o) => o.value === cat)) return;
  const op = document.createElement("option");
  op.value = op.textContent = cat;
  $("categoria").appendChild(op);
}

function pintar() {
  const { ingreso, presupuestos } = datos.config;
  const mes = calcularMes(mesVista);
  const disponible = ingreso - mes.total;

  $("mesActual").textContent = nombreMesCorto(mesVista);
  $("ingreso").textContent = dineroResumen.format(ingreso);
  $("gastado").textContent = dineroResumen.format(mes.total);
  $("disponible").textContent = dineroResumen.format(disponible);
  $("disponible").classList.toggle("negativo", disponible < 0);

  const pct = ingreso > 0 ? (mes.total / ingreso) * 100 : 0;
  $("barraGasto").style.width = Math.min(pct, 100) + "%";
  $("barraGasto").classList.toggle("alerta", pct > 90);
  $("textoGasto").textContent = disponible < 0
    ? `Te pasaste por ${dineroResumen.format(-disponible)} este mes.`
    : `Llevas ${pct.toFixed(0)}% de tu ingreso gastado (incluye lo que apartas para ahorro).`;

  const excedidas = CATEGORIAS.filter((c) => presupuestos[c] && (mes.porCategoria[c] || 0) > presupuestos[c]);
  const nombreCorto = {
    "Mantenimiento de casa": "Casa",
    "Mantenimiento del auto": "Auto",
    "Pago AMEX": "AMEX",
    "Pago BBVA": "BBVA"
  };
  $("bloqueExcedidas").classList.toggle("oculto", !excedidas.length);
  $("textoPresupuesto").innerHTML = excedidas
    .map((c) => `<span class="chip"><i></i>${escapar(nombreCorto[c] || c)}</span>`)
    .join("");

  pintarMetas();
  pintarCategorias(mes);
  pintarMSI();
  pintarGrafica();
  pintarTabla(mes.delMes);
  pintarAjustes();
}

function pintarMetas() {
  const { metaPortugal, fechaViaje, metaFondo, presupuestos } = datos.config;

  // Portugal
  const ahorrado = acumulado("Portugal 2027");
  const meses = mesesHasta(fechaViaje);
  const viaje = nombreMes(fechaViaje).toLowerCase();
  if (!metaPortugal) {
    pintarBarra("Portugal", 0, dinero.format(ahorrado), "Define tu meta en Ajustes.");
  } else {
    const falta = metaPortugal - ahorrado;
    const pct = (ahorrado / metaPortugal) * 100;
    let detalle;
    if (falta <= 0) {
      detalle = `¡Meta alcanzada con ${dinero.format(ahorrado)}! Boa viagem 🎉`;
    } else {
      const necesario = falta / meses;
      const planeado = presupuestos["Portugal 2027"] || 0;
      detalle = `${dinero.format(ahorrado)} de ${dinero.format(metaPortugal)}. Para llegar a ${viaje} necesitas ${dinero.format(necesario)} al mes durante ${meses} meses.`;
      if (planeado && planeado < necesario) {
        detalle += ` Con lo presupuestado (${dinero.format(planeado)}/mes) juntarías ${dinero.format(ahorrado + planeado * meses)}.`;
      } else if (planeado) {
        detalle += " Tu presupuesto mensual alcanza para lograrlo.";
      }
    }
    pintarBarra("Portugal", pct, `${pct.toFixed(1)}%`, detalle);
  }

  // Fondo de emergencia
  const fondo = acumulado("Fondo de emergencia");
  if (!metaFondo) {
    pintarBarra("Fondo", 0, dinero.format(fondo), "Define tu meta en Ajustes.");
  } else {
    const pct = (fondo / metaFondo) * 100;
    const aporte = presupuestos["Fondo de emergencia"] || 0;
    const falta = metaFondo - fondo;
    let detalle = `${dinero.format(fondo)} de ${dinero.format(metaFondo)} (3 meses de gastos).`;
    if (falta > 0 && aporte) detalle += ` Con ${dinero.format(aporte)} al mes llegas en ${Math.ceil(falta / aporte)} meses.`;
    if (falta <= 0) detalle = `¡Fondo completo con ${dinero.format(fondo)}!`;
    pintarBarra("Fondo", pct, `${pct.toFixed(1)}%`, detalle);
  }
}

function pintarBarra(nombre, pct, texto, detalle) {
  $("barra" + nombre).style.width = Math.min(Math.max(pct, 0), 100) + "%";
  $("texto" + nombre).textContent = texto;
  $("detalle" + nombre).textContent = detalle;
}

function pintarCategorias(mes) {
  const presupuestos = datos.config.presupuestos;
  const { porCategoria, descontado } = mes;
  const extras = Object.keys(porCategoria).filter((c) => !CATEGORIAS.includes(c));
  const grupos = extras.length ? [...GRUPOS, { nombre: "Categorías anteriores", cats: extras.map((c) => [c, 0]) }] : GRUPOS;

  $("listaCategorias").innerHTML = grupos.map((g) => {
    const filas = g.cats.map(([c]) => c).filter((c) => porCategoria[c] || presupuestos[c]);
    if (!filas.length) return "";
    const gastoGrupo = filas.reduce((s, c) => s + (porCategoria[c] || 0), 0);
    const topeGrupo = filas.reduce((s, c) => s + (presupuestos[c] || 0), 0);
    const excede = topeGrupo && gastoGrupo > topeGrupo;
    return `
    <details class="grupo" ${gastoGrupo ? "open" : ""}>
      <summary class="grupo-titulo"><span>${escapar(g.nombre)}</span><span class="${excede ? "excedido" : ""}">${dinero.format(gastoGrupo)} <small>de ${dinero.format(topeGrupo)}</small></span></summary>
      <ul class="categorias">${filas.map((c) => filaCategoria(c, porCategoria[c] || 0, presupuestos[c], descontado[c])).join("")}</ul>
    </details>`;
  }).join("");
}

function filaCategoria(cat, suma, tope, descuento) {
  let ancho = 0, clase = "", detalle;
  if (tope) {
    const pct = (suma / tope) * 100;
    ancho = Math.min(pct, 100);
    clase = pct > 100 ? "alerta" : pct >= 80 ? "cuidado" : "";
    detalle = suma > tope
      ? `<span class="excedido">Excedido por ${dinero.format(suma - tope)}</span>`
      : `Quedan ${dinero.format(tope - suma)} de ${dinero.format(tope)}`;
  } else {
    detalle = "Sin presupuesto";
  }
  if (descuento) detalle += ` · se descontaron ${dinero.format(descuento)} de compras a meses`;
  const nombre = TARJETAS.includes(cat) ? `Pago ${cat}` : cat;
  return `
    <li>
      <div class="fila"><span>${escapar(nombre)}</span><b>${dinero.format(suma)}</b></div>
      <div class="barra"><div class="${clase}" style="width:${ancho}%"></div></div>
      <small class="detalle">${detalle}</small>
    </li>`;
}

function pintarMSI() {
  const hoy = hoyISO();
  const grupos = {};
  datos.gastos.filter((g) => g.grupo).forEach((g) => (grupos[g.grupo] ||= []).push(g));
  const activas = Object.values(grupos)
    .map((partes) => partes.sort((a, b) => a.parcialidad - b.parcialidad))
    .filter((partes) => partes[partes.length - 1].fecha.slice(0, 7) >= mesDeHoy());

  if (!activas.length) {
    $("listaMSI").innerHTML = `<p class="vacio">No tienes compras a meses activas. Marca “Compra a meses sin intereses” al registrar una.</p>`;
    return;
  }
  const pendienteTotal = activas.flat().filter((g) => g.fecha > hoy).reduce((s, g) => s + g.monto, 0);
  $("listaMSI").innerHTML = `<ul class="lista-msi">${activas.map((partes) => {
    const p = partes[0];
    const pagadas = partes.filter((g) => g.fecha <= hoy).length;
    const resta = partes.filter((g) => g.fecha > hoy).reduce((s, g) => s + g.monto, 0);
    const fin = nombreMes(partes[partes.length - 1].fecha.slice(0, 7)).toLowerCase();
    return `<li>
      <div class="fila"><span>${escapar(p.descripcion || p.categoria)}</span><b>${dinero.format(p.monto)}/mes</b></div>
      <div class="pasos">${partes.map((g) => `<i class="${g.fecha <= hoy ? "hecho" : ""}"></i>`).join("")}</div>
      <small class="detalle">${escapar(p.tarjeta)} · ${escapar(p.categoria)} · ${pagadas} de ${p.parcialidades} · resta ${dinero.format(resta)} · termina en ${fin}</small>
    </li>`;
  }).join("")}</ul>
  <p class="nota">Por pagar en meses siguientes: <b>${dinero.format(pendienteTotal)}</b></p>`;
}

function pintarGrafica() {
  const ingreso = datos.config.ingreso;
  const [a, m] = mesVista.split("-").map(Number);
  const meses = [];
  for (let k = 5; k >= 0; k--) {
    const ym = ymDe(a, m - 1 - k);
    const [ya, ym2] = ym.split("-").map(Number);
    meses.push({ ym, total: calcularMes(ym).total,
      etiqueta: new Date(ya, ym2 - 1, 1).toLocaleDateString("es-MX", { month: "short" }).replace(".", "") });
  }
  const W = 340, H = 190, izq = 8, der = 8, arriba = 22, abajo = 26;
  const maximo = Math.max(ingreso, ...meses.map((x) => x.total), 1) * 1.08;
  const alto = H - arriba - abajo;
  const paso = (W - izq - der) / meses.length;
  const anchoBarra = paso * 0.58;
  const y = (v) => arriba + alto - (v / maximo) * alto;

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gasto de los últimos 6 meses">`;
  meses.forEach((x, i) => {
    const cx = izq + paso * i + paso / 2;
    const h = Math.max((x.total / maximo) * alto, 0);
    const clases = ["g-barra", x.total > ingreso ? "excede" : "", x.ym === mesVista ? "actual" : ""].join(" ");
    svg += `<g class="g-mes" data-mes="${x.ym}" tabindex="0">
      <rect x="${izq + paso * i}" y="0" width="${paso}" height="${H}" fill="transparent"/>
      <rect class="${clases}" x="${cx - anchoBarra / 2}" y="${arriba + alto - h}" width="${anchoBarra}" height="${h}" rx="4"/>
      ${x.total ? `<text class="g-valor" x="${cx}" y="${arriba + alto - h - 6}">${dineroCorto.format(x.total)}</text>` : ""}
      <text class="g-etiqueta ${x.ym === mesVista ? "actual" : ""}" x="${cx}" y="${H - 8}">${x.etiqueta}</text>
    </g>`;
  });
  if (ingreso > 0) svg += `<line class="g-ingreso" x1="${izq}" x2="${W - der}" y1="${y(ingreso)}" y2="${y(ingreso)}"/>`;
  svg += `</svg>`;
  $("grafica").innerHTML = svg;

  const conGasto = meses.filter((x) => x.total);
  $("notaGrafica").textContent = conGasto.length
    ? `Promedio: ${dinero.format(conGasto.reduce((s, x) => s + x.total, 0) / conGasto.length)} al mes. La línea punteada es tu ingreso. Toca una barra para ver ese mes.`
    : "Cuando registres gastos, aquí verás cómo cambian mes con mes.";
}

function pintarTabla(delMes) {
  const filas = [...delMes].sort((a, b) => b.fecha.localeCompare(a.fecha));
  if (!filas.length) {
    $("tabla").innerHTML = `<tr><td colspan="4" class="vacio">Registra tu primer gasto del mes arriba.</td></tr>`;
    return;
  }
  $("tabla").innerHTML = filas.map((g) => {
    const nombre = TARJETAS.includes(g.categoria) ? `Pago ${g.categoria}` : g.categoria;
    const extra = [g.descripcion, g.grupo ? `${g.tarjeta} ${g.parcialidad}/${g.parcialidades} MSI` : ""].filter(Boolean).join(" · ");
    return `<tr>
      <td>${fechaCorta(g.fecha)}</td>
      <td>${escapar(nombre)}${extra ? `<small>${escapar(extra)}</small>` : ""}</td>
      <td class="num">${dinero.format(g.monto)}</td>
      <td class="acciones-fila">
        <button data-editar="${g.id}" aria-label="Editar">✏️</button>
        <button data-borrar="${g.id}" aria-label="Eliminar">🗑️</button>
      </td>
    </tr>`;
  }).join("");
}

function pintarAjustes() {
  const c = datos.config;
  $("cfgIngreso").value = c.ingreso;
  $("cfgMeta").value = c.metaPortugal || "";
  $("cfgViaje").value = c.fechaViaje;
  $("cfgMetaFondo").value = c.metaFondo || "";
  $("cfgPresupuestos").innerHTML = GRUPOS.map((g) => `
    <p class="sub">${escapar(g.nombre)}</p>
    <div class="rejilla">${g.cats.map(([cat]) => `
      <label>${escapar(TARJETAS.includes(cat) ? `Pago ${cat}` : cat)}
        <input type="number" min="0" step="0.01" inputmode="decimal" placeholder="Sin límite"
          data-presupuesto="${escapar(cat)}" value="${c.presupuestos[cat] || ""}">
      </label>`).join("")}
    </div>`).join("");
  actualizarBalance();
}

function actualizarBalance() {
  const total = Object.values(leerPresupuestos()).reduce((s, v) => s + v, 0);
  const ingreso = parseFloat($("cfgIngreso").value) || 0;
  const resto = ingreso - total;
  $("balancePresupuesto").innerHTML = `Presupuestado: <b>${dinero.format(total)}</b> · ` +
    (Math.abs(resto) < 0.5 ? `Todo tu ingreso está asignado ✔`
      : resto > 0 ? `Sin asignar: <b>${dinero.format(resto)}</b>`
      : `<span class="excedido">Te pasas del ingreso por ${dinero.format(-resto)}</span>`);
}

function escapar(texto) {
  const div = document.createElement("div");
  div.textContent = texto;
  return div.innerHTML.replace(/"/g, "&quot;");
}

function mostrarError(msg) { $("errorForm").textContent = msg; }

let temporizador;
function avisar(msg) {
  const el = $("aviso");
  el.textContent = msg;
  el.classList.add("visible");
  clearTimeout(temporizador);
  temporizador = setTimeout(() => el.classList.remove("visible"), 2400);
}

// ---------- Eventos ----------
$("formGasto").addEventListener("submit", guardarGasto);
$("btnNuevoGasto").addEventListener("click", () => {
  const abrir = $("seccionGasto").classList.contains("oculto");
  if (!abrir && editando) limpiarFormulario();
  else mostrarFormulario(abrir);
  if (abrir) $("monto").focus({ preventScroll: true });
});
document.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".nav-inferior button").forEach((n) => n.classList.toggle("activo", n.dataset.ir === b.dataset.ir));
  $(b.dataset.ir).scrollIntoView({ behavior: "smooth", block: "start" });
}));
$("btnCancelar").addEventListener("click", limpiarFormulario);
["esMSI", "mesesMSI", "tarjetaMSI", "monto", "fecha"].forEach((id) => $(id).addEventListener("input", actualizarBloqueMSI));
$("esMSI").addEventListener("change", actualizarBloqueMSI);
$("formAjustes").addEventListener("submit", guardarAjustes);
$("formAjustes").addEventListener("input", (e) => { if (e.target.dataset.presupuesto !== undefined || e.target.id === "cfgIngreso") actualizarBalance(); });
$("btnRestaurarExcel").addEventListener("click", restaurarExcel);
$("mesAnterior").addEventListener("click", () => moverMes(-1));
$("mesSiguiente").addEventListener("click", () => moverMes(1));
$("btnExportar").addEventListener("click", exportar);
$("archivoImportar").addEventListener("change", importar);
$("grafica").addEventListener("click", (e) => {
  const g = e.target.closest("[data-mes]");
  if (g) { mesVista = g.dataset.mes; pintar(); }
});
$("grafica").addEventListener("keydown", (e) => {
  const g = e.target.closest("[data-mes]");
  if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); mesVista = g.dataset.mes; pintar(); }
});
$("tabla").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.editar) editarGasto(b.dataset.editar);
  if (b.dataset.borrar) eliminarGasto(b.dataset.borrar);
});

llenarCategorias();
limpiarFormulario();
pintar();
