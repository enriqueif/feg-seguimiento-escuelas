# Seguimiento de Escuelas de Golf — Federación Entrerriana de Golf

App web para seguir el cumplimiento de las escuelas de golf de menores de la FEG: requisitos, puntaje sobre 100, nivel (A, B, C) y tramos de aporte. Funciona como página estática en **GitHub Pages** y guarda los datos y los usuarios en **Supabase** (PostgreSQL con permisos por fila).

## Roles

| Rol | Qué puede hacer |
| --- | --- |
| Pendiente | Se registró y espera aprobación. No ve datos. |
| Consulta | Ve el tablero de todas las escuelas y descarga el Excel. No edita. Pensado para el Consejo y la Comisión Directiva. |
| Referente | Ve todas las escuelas y carga los indicadores de **su** escuela: alumnos, altas, asistencia mensual, torneos internos, captación, test de habilidades, referente, profesor y notas. |
| Admin | Todo: carga los alumnos verificados y la fecha de la visita del coach, valida requisitos, fechas del Circuito Junior, capacitaciones, curso de reglas, rendiciones y tramos de pago; crea y elimina escuelas; gestiona usuarios; ve el historial y descarga usuarios, historial y copia de seguridad. |

Los permisos los controla la base de datos, no la página: aunque alguien modifique el código en su navegador, no puede leer ni cambiar lo que su rol no permite. Todo cambio en una escuela queda guardado en el historial con fecha y usuario.

La app no guarda datos de los chicos: solo cantidades por escuela. El padrón con datos personales sigue en feg.ar.

## Puesta en marcha (una sola vez)

### 1. Base de datos en Supabase

