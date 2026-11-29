import { BrowserProvider, Contract, formatEther, formatUnits } from 'ethers';
import { DIRECCIONES, RED_SEPOLIA, ABI_TOKEN, ABI_NFT, ABI_LOTERIA } from './contracts.js';
import { MEJORA } from './mejora.js';
import './style.css';

// Flujo didáctico: conectar → comprar AVL → approve → comprar boletos → sortear.
// Nunca se manejan claves privadas: MetaMask firma cada transacción.
const $ = (id) => document.getElementById(id);
const ui = {
  btnMejora: $('btnMejora'),
  btnConnect: $('btnConnect'), btnRefresh: $('btnRefresh'), btnBuyLOT: $('btnBuyLOT'),
  btnApprove: $('btnApprove'), btnBuyTickets: $('btnBuyTickets'), btnDraw: $('btnDraw'),
  cantidadLOT: $('cantidadLOT'), cantidadBoletos: $('cantidadBoletos'),
};

let wallet = null;
let cargando = false;
let transaccionEnCurso = false;
let valores = null;

function abreviar(direccion) {
  if (!direccion || direccion === '0x0000000000000000000000000000000000000000') return '—';
  return `${direccion.slice(0, 7)}…${direccion.slice(-5)}`;
}

function cantidadEntera(valor, maximo = 100000) {
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero) || numero <= 0 || numero > maximo) {
    throw new Error(`Introduce un entero entre 1 y ${maximo}.`);
  }
  return numero;
}

function formatoUnidad(cantidad, decimales = 18) {
  const resultado = formatUnits(cantidad, decimales);
  // Mostrar hasta seis cifras decimales, conservando la precisión en los cálculos.
  const [entero, decimal = ''] = resultado.split('.');
  const enteroFormateado = BigInt(entero).toLocaleString('es-CO');
  const relevante = decimal.slice(0, 6).replace(/0+$/, '');
  return relevante ? `${enteroFormateado},${relevante}` : enteroFormateado;
}

function mostrarEstado(mensaje, tipo = 'info', txHash = null) {
  const toast = $('statusToast');
  toast.hidden = false;
  toast.className = `toast ${tipo}`;
  $('toastMessage').textContent = mensaje;
  const enlace = $('toastLink');
  enlace.hidden = !txHash;
  if (txHash) enlace.href = `${RED_SEPOLIA.explorador}/tx/${txHash}`;
}

function textoError(error) {
  if (error?.code === 4001 || error?.code === 'ACTION_REJECTED') {
    return 'Cancelaste la solicitud en MetaMask.';
  }
  const razon = error?.revert?.args?.[0] || error?.reason || error?.shortMessage || error?.message;
  if (!razon) return 'Ocurrió un error desconocido.';
  const mensaje = String(razon);
  if (/user denied|user rejected/i.test(mensaje)) return 'Cancelaste la solicitud en MetaMask.';
  if (/insufficient funds/i.test(mensaje)) return 'No tienes suficiente Sepolia ETH para esta transacción y el gas.';
  if (/Allowance insuficiente/i.test(mensaje)) return 'Debes autorizar suficientes AVL antes de comprar boletos.';
  if (/Balance AVL insuficiente/i.test(mensaje)) return 'Compra suficientes AVL antes de adquirir boletos.';
  if (/Maximo \d+ boletos por compra/i.test(mensaje)) return 'Superas el máximo de boletos por compra.';
  if (/Supera el limite/i.test(mensaje)) return 'Superas el límite total de boletos por participante.';
  if (/minimo de \d+ boletos/i.test(mensaje)) return 'Aún no se alcanza el mínimo de boletos vendidos para sortear.';
  return mensaje.slice(0, 280);
}

function enlazarExplorador() {
  $('linkToken').href = `${RED_SEPOLIA.explorador}/address/${DIRECCIONES.token}`;
  $('linkNFT').href = `${RED_SEPOLIA.explorador}/address/${DIRECCIONES.nft}`;
  $('linkLoteria').href = `${RED_SEPOLIA.explorador}/address/${DIRECCIONES.loteria}`;
}

