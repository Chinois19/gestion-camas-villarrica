# Reglas Permanentes del Proyecto — Gestión de Camas Hospital Villarrica

## Protocolo Obligatorio al Decir "Sube los cambios a producción"

Cada vez que el usuario solicite **subir los cambios a producción** (o cualquier instrucción equivalente de publicación/despliegue a producción) en este proyecto, el agente DEBE ejecutar siempre los siguientes 3 pilares completos y en orden, sin omitir ninguno:

### 1. Guardar cambios en OneDrive y validar compilación
- Todos los cambios deben quedar guardados directamente en la carpeta oficial del proyecto en OneDrive:
  `c:\Users\Minsal\OneDrive\Aplicaciones Antigravity\gestion-camas-villarrica`
- Ejecutar `npm run build` y confirmar:
  - Compilación sin errores.
  - Generación automática de `dist/version.json` (nuevo identificador de versión para recarga automática de usuarios activos) y presencia de `dist/_headers`.
- Nunca incluir archivos sensibles ni temporales en Git (`.env*`, credenciales, respaldos locales ni scripts de diagnóstico excluidos en `.gitignore`).

### 2. Actualizar versión en GitHub
- Integrar todos los cambios aprobados en la rama `main` (si se trabajó en `pruebas-preproduccion` u otra rama, hacer merge limpio a `main`).
- Crear un commit claro con el resumen de cambios y ejecutar `git push origin main` hacia `https://github.com/Chinois19/gestion-camas-villarrica.git`.
- Si existe la rama `pruebas-preproduccion`, dejarla alineada o sincronizada según corresponda y verificar que `git status` quede completamente limpio en OneDrive.

### 3. Desplegar a Producción (ambos hosts sincronizados) y verificar
- **Host principal (Cloudflare Workers):**
  - URL: `https://gestion-camas-villarrica.gonzalop14.workers.dev/`
  - Comando: `npx wrangler deploy --assets=dist --name gestion-camas-villarrica --compatibility-date=2025-09-24`
- **Host de respaldo (Firebase Hosting):**
  - URL: `https://gestion-camas-villarrica.web.app`
  - Proyecto: `gestion-camas-villarrica` (cuenta `gonzalop14@gmail.com`)
  - Comando: `firebase deploy --only hosting`
- **Verificación post-despliegue obligatoria:**
  - Comprobar que tanto `https://gestion-camas-villarrica.gonzalop14.workers.dev/version.json` como `https://gestion-camas-villarrica.web.app/version.json` devuelvan la misma nueva versión recién compilada y que `/index.html` sirva los nuevos bundles con cabecera `Cache-Control: no-cache, no-store, must-revalidate`.

## Reglas de Integridad Clínica (No Negociables)
- Mantener estrictamente la dotación oficial de **125 camas DEIS** en estadísticas y reportes oficiales (las unidades Piso 2 SAIP y Pabellón/Recuperación son No DEIS y nunca se mezclan en censos ni tasas oficiales).
- Preservar la matriz autorizada de permisos RBAC por perfil (`src/utils/permissions.js`) y no romper flujos clínicos, colecciones de Firestore ni exportaciones Excel existentes.
