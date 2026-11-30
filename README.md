# Gestión Transportes

Aplicación de escritorio para Windows, sin conexión a internet, para llevar el control de una
empresa de transportes: vehículos, kilometraje, combustible, gastos, personal y rentabilidad.

No sustituye a la gestoría: no calcula nóminas ni emite facturas. Sirve para saber cuánto cuesta
cada vehículo y si cada ruta sale rentable.

## Estado

| Módulo | Estado |
|---|---|
| Vehículos (alta, renting/leasing/propio, cuotas, seguro, ITV, tacógrafo) | ✅ |
| Kilometraje diario (validación, km/mes, ritmo frente a km contratados) | ✅ |
| Panel de inicio con avisos de vencimientos | ✅ |
| Copia de seguridad diaria automática | ✅ |
| Combustible: tickets con foto/PDF, efectivo entregado a trabajadores, consumo por vehículo | ✅ |
| Gastos generales con factura adjunta; las multas sugieren el conductor de ese día | ✅ |
| Trabajadores: contrato, coste, carnets/CAP/tarjeta con avisos, nóminas mensuales | ✅ |
| Equipos (vehículo + conductor + ayudante, con historial) | ✅ |
| Vacaciones, bajas y permisos con calendario y saldo anual | ✅ |
| Análisis: coste mensual por partida, por vehículo, por km, por categoría y por trabajador | ✅ |
| Rutas, ingresos y rentabilidad | Pendiente |
| Rutas, ingresos y rentabilidad | Pendiente |

## Tecnología

- [Tauri 2](https://tauri.app) (Rust) + React + TypeScript + [Mantine](https://mantine.dev)
- SQLite (`rusqlite` con SQLite embebido): un solo archivo de datos local
- Instalador NSIS por usuario (no necesita permisos de administrador)

## Requisitos para desarrollar (Windows)

- Rust (`winget install Rustlang.Rustup`)
- Node.js LTS (`winget install OpenJS.NodeJS.LTS`)
- Visual Studio Build Tools con la carga de trabajo «Desarrollo para el escritorio con C++»
- WebView2 (viene con Windows 11)

> **Smart App Control:** si está activado en Windows, bloquea los ejecutables que compila Rust
> (`os error 4551`, «Una directiva de Control de aplicaciones bloqueó este archivo»). Hay que
> desactivarlo en Seguridad de Windows → Control de aplicaciones y navegador para poder compilar.

## Comandos

```powershell
npm install          # dependencias del frontend
npm run app          # abre la aplicación en modo desarrollo (recarga en caliente)
npm run dev          # solo la interfaz en el navegador, con datos de demo en memoria
npm run typecheck    # comprobación de tipos del frontend
npm run installer    # genera el instalador en src-tauri/target/release/bundle/nsis/
cd src-tauri; cargo test   # tests del backend
```

## Dónde se guardan los datos

- Base de datos: `%APPDATA%\es.gestiontransportes.app\datos.sqlite`
- Copias diarias (se guardan las últimas 30): `%APPDATA%\es.gestiontransportes.app\copias\`
- Fotos y PDF de tickets y facturas: `%APPDATA%\es.gestiontransportes.app\adjuntos\`
  (las copias diarias solo incluyen la base de datos, no esta carpeta)

Para restaurar una copia: cerrar la aplicación y sustituir `datos.sqlite` por la copia elegida
(renombrándola a `datos.sqlite`).

## Estructura

```
src/                  Interfaz (React)
  api.ts              Tipos y llamadas al backend
  mock.ts             Datos de demo para `npm run dev` en el navegador
  pages/              Pantallas
  components/         Formularios y piezas reutilizables
src-tauri/            Backend (Rust)
  migrations/         Esquema SQL, una migración por archivo (nunca editar una ya publicada)
  src/commands.rs     Comandos expuestos al frontend
  src/vehicles.rs     Vehículos
  src/odometer.rs     Lecturas de kilometraje
  src/employees.rs    Trabajadores y nóminas
  src/teams.rs        Equipos
  src/absences.rs     Vacaciones, bajas y permisos
  src/fuel.rs         Combustible: tickets, efectivo y resumen
  src/expenses.rs     Gastos generales
  src/attachments.rs  Fotos y PDF adjuntos
  src/analytics.rs    Análisis de costes
  src/dashboard.rs    Panel y avisos
  src/backup.rs       Copias de seguridad
```

Importes en céntimos (enteros) y fechas en formato ISO `YYYY-MM-DD` en toda la base de datos.