function desactivarAcciones() {
  for (const llave of ['btnRefresh', 'btnBuyLOT', 'btnApprove', 'btnBuyTickets', 'btnDraw']) {
    ui[llave].disabled = true;
  }
}

function actualizarAcciones() {
  const habilitado = Boolean(wallet && valores && !transaccionEnCurso && !cargando);
  ui.btnMejora.disabled = !habilitado || !MEJORA.activa;
  ui.btnRefresh.disabled = !Boolean(wallet) || transaccionEnCurso || cargando;
  ui.btnBuyLOT.disabled = !habilitado || valores.sorteoRealizado;
  const rondaAbierta = habilitado && !valores.sorteoRealizado;
  ui.btnApprove.disabled = !rondaAbierta;
  ui.btnBuyTickets.disabled = !rondaAbierta;
  // MEJORA 2: el sorteo solo se habilita al alcanzar el mínimo de boletos.
  ui.btnDraw.disabled = !rondaAbierta || !valores.esAdministrador || valores.faltantes > 0n;
}

async function conectarWallet(solicitarAcceso = true) {
  if (!window.ethereum) {
    mostrarEstado('No se detectó MetaMask. Instala o habilita la extensión en este navegador.', 'error');
    return;
  }
  try {
    desactivarAcciones();
    const metodo = solicitarAcceso ? 'eth_requestAccounts' : 'eth_accounts';
    const cuentas = await window.ethereum.request({ method: metodo });
    if (!cuentas?.length) {
      wallet = null;
      mostrarEstado('No hay una cuenta autorizada para esta página.', 'error');
      return;
    }
    if (Object.values(DIRECCIONES).some((direccion) =>
      direccion === '0x0000000000000000000000000000000000000000')) {
      throw new Error('Faltan direcciones: abre src/contracts.js y reemplaza token, nft y loteria por los contratos de TU equipo en Sepolia.');
    }
    const provider = new BrowserProvider(window.ethereum);
    const red = await provider.getNetwork();
    if (red.chainId !== RED_SEPOLIA.chainId) {
      wallet = null;
      $('networkPill').innerHTML = '<span class="status-dot"></span>Red incorrecta';
      mostrarEstado('MetaMask debe estar en la red Ethereum Sepolia. Usa el botón de conexión para cambiarla.', 'error');
      ui.btnConnect.textContent = 'Cambiar a Sepolia';
      return;
    }
    const signer = await provider.getSigner();
    const cuenta = await signer.getAddress();
    const token = new Contract(DIRECCIONES.token, ABI_TOKEN, signer);
    const nft = new Contract(DIRECCIONES.nft, ABI_NFT, signer);
    const loteria = new Contract(DIRECCIONES.loteria, ABI_LOTERIA, signer);
    // Falla de forma clara si se usan direcciones de contratos que no existen en Sepolia.
    const codigos = await Promise.all([
      provider.getCode(DIRECCIONES.token),
      provider.getCode(DIRECCIONES.nft),
      provider.getCode(DIRECCIONES.loteria),
    ]);
    if (codigos.some((codigo) => codigo === '0x')) {
      throw new Error('Una dirección configurada no contiene un contrato en Sepolia. Revisa src/contracts.js.');
    }
    wallet = { provider, signer, cuenta, token, nft, loteria };
    $('accountText').textContent = cuenta;
    $('accountText').title = cuenta;
    $('networkPill').innerHTML = '<span class="status-dot"></span>Sepolia · conectada';
    $('networkPill').classList.add('connected');
    ui.btnConnect.textContent = 'Cuenta conectada';
    await actualizarDatos();
    mostrarEstado('Conexión correcta. Ya puedes utilizar los contratos desplegados en Sepolia.', 'success');
  } catch (error) {
    wallet = null;
    valores = null;
    desactivarAcciones();
    mostrarEstado(textoError(error), 'error');
  }
}

