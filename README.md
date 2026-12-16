# Furgonauta

Aplicación de escritorio para Windows, sin conexión a internet, para llevar el control de una
empresa de transportes: vehículos, kilometraje, combustible, gastos, personal y rentabilidad.

No sustituye a la gestoría: no calcula nóminas ni lleva la contabilidad. Sirve para saber cuánto
cuesta cada vehículo y si cada ruta sale rentable, y para hacer las facturas a los clientes.

## Estado

| Módulo | Estado |
|---|---|
| Vehículos: renting/leasing/propio, combustible, bastidor, MMA, compra y financiación (letra y última cuota), seguro, ITV y tacógrafo (solo si lo lleva); sus papeles (permiso, ficha técnica, póliza, contrato de renting, leasing o financiación…) se adjuntan desde la ficha y quedan en el archivo de documentos | ✅ |
| Kilometraje diario, mirado por la mañana (va al último día de trabajo) o al acabar el día (validación, km/mes, ritmo frente a km contratados, reinicio del cuentakilómetros con doble confirmación) | ✅ |
| Panel de inicio con avisos pulsables (vencimientos, documentos, copias, nóminas sin apuntar, ausencias que nadie cubre en un equipo) y bienvenida la primera vez | ✅ |
| Combustible: tickets con foto/PDF (basta con dos de importe, litros y precio por litro: el tercero se calcula) pagados en efectivo (del dinero entregado a un trabajador), con tarjeta o por el jefe; consumo por vehículo; entrega rápida del mismo importe a varios trabajadores con un clic | ✅ |
| Gastos generales con factura adjunta, devoluciones y abonos, y gastos pagados con el efectivo de un trabajador; las multas sugieren el conductor de ese día | ✅ |
| Facturas a clientes en PDF: varios emisores (autónomo, sociedad…) con sus datos, numeración y color; IVA y retención de IRPF a elegir; plantillas para la factura de cada mes con un clic; borradores, facturas emitidas que ya no se pueden cambiar, rectificativas en su propia serie y cobros pendientes. Aún sin envío a Hacienda (Verifactu) | ✅ |
| Trabajadores: contrato, coste, carnets con avisos, CAP y tarjeta de tacógrafo solo para conductores de camión, nóminas mensuales | ✅ |
| Equipos (vehículo + conductor + ayudante, con historial y sustituciones de unos días) y trabajos especiales (grupos distintos o varios equipos juntos unos días); ausencias sin cubrir de las próximas semanas o meses, con quién está libre y la sustitución ya rellena; si el conductor y el ayudante faltan juntos, el vehículo cuenta como parado (sin aviso y sin pedir sus km); cuadro de cómo sale cada vehículo cada día (completo, sin ayudante, sin conductor o parado, con el motivo, también cuando alguien se ha movido para cubrir otro) y quién está libre | ✅ |
| Vacaciones, asuntos propios, permisos retribuidos (con los días que da la ley), bajas, nacimiento y permisos sin sueldo; calendario y saldos anuales; calendario laboral con los festivos de cada año propuestos para revisar (Sevilla capital u otro pueblo de Andalucía) y a mano, días que trabaja cada uno y vacaciones en días naturales o laborables (de la empresa o de cada trabajador); en el calendario se ven los días que no gastan vacaciones; se puede ir a meses y años futuros y hay una lista de las próximas ausencias | ✅ |
| Análisis: coste mensual por partida, por vehículo, por km, por categoría y por trabajador | ✅ |
| Histórico de costes: subir una cuota o un sueldo, o dar de baja algo, no reescribe los meses pasados | ✅ |
| En las fichas, las listas de vehículos, trabajadores, emisores y clientes dejan dar de alta uno nuevo sin salir | ✅ |
| Papelera: todo lo borrado se puede deshacer al momento o recuperar durante 90 días | ✅ |
| Ayuda: recorrido guiado e interactivo por todas las pantallas, repetible entero o por pantallas, y novedades de cada versión al actualizar | ✅ |
| Copias de seguridad: diaria automática, copia completa a USB (zip con adjuntos), copia de cierre de cada mes para guardar aparte, restaurar y recordatorios | ✅ |
| Exportar todo a Excel (con el libro de facturas emitidas) y paquete mensual para la gestoría | ✅ |
| Importar desde Excel con plantillas y vista previa antes de guardar | ✅ |
| Archivo de documentos (cualquier formato) por vehículo, trabajador o empresa, con aviso de caducidad y filtros por tipo, caducidad y texto | ✅ |
| Rutas, ingresos y rentabilidad | Pendiente |

