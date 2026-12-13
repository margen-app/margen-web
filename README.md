# Margen · Administración

Portal académico para administrar los documentos, el progreso de lectura y los repasos de Margen. El portal y el cliente Android comparten el mismo servicio de datos. Las filas iniciales son muestras de demostración.

## Arranque local

Desde la carpeta que contiene `package.json`, con Node.js 24 o posterior, ejecuta `npm start` y abre [el portal local](http://localhost:4702/). SQLite crea `.data/margen.sqlite` y carga las muestras una vez. El navegador usa la API del mismo origen. Ejecuta `npm test` para verificar el REST sobre una base temporal. Puedes definir `MARGEN_DB` con otra ruta y `MARGEN_SEED=0` antes de crear una base vacía.

Entra con `demo@margen.local` y la clave generada para este equipo en `.data/clave-local.txt`. Si configuraste `MARGEN_ADMIN_TOKEN`, usa ese valor. La demo de Android usa otra clave en `.data/clave-android.txt`, o `MARGEN_MOBILE_TOKEN` si está definido. Con `MARGEN_DB` personalizado, los archivos de claves se guardan junto a esa base. Los archivos locales de credenciales permanecen fuera de Git. El modo de producción usa Supabase Auth.

## Usuarios y estadísticas

- **Usuarios** permite buscar cuentas de muestra, consultar la actividad, suspender por 1, 7 o 30 días, bloquear y reactivar. Las decisiones se guardan en `demo_moderacion` y se muestran en el historial del perfil.
- **Estadísticas** muestra lectura y escucha, adopción de funciones, tasas por cohorte y uso de proveedores para 7, 30 o 90 días. La demostración usa datos ficticios. El perfil de usuario muestra la última lectura o escucha, las importaciones y la racha de aperturas.
- **Géneros literarios** muestra una encuesta ficticia. El gráfico por grupo calcula porcentajes sobre el total de respuestas de ese grupo.
- La base local aplica la tabla nueva al iniciar. Para un despliegue **del portal** con PostgreSQL, vuelve a ejecutar `npm run migrate` sobre la base del portal. Mantén esta base de demostración separada de la base nativa de Margen.
- La [auditoría del repositorio principal](AUDITORIA-APP.md) documenta los datos que ya existen y la integración pendiente con cuentas reales.

## Demostración

1. Ejecuta `node demo-android.mjs` o abre **Sincronización → Simular envío Android**. El script repite el envío con el mismo UUID y muestra ambos acuses.
2. Busca ese UUID en **Sincronización** o en **Progreso de lectura** con el filtro **Android**. Abre **Ideas · Introducción** y verifica origen, UUID y hora del servidor.
3. Selecciona **Editar**, cambia el estado a **Leído**, guarda y recarga. Se conservan el estado y la hora de recepción. La página **Servicios API** contiene la solicitud y el acuse de esta operación.

## Despliegue gratuito

1. Crea PostgreSQL en Neon Free, instala las dependencias con `npm ci` y configura `DATABASE_URL` con la URL SSL de Neon. Ejecuta `npm run migrate -- --seed`. Omite `--seed` para una base vacía. Puedes aplicar `sql/schema.sql` y después `sql/seed.sql` desde el editor SQL de Neon. [Planes de Neon](https://neon.com/docs/introduction/plans) · [Conexión a PostgreSQL](https://neon.com/docs/connect/connect-from-any-app)
2. En Render, crea un **Web Service Free** con raíz `margen-admin`, build `npm ci`, arranque `npm start` y health check `/api/v1/salud`. Configura `HOST=0.0.0.0`, `DATABASE_URL` y dos claves distintas, `MARGEN_ADMIN_TOKEN` y `MARGEN_MOBILE_TOKEN`. Render proporciona el puerto. Si publicas esta carpeta como raíz de un repositorio, también puedes aplicar `render.yaml`. El servicio gratuito puede quedar en pausa por inactividad. [Servicios gratuitos de Render](https://render.com/docs/free)
3. Abre el portal HTTPS e ingresa con `demo@margen.local` y la clave administrativa. En alojamientos sin `RENDER_EXTERNAL_URL`, configura `MARGEN_DEMO_ORIGIN` con el origen HTTPS del portal. Configura Android con la URL HTTPS y su credencial de envío. Las claves compartidas son para la presentación académica. Para uso real, usa autenticación administrativa y credenciales por dispositivo. Mantén los secretos fuera del repositorio y del APK.

**Pendiente externo:** crear los servicios, configurar las credenciales y probar la API con PostgreSQL alojado. El adaptador y la migración están implementados. Las pruebas locales se ejecutaron con SQLite.

## Android sin conexión

Guarda el progreso en Room con un UUID generado una sola vez. WorkManager debe enviar el registro al recuperar conectividad. El JSON y su UUID se conservan durante todos los reintentos. Los IDs de documento y fragmento se consultan desde la API.

```http
POST /api/v1/sincronizacion/progresos
Content-Type: application/json
Authorization: Bearer <clave-del-cliente>
```

```json
{"id_cliente":"8b6856c1-b623-453b-8afd-1cca91c70b3c","documento_id":"ideas","fragmento_id":"ideas-intro","estado":"en_lectura"}
```

```json
{"datos":{"id":"fb7a6240-a423-4dd8-8517-ce34ab403e15","id_cliente":"8b6856c1-b623-453b-8afd-1cca91c70b3c","recibido_en":"2026-12-07T16:24:17.051Z","origen":"android","sincronizado":true,"duplicado":false}}
```

- Acepta **201** al crear o **200** al repetir. Marca el registro local como sincronizado solo si `sincronizado` es `true` y el UUID coincide. Guarda el ID del servidor y `recibido_en` junto al estado local.
- Reintenta cortes de red y 5xx con espera progresiva. Con 401 revisa la credencial, con 422 corrige los campos y con 409 revisa el envío original. Un UUID existente con otro cuerpo devuelve 409. Repetir el cuerpo original después de una edición administrativa conserva esa edición.
- Para probar el emulador en el entorno local, puedes usar `adb reverse tcp:4702 tcp:4702` y `http://127.0.0.1:4702` con tráfico HTTP habilitado solo para desarrollo. La implementación de Room y WorkManager queda en el proyecto Android. El servidor registra el origen y la hora al aceptar el registro. El portal no conoce la cola local del dispositivo.

## Lista de requisitos

| Requisito | Entrega |
| --- | --- |
| 1. Base de datos y hosting | `sql/schema.sql`, `sql/seed.sql`, `npm run migrate` y despliegue Neon/Render. |
| 2. Portal administrativo | **Inicio** con totales y actividad, **Biblioteca**, **Progreso de lectura** y detalles. |
| 3. REST compartido | **Servicios API**. GET, POST, PATCH y DELETE en `/api/v1/{colección}`. |
| 4. Mantenimiento | **Formatos**, **Biblioteca**, **Fragmentos**, **Progreso de lectura** y **Repasos**. |
| 5. Sincronización | **Sincronización**, `POST /api/v1/sincronizacion/progresos`, `demo-android.mjs` y contrato para Android. |

El esquema relaciona formato → documento → fragmento → progreso → repaso. El fragmento debe pertenecer al documento. Los repasos requieren un progreso leído. El borrado respeta las dependencias y conserva los acuses de Android para evitar duplicados. Audio, ayuda e importación física pertenecen a la app móvil. El portal administra sus colecciones de lectura.

Plus Jakarta Sans incluye su licencia SIL Open Font License en `public/font-license.txt`. Los SVG provienen de los activos aprobados de Margen.

## Panel de producción de Margen

La integración con el backend iOS usa `npm run start:production` y un servicio separado. Lee la [guía de Railway, Supabase y verificación](PRODUCCION.md). Las instrucciones de Neon/Render anteriores corresponden a la demostración académica de Android.