async function cambiarRed() {
  if (!window.ethereum) {
    mostrarEstado('MetaMask no está disponible.', 'error');
    return;
  }
  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: RED_SEPOLIA.chainIdHex }],
    });
    await conectarWallet();
  } catch (error) {
    mostrarEstado(`Selecciona manualmente Sepolia en MetaMask. ${textoError(error)}`, 'error');
  }
}

async function actualizarDatos() {
  if (!wallet || cargando || transaccionEnCurso) return;
  cargando = true;
  actualizarAcciones();
  try {
    const { cuenta, provider, token, loteria, nft } = wallet;
    const [saldoETH, saldoLOT, permiso, decimales, precioToken, precioBoleto, maxBoletos,
      totalBoletos, acumulado, pagado, finalizado, numeroGanador, direccionGanador,
      propietarioLoteria, propietarioNFT, misBoletos,
      maxParticipante, minSorteo, disponibles, faltantes] = await Promise.all([
      provider.getBalance(cuenta),
      token.balanceOf(cuenta),
      token.allowance(cuenta, DIRECCIONES.loteria),
      token.decimals(),
      token.PRECIO_TOKEN(),
      loteria.precioBoletoEnUnidades(),
      loteria.MAX_BOLETOS_POR_COMPRA(),
      loteria.totalBoletos(),
      loteria.premioAcumulado(),
      loteria.premioPagado(),
      loteria.sorteoRealizado(),
      loteria.boletoGanador(),
      loteria.ganador(),
      loteria.owner(),
      nft.owner(),
      loteria.obtenerBoletos(cuenta),
      loteria.MAX_BOLETOS_POR_PARTICIPANTE(),
      loteria.MIN_BOLETOS_PARA_SORTEAR(),
      loteria.boletosDisponibles(cuenta),
      loteria.boletosFaltantes(),
    ]);
    const esAdministrador = cuenta.toLowerCase() === propietarioLoteria.toLowerCase();
    valores = { precioToken, precioBoleto, decimales: Number(decimales),
      maxBoletos: Number(maxBoletos), esAdministrador, sorteoRealizado: finalizado,
      totalBoletos, permiso, saldoLOT,
      maxParticipante: Number(maxParticipante), minSorteo: Number(minSorteo),
      disponibles, faltantes };
    $('ethBalance').textContent = `${Number(formatEther(saldoETH)).toFixed(4)} ETH`;
    $('lotBalance').textContent = `${formatoUnidad(saldoLOT, valores.decimales)} AVL`;
    $('totalTickets').textContent = totalBoletos.toString();
    $('totalPrize').textContent = `${formatoUnidad(acumulado, valores.decimales)} AVL`;
    $('allowance').textContent = `${formatoUnidad(permiso, valores.decimales)} AVL`;
    // Barra de estado: ronda, rol y progreso hacia el mínimo del sorteo.
    $('roundStatus').textContent = finalizado ? 'Cerrada' : 'Abierta';
    $('roundDot').className = `round-dot ${finalizado ? 'closed' : 'open'}`;
    $('roundHint').textContent = finalizado ? 'La ronda ya fue sorteada' : 'Se aceptan compras de boletos';
    const rol = $('roleBadge');
    rol.hidden = false;
    rol.textContent = esAdministrador ? 'Administrador' : 'Participante';
    rol.classList.toggle('admin', esAdministrador);
    const vendidos = Number(totalBoletos);
    const porcentaje = `${Math.min(100, (vendidos / Math.max(1, Number(minSorteo))) * 100)}%`;
    $('drawSold').textContent = String(vendidos);
    $('drawMin').textContent = String(minSorteo);
    $('drawCount2').textContent = `${vendidos} / ${minSorteo}`;
    $('drawBar').style.width = porcentaje;
    $('drawBar2').style.width = porcentaje;
    // Reglas del contrato en el hero, leídas de la blockchain.
    $('factToken').textContent = `${formatEther(precioToken)} ETH`;
    $('factBoleto').textContent = `${formatoUnidad(precioBoleto, valores.decimales)} AVL`;
    $('factCompra').textContent = `Máx. ${maxBoletos}`;
    $('factParticipante').textContent = `Máx. ${maxParticipante}`;
    $('winnerTicket').textContent = finalizado ? `#${numeroGanador}` : 'Pendiente';
    $('winnerAddress').textContent = finalizado ? abreviar(direccionGanador) : 'Pendiente';
    $('winnerAddress').title = finalizado ? direccionGanador : '';
    $('paidPrize').textContent = finalizado ? `${formatoUnidad(pagado, valores.decimales)} AVL` : 'Pendiente';
    // MEJORA 1 y MEJORA 2: valores leídos del contrato.
    $('disponibles').textContent = `${disponibles} de ${maxParticipante}`;
    $('faltantesSorteo').textContent = finalizado ? 'Sorteo realizado'
      : faltantes > 0n ? `Faltan ${faltantes} para habilitarlo` : 'Listo para sortear';
    ui.cantidadBoletos.max = String(maxBoletos);
    $('adminNote').textContent = finalizado
      ? 'La única ronda ya terminó. No se aceptan más boletos ni sorteos.'
      : !esAdministrador
        ? 'Solo la cuenta administradora puede ejecutar el sorteo.'
        : propietarioNFT.toLowerCase() !== DIRECCIONES.loteria.toLowerCase()
          ? 'Atención: debes transferir la administración de BoletoNFT a Loteria desde Remix.'
          : faltantes > 0n
            ? `Se necesitan al menos ${minSorteo} boletos vendidos para sortear. Faltan ${faltantes}.`
            : 'Eres administrador. Comprueba las ventas antes de ejecutar el sorteo.';
    const ids = [...misBoletos].map((x) => BigInt(x));
    $('myTicketsCount').textContent = String(ids.length);
    const propietarios = await Promise.all(ids.map((id) => nft.ownerOf(id)));
    const lista = $('ticketsList');
    lista.replaceChildren();
    if (!ids.length) {
      const p = document.createElement('p');
      p.className = 'empty-state';
      p.textContent = 'Aún no has comprado boletos con esta cuenta.';
      lista.append(p);
    } else {
      for (let i = 0; i < ids.length; i++) {
        const actual = propietarios[i].toLowerCase() === cuenta.toLowerCase();
        const fila = document.createElement('div');
        fila.className = 'ticket-row';
        const titulo = document.createElement('strong');
        titulo.textContent = `Boleto NFT #${ids[i]}`;
        const estado = document.createElement('span');
        estado.textContent = actual ? 'Lo posees actualmente' : `Transferido · ${abreviar(propietarios[i])}`;
        estado.title = propietarios[i];
        if (!actual) estado.classList.add('transferred');
        fila.append(titulo, estado);
        lista.append(fila);
      }
    }
    actualizarCosto();
  } catch (error) {
    valores = null;
    mostrarEstado(`No se pudieron leer los contratos: ${textoError(error)}`, 'error');
  } finally {
    cargando = false;
    actualizarAcciones();
  }
}