## Tecnología

- [Tauri 2](https://tauri.app) (Rust) + React + TypeScript + [Mantine](https://mantine.dev)
- SQLite (`rusqlite` con SQLite embebido, modo WAL): un solo archivo de datos local
- Tipos de TypeScript generados desde Rust con [ts-rs](https://github.com/Aleph-Alpha/ts-rs) (`src/bindings.ts`)
- Excel: `rust_xlsxwriter` para exportar y `calamine` para importar
- Instalador NSIS por usuario (no necesita permisos de administrador). Solo se puede abrir una
  ventana de la aplicación a la vez.

## En qué equipos funciona

Windows 10 y Windows 11 de 64 bits. Necesita WebView2, que ya viene en Windows 11 y en casi todos
los Windows 10 actualizados; si falta, el instalador lo descarga (solo esa vez hace falta internet).

El instalador no está firmado, así que Windows avisa al abrirlo si se ha descargado de internet
(«Windows protegió su PC» → «Más información» → «Ejecutar de todas formas»). Copiado desde un
USB no sale ese aviso. Si el equipo tiene **Smart App Control** activado, Windows no deja
ejecutarlo en ningún caso.

## Instalador y CI

Cada push a `main` y cada pull request pasan por GitHub Actions
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) en Windows: typecheck, tests, clippy y
construcción del instalador. El instalador queda como artefacto de la ejecución durante 30 días.

Para publicar una versión: subir `version` en `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`
y `package.json`, y crear una etiqueta `vX.Y.Z` (por ejemplo `git tag v0.2.0 && git push origin v0.2.0`).
El flujo firma el instalador para las actualizaciones y crea una Release en GitHub con
`Furgonauta_X.Y.Z_x64-setup.exe` y `latest.json` adjuntos.

## Actualizaciones

La última versión siempre está en
[Releases](https://github.com/ferrancarril/furgonauta/releases/latest).

Desde la 0.2.0, la aplicación mira si hay versión nueva al abrirse y cada 12 horas (solo si hay
internet; sin internet no dice nada). Si la hay, sale el botón **«Instalar la versión nueva»** abajo
a la izquierda: la descarga, se cierra, se instala y vuelve a abrirse (si no se abre sola, se abre como siempre). Pulsando el número de versión
se busca a mano. Los datos no se tocan, y si la versión nueva cambia la base de datos, antes guarda
una copia en `copias\`.

La app solo instala actualizaciones firmadas con la clave del proyecto (gratis, con
`tauri signer generate`; no es la firma de código de Windows). La clave pública está en
`src-tauri/tauri.conf.json` (`plugins.updater.pubkey`); la privada y su contraseña están en los
secretos del repositorio (`TAURI_SIGNING_PRIVATE_KEY` y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`) y
guardadas fuera de él. Si se pierden, las copias instaladas ya no pueden actualizarse solas: habría
que poner una clave nueva y reinstalar a mano una vez.

## Requisitos para desarrollar

En Windows:

- Rust (`winget install Rustlang.Rustup`)
- Node.js LTS (`winget install OpenJS.NodeJS.LTS`)
- Visual Studio Build Tools con la carga de trabajo «Desarrollo para el escritorio con C++»
- WebView2 (viene con Windows 11)

> **Smart App Control:** si está activado en Windows, bloquea los ejecutables que compila Rust
> (`os error 4551`, «Una directiva de Control de aplicaciones bloqueó este archivo»). Hay que
> desactivarlo en Seguridad de Windows → Control de aplicaciones y navegador para poder compilar.

En macOS: Xcode Command Line Tools (`xcode-select --install`), Rust (`rustup`) y Node.js LTS.
`npm run app`, `npm run demo` y los tests funcionan igual; la ventana usa el WebKit de macOS en
lugar de WebView2, así que puede haber pequeñas diferencias de aspecto. El instalador de Windows
no se genera en macOS: lo construye la CI.

## Comandos

```powershell
npm install          # dependencias del frontend
npm run app          # abre la aplicación en modo desarrollo con los datos reales (recarga en caliente)
npm run demo         # igual, pero con una base de datos de demostración aparte, rellena de ejemplos
npm run typecheck    # comprobación de tipos del frontend
npm run bindings     # regenera src/bindings.ts tras cambiar un tipo de Rust que use la interfaz
npm run installer    # genera el instalador en src-tauri/target/release/bundle/nsis/
cd src-tauri; cargo test   # tests del backend (también regenera src/bindings.ts)
```

`npm run dev` solo arranca Vite; lo usa `tauri dev` por debajo. La interfaz necesita el backend,
así que en un navegador normal no funciona.

### Opciones al arrancar

- `--demo` o la variable de entorno `FURGONAUTA_DEMO=1`: usa la carpeta `demo\` dentro de la de datos
  y, si está vacía, la rellena con vehículos, trabajadores, tickets y gastos inventados. Los datos
  reales no se tocan. La aplicación muestra una franja que lo indica.
- `FURGONAUTA_DATA_DIR=<carpeta>`: guarda los datos en otra carpeta (útil para pruebas).

## Dónde se guardan los datos

Todo vive en `%APPDATA%\es.furgonauta\` (en macOS, `~/Library/Application Support/es.furgonauta/`).
Si al abrirse encuentra la carpeta del nombre anterior de la app (`es.gestiontransportes.app`) y
todavía no existe la nueva, la renombra para seguir con los mismos datos.

| Ruta | Qué hay |
|---|---|
| `datos.sqlite` | La base de datos |
| `copias\` | Copias diarias automáticas de la base de datos (se guardan las últimas 30) y las que se hacen antes de cada actualización (`antes-de-actualizar-v…`) |
| `adjuntos\tickets\` | Fotos y PDF de los tickets de combustible |
| `adjuntos\gastos\` | Fotos y PDF de las facturas de gastos |
| `adjuntos\documentos\` | Archivo de documentos (pólizas, permisos, contratos…) |
| `demo\` | Todo lo anterior, pero de la base de datos de demostración |

Las copias diarias solo incluyen la base de datos. La copia completa (base de datos + adjuntos) se
hace desde **Copias de seguridad → Hacer copia en USB o carpeta…**, que genera un `.zip`. Para recuperar, en esa
misma pantalla: **Restaurar desde un archivo** (antes de sustituir nada se guarda una copia de lo
actual).

Las fotos se reducen al adjuntarlas (lado mayor de 1600 px, JPEG; los PDF se guardan tal cual) para que la carpeta no crezca
sin control. Lo borrado pasa a la papelera y se elimina del todo, con sus archivos, a los 90 días.

## Actualizar la base de datos

Las migraciones están en `src-tauri/migrations/` y se aplican solas al abrir la app, según
`PRAGMA user_version`. Antes de migrar se guarda una copia en `copias\`. Si la base de datos es de
una versión más nueva que la aplicación, la app no la abre (para no estropearla).

## Estructura

```
src/                  Interfaz (React)
  api.ts              Llamadas al backend
  bindings.ts         Tipos generados desde Rust (no editar a mano)
  lib/                Formatos, etiquetas, deshacer, confirmaciones, cambios sin guardar, fotos
  pages/              Pantallas
  components/         Formularios y piezas reutilizables
src-tauri/            Backend (Rust)
  migrations/         Esquema SQL, una migración por archivo (nunca editar una ya publicada)
  src/commands.rs     Comandos expuestos al frontend
  src/db.rs           Apertura, WAL y migraciones
  src/util.rs         Transacciones anidables, validaciones y formatos
  src/vehicles.rs     Vehículos y su histórico de costes
  src/odometer.rs     Lecturas de kilometraje
  src/employees.rs    Trabajadores, histórico de costes y nóminas
  src/teams.rs        Equipos habituales
  src/special_jobs.rs Trabajos especiales
  src/coverage.rs     Ausencias que nadie cubre en los equipos
  src/absences.rs     Vacaciones, bajas y permisos
  src/calendar.rs     Calendario laboral: festivos, días de trabajo y forma de contar las vacaciones
  src/fuel.rs         Combustible: tickets, efectivo y resumen
  src/expenses.rs     Gastos generales
  src/attachments.rs  Fotos y PDF adjuntos
  src/documents.rs    Archivo de documentos
  src/analytics.rs    Análisis de costes
  src/dashboard.rs    Panel y avisos
  src/backup.rs       Copias de seguridad y restauración
  src/exports.rs      Exportación a Excel y paquete para la gestoría
  src/imports.rs      Plantillas e importación desde Excel
  src/trash.rs        Papelera
  src/settings.rs     Ajustes internos (fecha de la última copia en USB…)
  src/seed.rs         Datos de demostración
  src/bindings.rs     Generación de src/bindings.ts
```

Importes en céntimos (enteros) y fechas en formato ISO `YYYY-MM-DD` en toda la base de datos.
