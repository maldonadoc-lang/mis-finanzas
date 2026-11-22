// ===== Mis Finanzas: lógica principal =====
// Todos los datos se guardan en el navegador (localStorage) del dispositivo.

const CLAVE = "misFinanzas.v1";
const CATEGORIA_AHORRO = "Portugal 2027";

const estadoInicial = {
  gastos: [],              // { id, fecha:"YYYY-MM-DD", monto, categoria, descripcion }
  config: { ingreso: 94000, metaPortugal: 100000, fechaViaje: "2027-07", presupuestos: {} }
};

let datos = cargar();
let mesVista = mesDeHoy();   // "YYYY-MM"
let editandoId = null;

const $ = (id) => document.getElementById(id);
const dinero = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const dineroCorto = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", notation: "compact", maximumFractionDigits: 1 });
const CATEGORIAS = [...document.querySelectorAll("#categoria option")].map((o) => o.value);

// ---------- Almacenamiento ----------
function cargar() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE));
    if (guardado && Array.isArray(guardado.gastos)) {
      const config = { ...estadoInicial.config, ...guardado.config };
      if (!config.metaPortugal) config.metaPortugal = estadoInicial.config.metaPortugal;
      if (!config.presupuestos) config.presupuestos = {};
      return { gastos: guardado.gastos, config };
    }
  } catch (e) { console.warn("No se pudieron leer los datos:", e); }
  return structuredClone(estadoInicial);
}

function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(datos));
  } catch (e) {
    avisar("No se pudo guardar en este dispositivo");
  }
}

// ---------- Fechas ----------
function hoyISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function mesDeHoy() { return hoyISO().slice(0, 7); }

function moverMes(delta) {
  const [a, m] = mesVista.split("-").map(Number);
  const d = new Date(a, m - 1 + delta, 1);
  mesVista = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  pintar();
}

function nombreMes(ym) {
  const [a, m] = ym.split("-").map(Number);
  const t = new Date(a, m - 1, 1).toLocaleDateString("es-MX", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function fechaCorta(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(a, m - 1, d).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
}

// ---------- Acciones ----------
function agregarGasto(evento) {
  if (evento) evento.preventDefault();

  const fecha = $("fecha").value;
  const monto = parseFloat($("monto").value);
  const categoria = $("categoria").value;
  const descripcion = $("descripcion").value.trim();

  if (!fecha) return mostrarError("Elige la fecha del gasto.");
  if (!(monto > 0)) return mostrarError("Escribe un monto mayor a cero.");
  mostrarError("");

  if (editandoId) {
    const g = datos.gastos.find((x) => x.id === editandoId);
    Object.assign(g, { fecha, monto, categoria, descripcion });
    avisar("Gasto actualizado");
  } else {
    datos.gastos.push({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), fecha, monto, categoria, descripcion });
    avisar("Gasto guardado");
  }

  guardar();
  mesVista = fecha.slice(0, 7);   // mostrar el mes del gasto recién capturado
  limpiarFormulario();
  pintar();
}

function editarGasto(id) {
  const g = datos.gastos.find((x) => x.id === id);
  if (!g) return;
  editandoId = id;
  $("fecha").value = g.fecha;
  $("monto").value = g.monto;
  $("categoria").value = g.categoria;
  $("descripcion").value = g.descripcion || "";
  $("tituloForm").textContent = "Editar gasto";
  $("btnGuardar").textContent = "Guardar cambios";
  $("btnCancelar").classList.remove("oculto");
  $("formGasto").scrollIntoView({ behavior: "smooth", block: "center" });
  $("monto").focus();
}

function eliminarGasto(id) {
  const g = datos.gastos.find((x) => x.id === id);
  if (!g) return;
  if (!confirm(`¿Eliminar ${dinero.format(g.monto)} de ${g.categoria}?`)) return;
  datos.gastos = datos.gastos.filter((x) => x.id !== id);
  if (editandoId === id) limpiarFormulario();
  guardar();
  pintar();
  avisar("Gasto eliminado");
}

function limpiarFormulario() {
  editandoId = null;
  $("formGasto").reset();
  $("fecha").value = hoyISO();
  $("tituloForm").textContent = "Nuevo gasto";
  $("btnGuardar").textContent = "Guardar gasto";
  $("btnCancelar").classList.add("oculto");
  mostrarError("");
}

function guardarAjustes(evento) {
  evento.preventDefault();
  const ingreso = parseFloat($("cfgIngreso").value);
  const meta = parseFloat($("cfgMeta").value);
  datos.config.ingreso = ingreso >= 0 ? ingreso : 0;
  datos.config.metaPortugal = meta >= 0 ? meta : 0;
  if ($("cfgViaje").value) datos.config.fechaViaje = $("cfgViaje").value;
  const presupuestos = {};
  document.querySelectorAll("[data-presupuesto]").forEach((inp) => {
    const v = parseFloat(inp.value);
    if (v > 0) presupuestos[inp.dataset.presupuesto] = v;
  });
  datos.config.presupuestos = presupuestos;
  guardar();
  pintar();
  avisar("Ajustes guardados");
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
      datos = { gastos: nuevo.gastos, config: { ...estadoInicial.config, ...nuevo.config } };
      guardar();
      pintar();
      avisar("Respaldo restaurado");
    } catch {
      avisar("El archivo no es un respaldo válido");
    }
    evento.target.value = "";
  };
  lector.readAsText(archivo);
}