function actualizarCosto() {
  if (!valores) return;
  try {
    const cantidadLOT = cantidadEntera(ui.cantidadLOT.value);
    const costoETH = valores.precioToken * BigInt(cantidadLOT);
    $('ethPriceHint').textContent = `Costo: ${formatEther(costoETH)} ETH + gas.`;
  } catch {
    $('ethPriceHint').textContent = 'Introduce una cantidad entera válida de AVL.';
  }
  try {
    const cantidadBoletos = cantidadEntera(ui.cantidadBoletos.value, valores.maxBoletos);
    const costoLOT = valores.precioBoleto * BigInt(cantidadBoletos);
    $('ticketCost').textContent = `${formatoUnidad(costoLOT, valores.decimales)} AVL`;
    $('ticketPriceHint').textContent = `Autorizas ${formatoUnidad(costoLOT, valores.decimales)} AVL. No mueve tokens.`;
  } catch {
    $('ticketCost').textContent = 'Cantidad no válida';
    $('ticketPriceHint').textContent = `Introduce entre 1 y ${valores.maxBoletos} boletos.`;
  }
}

async function ejecutarTransaccion(etiqueta, construirTransaccion) {
  if (!wallet || transaccionEnCurso) return;
  transaccionEnCurso = true;
  actualizarAcciones();
  try {
    mostrarEstado(`${etiqueta}: confirma la solicitud en MetaMask.`);
    const tx = await construirTransaccion();
    mostrarEstado(`${etiqueta}: transacción enviada. Esperando confirmación…`, 'info', tx.hash);
    const recibo = await tx.wait();
    if (!recibo || recibo.status !== 1) throw new Error('La transacción no fue exitosa.');
    mostrarEstado(`${etiqueta}: transacción confirmada en Sepolia.`, 'success', tx.hash);
  } catch (error) {
    mostrarEstado(`${etiqueta}: ${textoError(error)}`, 'error');
  } finally {
    transaccionEnCurso = false;
    await actualizarDatos();
  }
}

