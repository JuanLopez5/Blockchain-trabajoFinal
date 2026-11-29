/**
 * ESPACIO PARA MOSTRAR UNA MEJORA FUNCIONAL DE TU EQUIPO.
 * Solo se admiten funciones view / pure (lectura) en este módulo.
 * La mejora DEBE existir de verdad en el contrato .sol desplegado.
 *
 * EJEMPLO REAL: cada equipo añade en Solidity una estadística que cuenta
 * los compradores únicos en Loteria, y luego usa:
 *   activa: true,
 *   funcion: 'totalParticipantes',
 *   firma: 'function totalParticipantes() view returns (uint256)',
 *   contrato: 'loteria',
 *   argumento: 'ninguno',
 *
 * Si tu función consulta al usuario conectado, elige argumento: 'cuenta'
 * y usa firma con (address), por ejemplo:
 * 'function limiteDisponible(address usuario) view returns (uint256)'
 */
export const MEJORA = {
  activa: true,
  titulo: 'Límite acumulado por participante',
  descripcion: 'Boletos que la cuenta conectada aún puede comprar. Cada dirección puede tener máximo 6 boletos en total, sin importar en cuántas compras los adquiera.',
  contrato: 'loteria',
  firma: 'function boletosDisponibles(address usuario) view returns (uint256)',
  funcion: 'boletosDisponibles',
  argumento: 'cuenta',
  sufijo: 'boletos disponibles',
};