// ---------- Pintar pantalla ----------
function pintar() {
  const { ingreso, metaPortugal } = datos.config;
  const delMes = datos.gastos
    .filter((g) => g.fecha.startsWith(mesVista))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  const gastado = delMes.reduce((s, g) => s + g.monto, 0);
  const disponible = ingreso - gastado;

  $("mesActual").textContent = nombreMes(mesVista);
  $("ingreso").textContent = dinero.format(ingreso);
  $("gastado").textContent = dinero.format(gastado);
  $("disponible").textContent = dinero.format(disponible);
  $("disponible").classList.toggle("negativo", disponible < 0);

  const pctGasto = ingreso > 0 ? (gastado / ingreso) * 100 : 0;
  $("barraGasto").style.width = Math.min(pctGasto, 100) + "%";
  $("barraGasto").classList.toggle("alerta", pctGasto > 90);
  $("textoGasto").textContent = disponible < 0
    ? `Te pasaste por ${dinero.format(-disponible)} este mes.`
    : `Llevas ${pctGasto.toFixed(0)}% de tu ingreso gastado.`;

  pintarPortugal(metaPortugal);
  pintarCategorias(delMes, gastado);
  pintarGrafica();
  pintarTabla(delMes);

  $("cfgIngreso").value = ingreso;
  $("cfgMeta").value = metaPortugal || "";
  $("cfgViaje").value = datos.config.fechaViaje;
  pintarAjustesPresupuesto();
}

function pintarPortugal(meta) {
  // El ahorro de Portugal se acumula de todos los meses, no solo del mes en pantalla
  const ahorrado = datos.gastos
    .filter((g) => g.categoria === CATEGORIA_AHORRO)
    .reduce((s, g) => s + g.monto, 0);

  if (!meta) {
    $("barraPortugal").style.width = "0%";
    $("textoPortugal").textContent = dinero.format(ahorrado);
    $("detallePortugal").textContent = "Define tu meta en Ajustes para ver tu avance.";
    return;
  }
  const pct = (ahorrado / meta) * 100;
  $("barraPortugal").style.width = Math.min(pct, 100) + "%";
  $("textoPortugal").textContent = `${pct.toFixed(1)}%`;

  const falta = meta - ahorrado;
  if (falta <= 0) {
    $("detallePortugal").textContent = `¡Meta alcanzada! Llevas ${dinero.format(ahorrado)}. Boa viagem 🎉`;
    return;
  }
  // Cuánto ahorrar al mes para llegar al mes del viaje
  const [va, vm] = datos.config.fechaViaje.split("-").map(Number);
  const hoy = new Date();
  const meses = Math.max(1, (va - hoy.getFullYear()) * 12 + (vm - 1 - hoy.getMonth()));
  $("detallePortugal").textContent =
    `${dinero.format(ahorrado)} de ${dinero.format(meta)}. Faltan ${dinero.format(falta)}: ` +
    `unos ${dinero.format(falta / meses)} al mes durante ${meses} ${meses === 1 ? "mes" : "meses"} ` +
    `para llegar a ${nombreMes(datos.config.fechaViaje).toLowerCase()}.`;
}

function pintarCategorias(delMes, total) {
  const lista = $("listaCategorias");
  const presupuestos = datos.config.presupuestos || {};
  const sumas = {};
  delMes.forEach((g) => (sumas[g.categoria] = (sumas[g.categoria] || 0) + g.monto));

  // Se muestran las categorías con gasto o con presupuesto asignado
  const cats = CATEGORIAS.filter((c) => sumas[c] || presupuestos[c]);
  Object.keys(sumas).forEach((c) => { if (!cats.includes(c)) cats.push(c); });
  cats.sort((a, b) => (sumas[b] || 0) - (sumas[a] || 0));

  if (!cats.length) {
    lista.innerHTML = `<li class="vacio">Aún no hay gastos este mes.</li>`;
    return;
  }
  lista.innerHTML = cats.map((cat) => {
    const suma = sumas[cat] || 0;
    const tope = presupuestos[cat];
    let ancho, detalle = "", clase = "";
    if (tope) {
      const pct = (suma / tope) * 100;
      ancho = Math.min(pct, 100);
      clase = pct > 100 ? "alerta" : pct >= 80 ? "cuidado" : "";
      detalle = suma > tope
        ? `<span class="excedido">Excedido por ${dinero.format(suma - tope)}</span>`
        : `Quedan ${dinero.format(tope - suma)} de ${dinero.format(tope)}`;
    } else {
      ancho = total ? (suma / total) * 100 : 0;
      detalle = "Sin presupuesto";
    }
    return `
    <li>
      <div class="fila"><span>${escapar(cat)}</span><b>${dinero.format(suma)}</b></div>
      <div class="barra"><div class="${clase}" style="width:${ancho}%"></div></div>
      <small class="detalle">${detalle}</small>
    </li>`;
  }).join("");
}