async function comprarLOT() {
  if (!valores) return;
  let cantidad;
  try { cantidad = cantidadEntera(ui.cantidadLOT.value); }
  catch (error) { mostrarEstado(error.message, 'error'); return; }
  const costo = valores.precioToken * BigInt(cantidad);
  await ejecutarTransaccion(`Comprar ${cantidad} AVL`, () =>
    wallet.token.comprarTokens(BigInt(cantidad), { value: costo }));
}

async function aprobarLOT() {
  if (!valores || valores.sorteoRealizado) return;
  let cantidad;
  try { cantidad = cantidadEntera(ui.cantidadBoletos.value, valores.maxBoletos); }
  catch (error) { mostrarEstado(error.message, 'error'); return; }
  const costo = valores.precioBoleto * BigInt(cantidad);
  // El estándar ERC-20 permite aprobar más de lo que se tiene; la interfaz lo evita.
  if (valores.saldoLOT < costo) {
    mostrarEstado(`Solo tienes ${formatoUnidad(valores.saldoLOT, valores.decimales)} AVL y esa selección cuesta ${formatoUnidad(costo, valores.decimales)} AVL. Compra más AVL antes de autorizar.`, 'error');
    return;
  }
  await ejecutarTransaccion(`Autorizar ${formatoUnidad(costo, valores.decimales)} AVL`, () =>
    wallet.token.approve(DIRECCIONES.loteria, costo));
}

async function comprarBoletos() {
  if (!valores || valores.sorteoRealizado) return;
  let cantidad;
  try { cantidad = cantidadEntera(ui.cantidadBoletos.value, valores.maxBoletos); }
  catch (error) { mostrarEstado(error.message, 'error'); return; }
  // MEJORA 1: aviso previo si la compra supera el límite acumulado.
  if (BigInt(cantidad) > valores.disponibles) {
    mostrarEstado(`Solo puedes comprar ${valores.disponibles} boleto(s) más con esta cuenta (límite de ${valores.maxParticipante}).`, 'error');
    return;
  }
  const costo = valores.precioBoleto * BigInt(cantidad);
  if (valores.saldoLOT < costo) {
    mostrarEstado('No tienes suficientes AVL. Primero compra tokens.', 'error');
    return;
  }
  if (valores.permiso < costo) {
    mostrarEstado('Falta autorización. Primero pulsa «Autorizar AVL».', 'error');
    return;
  }
  await ejecutarTransaccion(`Comprar ${cantidad} boleto(s) NFT`, () =>
    wallet.loteria.comprarBoletos(BigInt(cantidad)));
}

