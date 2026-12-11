# CiudApp

Aplicación web para registrar, consultar y dar seguimiento a incidencias de la comunidad universitaria del Campus Irapuato-Salamanca.

## Tecnologías

- Frontend: HTML, CSS y JavaScript vanilla.
- Backend: Node.js, Express y ES Modules.
- Base de datos: MySQL 8.4.
- Infraestructura local: Docker Compose y phpMyAdmin.

## Requisitos

- Node.js 20 o superior.
- Docker Desktop con Docker Compose.
- PowerShell en Windows.

## Estructura

```text
backend/       API Express y conexión MySQL
database/      Esquema y datos iniciales
frontend/      Interfaz web
backend/uploads/ Archivos privados de evidencias durante desarrollo
```

## Configuración local

1. Copia las variables de entorno de desarrollo en `backend/.env` sin publicar ese archivo.
2. Desde la raíz, inicia MySQL y phpMyAdmin:

```powershell
docker compose up -d
docker compose ps
```

3. Instala las dependencias del backend:

```powershell
cd backend
npm.cmd install
```

4. Inicia el backend:

```powershell
npm.cmd run dev
```

La aplicación queda disponible en `http://localhost:3000` y phpMyAdmin en `http://localhost:8081`.

Los scripts SQL se ejecutan automáticamente únicamente cuando MySQL inicializa un volumen nuevo. No uses `docker compose down -v` sobre un entorno con datos.

## Autenticación y roles

Las contraseñas se almacenan con `crypto.scrypt`. Las sesiones se guardan en MySQL y se identifican mediante una cookie `HttpOnly` llamada `ciudapp_session`.

El registro público crea cuentas de ciudadano. Las cuentas demo se crean automáticamente solo cuando `NODE_ENV` no es `production`. Sus credenciales se mantienen fuera de la documentación pública y no deben utilizarse en producción.

## Endpoints principales

| Método | Endpoint | Uso |
|---|---|---|
| GET | `/api/health` | Comprobar disponibilidad |
| POST | `/api/auth/register` | Registrar ciudadano |
| POST | `/api/auth/login` | Iniciar sesión |
| GET | `/api/auth/me` | Consultar sesión actual |
| POST | `/api/auth/logout` | Cerrar sesión |
| GET | `/api/reports` | Consultar reportes permitidos |
| GET | `/api/reports/:folio` | Consultar detalle |
| POST | `/api/reports` | Crear reporte con evidencia opcional |
| PATCH | `/api/reports/:folio/status` | Actualizar estado como usuario autorizado |
| GET | `/api/reports/:folio/evidence/:filename` | Consultar evidencia autorizada |

## Evidencias

Las imágenes se reciben como `multipart/form-data`, se validan como JPEG, PNG, GIF o WebP, tienen un límite de 5 MB y se almacenan fuera del frontend público. Sus metadatos se guardan en la tabla `evidencias`.

## Geolocalización

El formulario conserva el croquis relativo y puede solicitar la ubicación real del dispositivo mediante la API de geolocalización del navegador. La ubicación real se almacena en `latitud` y `longitud` cuando el usuario concede permiso.

## Seguridad

- No publiques archivos `.env`.
- No expongas la carpeta privada de evidencias mediante `express.static`.
- Configura `CORS_ORIGINS` en entornos distintos al desarrollo.
- Usa HTTPS en producción.
- Cambia las credenciales demo antes de publicar.

## Estado pendiente

Las coordenadas relativas de registros históricos anteriores a la geolocalización real deben conservarse mediante una migración incremental antes de aplicarla sobre una base de datos existente. Esa migración no se ejecuta automáticamente para proteger los datos actuales.
