# Panel de producción de Margen

El portal de producción se ejecuta como un servicio aparte. Usa Supabase Auth para el inicio de sesión, el PostgreSQL privado de Railway para consultas y las rutas administrativas del backend actual para suspender, bloquear y reactivar. El modo local de demostración de Android se mantiene con `npm start`.

## Desplegar en Railway

1. En el mismo proyecto y entorno de producción que la app, agrega un servicio desde `margen-app/margen-web`, rama `main`, con raíz `/`. Conserva el servicio iOS y el PostgreSQL donde están. `railway.json` indica `npm run start:production` y la comprobación `/api/v1/salud`.
2. En Networking, genera un dominio HTTPS para el nuevo servicio. Configura estas variables **en el nuevo servicio**. Para una variable secreta que ya existe en Railway, utiliza una referencia de Railway al nombre real del servicio y a su variable, por ejemplo `${{margen.MARGEN_ADMIN_TOKEN}}`. Usa la sintaxis solamente si el servicio se llama `margen`. [Red privada de Railway](https://docs.railway.com/networking/private-networking) · [Variables de referencia](https://docs.railway.com/variables#reference-variables)

| Variable | Valor |
| --- | --- |
| `MARGEN_PUBLIC_ORIGIN` | Origen HTTPS exacto, sin ruta. Puede omitirse si se utiliza `RAILWAY_PUBLIC_DOMAIN`. |
| `MARGEN_NATIVE_API_URL` | Origen HTTPS del backend de Margen. La app apunta actualmente a `https://margen-production-6f5805be.up.railway.app`. |
| `MARGEN_NATIVE_ADMIN_TOKEN` | Referencia a `MARGEN_ADMIN_TOKEN` del backend. Es distinto del token público de la app. |
| `SUPABASE_URL` | Mismo proyecto Supabase Auth que usa la app. |
| `SUPABASE_PUBLISHABLE_KEY` | Clave **publicable** o `anon` de ese proyecto. El portal rechaza claves de servicio en este campo. |
| `MARGEN_PORTAL_ADMIN_IDS` | UUID de las cuentas verificadas que el equipo ya autorizó para el panel, separados con coma. Los conoce un administrador desde **Authentication → Users**. |
| `MARGEN_READ_DATABASE_URL` | URL privada PostgreSQL de un rol dedicado con permisos exclusivamente de lectura. Conserva el host y el puerto privados del mismo PostgreSQL de la app y usa las credenciales del rol de lectura. |

El propietario de la base concede `CONNECT` al rol de lectura, `USAGE` al esquema `public` y `SELECT` únicamente a estas tablas ya existentes:

```sql
GRANT USAGE ON SCHEMA public TO margen_portal_lectura;
GRANT SELECT ON public.margen_schema_migrations, public.margen_accounts,
  public.analytics_consent, public.analytics_events, public.provider_usage,
  public.margen_account_tombstones, public.margen_admin_actions
  TO margen_portal_lectura;
```

El rol debe existir antes de esos permisos. La asignación de credenciales corresponde al propietario del PostgreSQL. Evita reutilizar el rol propietario o agregar membresías con escritura. El portal exige un rol de lectura al arrancar y pide sesiones PostgreSQL de solo lectura. La migración `002_account_status` es del backend de la app. El portal verifica que exista y **no ejecuta migraciones** al arrancar en producción. Los scripts SQL académicos permanecen reservados para la base de demostración.

## Publicar en Cloudflare Pages

1. En Railway, establece `MARGEN_PUBLIC_ORIGIN=https://margen-portal.pages.dev` y comprueba que `/api/v1/salud` responde `200` en el dominio HTTPS del servicio nuevo `margen-web`.
2. En el proyecto existente `margen-portal` de Cloudflare Pages, configura `MARGEN_RAILWAY_ORIGIN` en **Producción** con el dominio HTTPS de `margen-web`. Cloudflare solo necesita el dominio público del servicio. Las credenciales de PostgreSQL, Supabase y moderación permanecen en Railway.
3. Desde la raíz del repositorio web, ejecuta `node cloudflare/build.mjs`. Publica esa carpeta con `npx wrangler pages deploy .cloudflare-dist --project-name=margen-portal --branch=main` usando la cuenta dueña del proyecto. Si la rama de producción configurada en Pages tiene otro nombre, usa ese nombre. El archivo `_worker.js` reenvía las rutas `/api/v1/` a Railway bajo el mismo origen, sin caché, y mantiene la cookie segura en el dominio del portal. [Subida directa](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Pages Functions en modo avanzado](https://developers.cloudflare.com/pages/functions/advanced-mode/)
4. Desde el dominio público de Pages, ejecuta las comprobaciones de la sección siguiente. Las URLs de vista previa pueden servir los archivos públicos, con la API reservada al dominio de producción.

## Verificación operativa

1. Comprueba que `/api/v1/salud` devuelve `200` y `/api/v1/resumen` devuelve `401` antes del login.
2. Inicia sesión personalmente en la URL HTTPS con una cuenta del equipo autorizada y comprueba Inicio, Estadísticas, Usuarios y el cierre de sesión. Una cuenta normal de la app recibe `403` al intentar entrar al panel. [Supabase Auth](https://supabase.com/docs/reference/javascript/auth-getuser)
3. Compara los agregados con una lectura independiente de PostgreSQL. Los eventos de lectura requieren consentimiento vigente. El directorio de cuentas proviene de `margen_accounts` y se limita a los registros que llegaron al backend. El portal no pide ni muestra correos del directorio de Auth.
4. Comprueba suspensión y reactivación solamente con una cuenta de prueba identificada para ese fin. Si el backend devuelve un aviso de Supabase, el panel muestra la divergencia y conserva el estado registrado por Margen. La auditoría guarda el UUID del operador obtenido de la sesión. El portal bloquea la moderación de sus administradores desde la interfaz y desde la API.

La sesión usa una cookie segura, de mismo sitio y no accesible desde JavaScript. El servidor verifica el usuario en Supabase y exige su UUID en la lista del equipo. Las mutaciones validan el origen y el secreto administrativo solo viaja entre servidores. Una sesión del panel dura hasta una hora y después se vuelve a iniciar sesión. Las colecciones académicas, la encuesta ficticia y la simulación Android quedan en modo demostración. Los documentos, fragmentos y posiciones de la app iOS siguen almacenados en el dispositivo.

## Indicadores

Los períodos de 7, 30 y 90 días se calculan en hora de Lima. Un lector activo tiene un intervalo positivo de lectura o escucha. El panel recorta los intervalos en los límites de día y de período y cuenta una vez cada cuenta por día. El perfil muestra la última actividad observada y conserva la racha de aperturas de la app. La adopción mide cuentas distintas entre los lectores activos. Las ayudas mostradas en iOS y los intentos del proveedor se consultan por separado.

La primera lectura y el retorno en la segunda semana incluyen cohortes con su ventana completa. La tasa de documentos retomados usa los siete días posteriores al primer uso observado. La conversión por formato vincula importaciones e intervalos, y la finalización de Repaso vincula inicios y cierres posteriores. Estas tasas requieren las referencias opacas que emite iOS. Los eventos anteriores siguen aportando a los conteos y tiempos de actividad.

El backend de Margen aplica `003_activity_statistics.sql` para empezar a recibir estas referencias, ayudas mostradas y fechas del primer consentimiento observado. Publica la API del portal de Railway antes de actualizar los archivos de Cloudflare Pages. La prueba de integración del portal aplica las migraciones nativas en un esquema temporal. Para ejecutarla con `npm test`, define `MARGEN_TEST_DATABASE_URL` para una base PostgreSQL de pruebas. Las migraciones se leen desde `../margen/backend/migrations` o desde la ruta indicada en `MARGEN_APP_MIGRATIONS`.