1. Crear una cuenta en [supabase.com](https://supabase.com) y un proyecto nuevo (plan gratuito, región São Paulo). Guardar la contraseña de la base en un lugar seguro.
2. Ir a **SQL Editor**, pegar el contenido de `supabase/schema.sql` y ejecutarlo (**Run**).
3. En otra consulta, pegar y ejecutar `supabase/datos_iniciales.sql` (carga las 9 escuelas con la línea de base 2026).
4. Ir a **Project Settings → API** y copiar **Project URL** y la clave **anon public**.

### 2. Configurar la app

Abrir `config.js` y reemplazar `SUPABASE_URL` y `SUPABASE_ANON_KEY` por los valores copiados. La clave *anon* es pública por diseño; **nunca** pongas la clave *service_role*.

### 3. Publicar en GitHub Pages

1. En GitHub, crear un repositorio **público** llamado `feg-seguimiento-escuelas`.
2. Subir todos los archivos de esta carpeta (**Add file → Upload files**, arrastrar todo, incluida la carpeta `.github`) y confirmar.
3. Ir a **Settings → Pages**, en *Build and deployment* elegir **Deploy from a branch**, rama `main`, carpeta `/ (root)` y guardar.
4. A los pocos minutos la app queda en `https://TU-USUARIO.github.io/feg-seguimiento-escuelas/`.

### 4. Conectar el login con la dirección de la app

En Supabase, **Authentication → URL Configuration**:

- **Site URL**: `https://TU-USUARIO.github.io/feg-seguimiento-escuelas/`
- **Redirect URLs**: agregar la misma dirección.

### 5. Correo de los usuarios (importante)

El servidor de correo que trae Supabase solo envía mensajes a los miembros del equipo del proyecto y con un límite muy bajo por hora. Para que los referentes reciban la confirmación de email y el enlace de "Olvidé mi contraseña":

- Configurar un SMTP propio en **Authentication → Emails → SMTP Settings** (por ejemplo una cuenta gratuita de Brevo, o el correo institucional de la FEG si tiene SMTP), y traducir las plantillas de correo en **Authentication → Emails → Templates**.
- Mientras tanto, para arrancar: en **Authentication → Sign In / Providers → Email** se puede desactivar **Confirm email**. Como todo usuario nuevo queda *pendiente* hasta que un admin lo aprueba, nadie ve datos sin autorización.

### 6. Crear el primer administrador

1. Entrar a la app, tocar **Crear usuario** y registrarse.
2. En Supabase, **SQL Editor**, ejecutar (con tu email):

   ```sql
   update public.perfiles set rol = 'admin' where email = 'tu-email@ejemplo.com';
   ```

3. Volver a la app y recargar: ya tenés el rol de administrador. Desde ahí, los demás administradores se asignan en la pestaña **Usuarios**.

### 7. Evitar que el proyecto se pause

Supabase pausa los proyectos gratuitos sin actividad durante una semana. El repositorio incluye un flujo de GitHub Actions (`.github/workflows/mantener-activo.yml`) que hace una consulta cada 3 días. Para activarlo, en el repositorio ir a **Settings → Secrets and variables → Actions** y crear dos secretos: `SUPABASE_URL` y `SUPABASE_ANON_KEY` con los mismos valores de `config.js`. Se puede probar desde **Actions → Mantener Supabase activo → Run workflow**.

## Actualizaciones de la base

Si ya ejecutaste `supabase/schema.sql` antes del 8 de diciembre de 2026, volvé a ejecutarlo completo en el SQL Editor: agrega las columnas de la visita del coach (alumnos verificados y fecha) sin borrar ningún dato. Se puede ejecutar todas las veces que haga falta.

## Uso diario

- **Alta de referentes**: cada referente entra a la app y toca **Crear usuario**. Aparece como pendiente en **Usuarios** (con un número amarillo en la pestaña). El admin le asigna rol *Referente* y su escuela.
- **Baja**: destildar **Activo** bloquea el acceso sin borrar nada. **Eliminar** borra el usuario por completo (pide confirmación). Siempre tiene que quedar al menos un administrador activo.
- **Visita del coach**: una por escuela, entre abril y junio. El admin carga en la ficha cuántos alumnos contó y la fecha. Desde ahí el puntaje usa ese número; si el declarado supera al verificado en más de un 20 %, la ficha lo marca en rojo.
- **Descargas**: Excel o CSV del tablero (todos los roles); Excel de usuarios, Excel del historial completo y copia de seguridad en JSON (solo admin).
- **Nueva temporada**: descargar la copia de seguridad, y antes de enero actualizar la línea de base y reiniciar los indicadores (se puede hacer desde la app o con SQL).

## Archivos

| Archivo | Para qué |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | La app |
| `config.js` | Conexión a Supabase (se completa en el paso 2) |
| `supabase/schema.sql` | Tablas, roles, permisos (RLS), historial y reglas de edición |
| `supabase/datos_iniciales.sql` | Las 9 escuelas con la línea de base 2026 |
| `.github/workflows/mantener-activo.yml` | Consulta automática cada 3 días |

## Reglas de puntaje

| Indicador | Puntos |
| --- | --- |
| Alumnos activos (vale el número verificado en la visita del coach; sin visita, el declarado): 20 o más = 10; 12–19 = 7; 6–11 = 4 | 10 |
| Alumnos nuevos: 8 o más = 10; 4–7 = 6; 1–3 = 3 | 10 |
| Asistencia cargada: 1 por mes, de marzo a diciembre | 10 |
| Torneos internos: 4 o más = 10; 2–3 = 5; 1 = 2 | 10 |
| Fechas presenciales del Circuito Junior FEG: 4 o más = 15; 3 = 10; 2 = 6; 1 = 3 | 15 |
| Acciones de captación: 3 o más = 10; 2 = 7; 1 = 4 | 10 |
| Capacitaciones del profesor: 3 o más = 10; 2 = 7; 1 = 4 | 10 |
| Curso de reglas | 5 |
| Test de habilidades: 2 veces = 10; 1 vez = 5 | 10 |
| Rendiciones en término: 2,5 por trimestre | 10 |

Nivel A: 75 o más · B: 50 a 74 · C: menos de 50 · sin los 6 requisitos obligatorios la escuela no está habilitada. Aporte: 40 % base + 3 tramos de 20 % pagados al 100 % (A), 70 % (B) o 40 % (C).
