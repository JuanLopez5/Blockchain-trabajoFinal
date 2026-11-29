/**
 * DIRECCIONES PÚBLICAS — CADA EQUIPO REEMPLAZA LAS TRES DESPUÉS DE DESPLEGAR EN SEPOLIA.
 * NO UTILIZAR las direcciones antiguas de la lotería del docente, ya sorteada.
 * No pongas claves privadas ni frases semilla en este archivo.
 */
export const RED_SEPOLIA = {
  chainId: 11155111n,
  chainIdHex: '0xaa36a7',
  nombre: 'Ethereum Sepolia',
  explorador: 'https://sepolia.etherscan.io',
};

export const DIRECCIONES = {
  token: '0x303A814a52f8375636A788D81C77655193301FD6', // TODO: dirección de LoteriaToken
  nft: '0xB7A16c0BE8909e317951BEB0756E9Fb046edf4Db', // TODO: dirección de BoletoNFT
  loteria: '0x39707A8b5504a7af5b7025038986aAd8693FBC34', // TODO: dirección de Loteria
};

/**
 * ABI mínima: contiene exactamente las funciones públicas que usa la interfaz.
 * Forma legible admitida por ethers.js v6. No se necesita copiar todo el ABI de Remix.
 * Si cambias el nombre, los parámetros o el tipo de retorno de una función, actualiza su ABI aquí.
 */
export const ABI_TOKEN = [
  'function PRECIO_TOKEN() view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function comprarTokens(uint256 cantidadTokens) payable',
  'function approve(address spender, uint256 amount) returns (bool)',
];

export const ABI_NFT = [
  'function owner() view returns (address)',
  'function ownerOf(uint256 tokenId) view returns (address)',
];

export const ABI_LOTERIA = [
  'function owner() view returns (address)',
  'function PRECIO_BOLETO_TOKENS() view returns (uint256)',
  'function MAX_BOLETOS_POR_COMPRA() view returns (uint256)',
  'function premioAcumulado() view returns (uint256)',
  'function premioPagado() view returns (uint256)',
  'function boletoGanador() view returns (uint256)',
  'function ganador() view returns (address)',
  'function sorteoRealizado() view returns (bool)',
  'function totalBoletos() view returns (uint256)',
  'function precioBoletoEnUnidades() view returns (uint256)',
  'function obtenerBoletos(address usuario) view returns (uint256[])',
  'function comprarBoletos(uint256 cantidad)',
  'function sortearGanador()',
  // Mejoras del Grupo AVAX
  'function MAX_BOLETOS_POR_PARTICIPANTE() view returns (uint256)',
  'function MIN_BOLETOS_PARA_SORTEAR() view returns (uint256)',
  'function boletosDisponibles(address usuario) view returns (uint256)',
  'function boletosFaltantes() view returns (uint256)',
];
