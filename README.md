# Git Modified Files Filter

Extensión para VS Code y Windsurf que agrega una vista en el explorador mostrando **SOLO los archivos modificados en Git** (sin commitear).

## Características

- ✅ Vista dedicada en el explorador con archivos modificados
- ✅ Muestra archivos staged y unstaged
- ✅ Indica el estado de cada archivo (M=Modified, A=Added, D=Deleted, U=Untracked, R=Renamed)
- ✅ Hace clic en un archivo para abrirlo
- ✅ Botón de refresh para actualizar la lista
- ✅ Se actualiza automáticamente cuando Git detecta cambios
- ✅ Funciona con múltiples repositorios en el workspace

## Instalación

### Opción 1: Instalar desde el archivo VSIX (Recomendado)

1. Abrí VS Code o Windsurf
2. Andá a Extensions (Ctrl+Shift+X)
3. Hacé clic en los tres puntos (...) en la parte superior
4. Seleccioná "Install from VSIX..."
5. Navegá al archivo `git-modified-files-filter-1.0.0.vsix` y seleccionalo

### Opción 2: Desarrollo Local

1. Cloná o copiá este proyecto a tu máquina
2. Abrí el proyecto en VS Code
3. Ejecutá `npm install` para instalar dependencias
4. Ejecutá `npm run compile` para compilar el TypeScript
5. Presioná F5 para abrir una nueva ventana de VS Code con la extensión cargada

## Uso

1. Una vez instalada, verás una nueva sección llamada **"Git Modified Files"** en el explorador (sidebar izquierdo)
2. Esta vista muestra automáticamente todos los archivos que tienen cambios sin commitear
3. Hacé clic en cualquier archivo para abrirlo
4. Usá el botón de refresh (ícono de recarga) en el título de la vista para actualizar manualmente

## Diferencias con Source Control

Esta extensión NO es como la vista de Source Control. Simplemente te muestra un **filtro directo de archivos modificados** en el explorador, sin toda la parafernalia de staging, commits, etc.

## Requisitos

- VS Code o Windsurf versión 1.74.0 o superior
- Extensión de Git habilitada (viene por defecto)

## Licencia

ISC