async function sortear() {
  if (!valores || !valores.esAdministrador || valores.sorteoRealizado || valores.faltantes > 0n) return;
  const aceptado = window.confirm('Este sorteo es IRREVERSIBLE: pagará el premio y cerrará la única ronda. ¿Continuar?');
  if (!aceptado) return;
  await ejecutarTransaccion('Sortear y pagar premio', () => wallet.loteria.sortearGanador());
}

/** Lectura de una funcionalidad NUEVA del equipo, distinta a las funciones base. */
async function consultarMejora() {
  if (!wallet || !MEJORA.activa) return;
  const resultado = $('mejoraResultado');
  resultado.textContent = 'Consultando Sepolia…';
  ui.btnMejora.disabled = true;
  try {
    if (!['token', 'nft', 'loteria'].includes(MEJORA.contrato)) {
      throw new Error('contrato debe ser token, nft o loteria.');
    }
    if (!['ninguno', 'cuenta'].includes(MEJORA.argumento)) {
      throw new Error('argumento debe ser ninguno o cuenta.');
    }
    const instancia = new Contract(DIRECCIONES[MEJORA.contrato], [MEJORA.firma], wallet.provider);
    const args = MEJORA.argumento === 'cuenta' ? [wallet.cuenta] : [];
    const lectura = await instancia[MEJORA.funcion](...args);
    // BigInt, bool, address o string: convertir a representación visible.
    const texto = typeof lectura === 'bigint' ? lectura.toString()
      : typeof lectura === 'boolean' ? (lectura ? 'Sí' : 'No')
      : Array.isArray(lectura) ? lectura.map(String).join(', ')
      : String(lectura);
    resultado.textContent = `${texto}${MEJORA.sufijo ? ` ${MEJORA.sufijo}` : ''}`;
    mostrarEstado('Mejora del equipo: lectura exitosa desde Sepolia.', 'success');
  } catch (error) {
    resultado.textContent = 'No se pudo consultar la mejora.';
    mostrarEstado(`Mejora del equipo: ${textoError(error)}. Revisa src/mejora.js y que la función exista en Solidity.`, 'error');
  } finally {
    actualizarAcciones();
  }
}

function inicializarMejora() {
  $('mejoraTitulo').textContent = MEJORA.titulo;
  $('mejoraDescripcion').textContent = MEJORA.descripcion;
  $('mejoraResultado').textContent = MEJORA.activa
    ? 'Conecta MetaMask y pulsa Consultar mejora.'
    : 'Pendiente: programa la mejora en Solidity y configúrala en src/mejora.js.';
  ui.btnMejora.disabled = true;
}

ui.btnConnect.addEventListener('click', () => {
  if (ui.btnConnect.textContent === 'Cambiar a Sepolia') cambiarRed();
  else conectarWallet();
});
ui.btnRefresh.addEventListener('click', actualizarDatos);
ui.btnMejora.addEventListener('click', consultarMejora);
ui.btnBuyLOT.addEventListener('click', comprarLOT);
ui.btnApprove.addEventListener('click', aprobarLOT);
ui.btnBuyTickets.addEventListener('click', comprarBoletos);
ui.btnDraw.addEventListener('click', sortear);
ui.cantidadLOT.addEventListener('input', actualizarCosto);
ui.cantidadBoletos.addEventListener('input', actualizarCosto);
$('closeToast').addEventListener('click', () => { $('statusToast').hidden = true; });

if (window.ethereum?.on) {
  window.ethereum.on('accountsChanged', (cuentas) => {
    if (!cuentas?.length) {
      wallet = null; valores = null; desactivarAcciones();
      $('accountText').textContent = 'Conecta MetaMask para empezar';
      mostrarEstado('MetaMask desconectado. Recarga o vuelve a conectar.', 'info');
      return;
    }
    conectarWallet(false);
  });
  window.ethereum.on('chainChanged', () => {
    // Ethers recomienda recrear el provider al cambiar de cadena.
    window.location.reload();
  });
}

enlazarExplorador();
inicializarMejora();
desactivarAcciones();
// Sin conexión automática intrusiva: cada estudiante decide cuándo autoriza su wallet.
