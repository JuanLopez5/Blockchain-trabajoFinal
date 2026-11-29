# Lotería Avalancha · Grupo AVAX

Lotería descentralizada en **Ethereum Sepolia** (red de prueba) construida con tres contratos Solidity (ERC-20 + ERC-721) y un frontend en Vite + ethers.js + MetaMask.

Proyecto del curso de **Blockchain — Universidad de Antioquia**. Uso exclusivamente académico.

**Integrantes:** Ray Guao Bolaño · David Martinez · Juan Miguel Lopez

---

## Contratos desplegados en Sepolia

| Contrato | Dirección |
|---|---|
| LoteriaToken (AVL) | `0x303A814a52f8375636A788D81C77655193301FD6` |
| BoletoNFT (BAV) | `0xB7A16c0BE8909e317951BEB0756E9Fb046edf4Db` |
| Loteria | `0x39707A8b5504a7af5b7025038986aAd8693FBC34` |

Se pueden consultar en [Sepolia Etherscan](https://sepolia.etherscan.io/).

---

## Cómo funciona

1. El participante compra **AVL** (ERC-20) con ETH de prueba.
2. Ejecuta `approve` para autorizar al contrato **Loteria** a cobrar los AVL.
3. Compra boletos: Loteria cobra con `transferFrom` y emite un **NFT (ERC-721)** por cada boleto.
4. El administrador ejecuta `sortearGanador()` y el premio acumulado se paga en AVL al **poseedor actual** del NFT ganador.

La versión tiene **una sola ronda**: después del sorteo no se venden más boletos.

## Personalización

| Elemento | Valor |
|---|---|
| Token | "Avalancha Token" / **AVL** |
| NFT | "Boleto Avalancha" / **BAV** |
| Precio del token | 0.0001 ETH |
| Suministro inicial | 500.000 AVL |
| Precio del boleto | 25 AVL (0,0025 ETH) |
| Máximo por compra | 3 boletos |

## Mejoras funcionales

### 1. Límite acumulado por participante (6 boletos)

El límite original (3) era solo por transacción: una cuenta podía comprar sin fin en varias compras.

- Constante `MAX_BOLETOS_POR_PARTICIPANTE = 6`.
- `comprarBoletos` valida el total **antes de cobrar**. Si se supera, revierte con `"Supera el limite de 6 boletos por participante"`.
- Nueva consulta `boletosDisponibles(address)`: boletos que esa cuenta aún puede comprar.
- **Se muestra en el frontend** (panel "Mejora del equipo" y paso 3).

### 2. Mínimo de boletos para sortear (5)

El administrador podía sortear con un solo boleto vendido.

- Constante `MIN_BOLETOS_PARA_SORTEAR = 5`.
- `sortearGanador` revierte con `"No se alcanza el minimo de 5 boletos para sortear"`.
- Nueva consulta `boletosFaltantes()`: boletos que faltan para habilitar el sorteo.
- En el frontend se ve como barra de progreso y el botón de sorteo se habilita solo al alcanzar el mínimo.

Se conservan todas las restricciones del contrato base: `onlyOwner`, `nonReentrant`, validaciones y permisos de emisión del NFT.

---

## Estructura del repositorio

```
contracts/   ContratoGrupoAVAX.sol (LoteriaToken, BoletoNFT, Loteria)
frontend/    DApp en Vite + ethers.js
evidencias/  Capturas de las pruebas
```

## Ejecutar el frontend

Requisitos: Node.js 20.19+ o 22.12+, Chrome y MetaMask en Ethereum Sepolia.

```bash
cd frontend
npm install
npm run dev
```

Abrir y conectar MetaMask.

Las direcciones de los contratos están en `frontend/src/contracts.js`.

## Desplegar los contratos (Remix)

1. Compilar `contracts/ContratoGrupoAVAX.sol` con Solidity **0.8.25 o superior** (EVM Cancun, requerido por OpenZeppelin 5.7.0).
2. Deploy & Run → Browser Extension → MetaMask → Sepolia (chain ID 11155111).
3. Desplegar en orden: `LoteriaToken` → `BoletoNFT` → `Loteria(direccionToken, direccionNFT)`.
4. En BoletoNFT ejecutar `transferOwnership(direccionLoteria)` y verificar que `owner()` sea Loteria.
5. Copiar las 3 direcciones en `frontend/src/contracts.js`.

## Pruebas realizadas

| Prueba | Resultado |
|---|---|
| Compra válida (approve + comprarBoletos) | NFT emitido y premio acumulado actualizado |
| `comprarBoletos(4)` | Revierte: "Maximo 3 boletos por compra" |
| Séptimo boleto de la misma cuenta | Revierte: "Supera el limite de 6 boletos por participante" |
| Sorteo con menos de 5 boletos | Revierte: "No se alcanza el minimo de 5 boletos para sortear" |
| Sorteo desde una cuenta no administradora | Revierte: `OwnableUnauthorizedAccount` |
| Sorteo del administrador | Premio pagado en AVL al dueño del NFT ganador |
| Segundo sorteo | Revierte: "Sorteo ya realizado" |

Las capturas están en `evidencias/`.

## Limitaciones conocidas

- La aleatoriedad usa `block.prevrandao` y `block.timestamp`: **no es segura para dinero real**.
- El límite por participante cuenta por dirección; una persona con varias cuentas podría superarlo.
- El ETH pagado por los AVL queda en `LoteriaToken`, que no tiene función de retiro.
- `approve` no valida saldo (estándar ERC-20); el saldo se valida al cobrar. El frontend lo advierte antes de enviar.

> Nunca subir claves privadas ni frases semilla a este repositorio.