function pintarAjustesPresupuesto() {
  const cont = $("cfgPresupuestos");
  const presupuestos = datos.config.presupuestos || {};
  cont.innerHTML = CATEGORIAS.map((c) => `
    <label>${escapar(c)}
      <input type="number" min="0" step="0.01" inputmode="decimal" placeholder="Sin límite"
        data-presupuesto="${escapar(c)}" value="${presupuestos[c] || ""}">
    </label>`).join("");
}

// Gráfica de barras de los últimos 6 meses (hasta el mes en pantalla)
function pintarGrafica() {
  const ingreso = datos.config.ingreso;
  const meses = [];
  const [a, m] = mesVista.split("-").map(Number);
  for (let k = 5; k >= 0; k--) {
    const d = new Date(a, m - 1 - k, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const total = datos.gastos.filter((g) => g.fecha.startsWith(ym)).reduce((s, g) => s + g.monto, 0);
    meses.push({ ym, total, etiqueta: d.toLocaleDateString("es-MX", { month: "short" }).replace(".", "") });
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
    const h = (x.total / maximo) * alto;
    const clases = ["g-barra", x.total > ingreso ? "excede" : "", x.ym === mesVista ? "actual" : ""].join(" ");
    svg += `<g class="g-mes" data-mes="${x.ym}" tabindex="0">
      <rect x="${izq + paso * i}" y="0" width="${paso}" height="${H}" fill="transparent"/>
      <rect class="${clases}" x="${cx - anchoBarra / 2}" y="${arriba + alto - h}" width="${anchoBarra}" height="${Math.max(h, 0)}" rx="4"/>
      ${x.total ? `<text class="g-valor" x="${cx}" y="${arriba + alto - h - 6}">${dineroCorto.format(x.total)}</text>` : ""}
      <text class="g-etiqueta ${x.ym === mesVista ? "actual" : ""}" x="${cx}" y="${H - 8}">${x.etiqueta}</text>
    </g>`;
  });
  if (ingreso > 0) {
    svg += `<line class="g-ingreso" x1="${izq}" x2="${W - der}" y1="${y(ingreso)}" y2="${y(ingreso)}"/>`;
  }
  svg += `</svg>`;

  const promedio = meses.reduce((s, x) => s + x.total, 0) / meses.filter((x) => x.total).length || 0;
  $("grafica").innerHTML = svg;
  $("notaGrafica").textContent = promedio
    ? `Promedio de gasto: ${dinero.format(promedio)} al mes. La línea punteada es tu ingreso. Toca una barra para ver ese mes.`
    : "Cuando registres gastos, aquí verás cómo cambian mes con mes.";
}

function pintarTabla(delMes) {
  const tabla = $("tabla");
  if (!delMes.length) {
    tabla.innerHTML = `<tr><td colspan="4" class="vacio">Registra tu primer gasto del mes arriba.</td></tr>`;
    return;
  }
  tabla.innerHTML = delMes.map((g) => `
    <tr>
      <td>${fechaCorta(g.fecha)}</td>
      <td>${escapar(g.categoria)}${g.descripcion ? `<small>${escapar(g.descripcion)}</small>` : ""}</td>
      <td class="num">${dinero.format(g.monto)}</td>
      <td class="acciones-fila">
        <button data-editar="${g.id}" aria-label="Editar">✏️</button>
        <button data-borrar="${g.id}" aria-label="Eliminar">🗑️</button>
      </td>
    </tr>`).join("");
}

function escapar(texto) {
  const div = document.createElement("div");
  div.textContent = texto;
  return div.innerHTML;
}

function mostrarError(msg) { $("errorForm").textContent = msg; }

let temporizador;
function avisar(msg) {
  const el = $("aviso");
  el.textContent = msg;
  el.classList.add("visible");
  clearTimeout(temporizador);
  temporizador = setTimeout(() => el.classList.remove("visible"), 2200);
}

// ---------- Eventos ----------
$("formGasto").addEventListener("submit", agregarGasto);
$("btnCancelar").addEventListener("click", limpiarFormulario);
$("formAjustes").addEventListener("submit", guardarAjustes);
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

limpiarFormulario();
pintar();
