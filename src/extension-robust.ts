import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

interface GitExtension {
    readonly enabled: boolean;
    getAPI(version: 1): GitAPI;
}

interface GitAPI {
    readonly repositories: Repository[];
}

interface Repository {
    readonly rootUri: vscode.Uri;
    readonly state: RepositoryState;
}

interface RepositoryState {
    readonly workingTreeChanges: Change[];
    readonly indexChanges: Change[];
}

interface Change {
    readonly uri: vscode.Uri;
}

let originalExcludeSettings: any = null; // null = no guardado todavía
let cachedFilterSettings: any = null;
let isFilterActive = false;
let statusBarItem: vscode.StatusBarItem;

export function activate(context: vscode.ExtensionContext) {
    console.log('[GitFilter] Extension activating...');
    
    // Crear status bar item
    statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    statusBarItem.command = 'gitFilter.toggle';
    updateStatusBar();
    statusBarItem.show();
    context.subscriptions.push(statusBarItem);
    
    // Comando para activar el filtro
    const filterCommand = vscode.commands.registerCommand('gitFilter.showOnlyModified', async () => {
        await showOnlyModifiedFiles(false);
    });
    
    // Comando para desactivar el filtro
    const showAllCommand = vscode.commands.registerCommand('gitFilter.showAll', async () => {
        await showAllFiles();
    });
    
    // Comando toggle
    const toggleCommand = vscode.commands.registerCommand('gitFilter.toggle', async () => {
        if (isFilterActive) {
            await showAllFiles();
        } else {
            await showOnlyModifiedFiles(false);
        }
    });
    
    // Comando refresh
    const refreshCommand = vscode.commands.registerCommand('gitFilter.refresh', async () => {
        vscode.window.showInformationMessage('🔄 Refreshing filter...');
        await showOnlyModifiedFiles(true);
    });
    
    // Comando RESET - Para emergencias
    const resetCommand = vscode.commands.registerCommand('gitFilter.reset', async () => {
        await resetToOriginal();
    });
    
    // Comando NUEVO: Preparar para desinstalar
    const prepareUninstallCommand = vscode.commands.registerCommand('gitFilter.prepareUninstall', async () => {
        await prepareForUninstall();
    });
    
    context.subscriptions.push(filterCommand);
    context.subscriptions.push(showAllCommand);
    context.subscriptions.push(toggleCommand);
    context.subscriptions.push(refreshCommand);
    context.subscriptions.push(resetCommand);
    context.subscriptions.push(prepareUninstallCommand);
    
    console.log('[GitFilter] Extension activated');
}

function updateStatusBar() {
    if (isFilterActive) {
        statusBarItem.text = "$(filter-filled) Git Filter ON";
        statusBarItem.tooltip = "Click to show all files";
        statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    } else {
        statusBarItem.text = "$(filter) Git Filter OFF";
        statusBarItem.tooltip = "Click to show only modified files";
        statusBarItem.backgroundColor = undefined;
    }
}

async function showOnlyModifiedFiles(forceRefresh: boolean = false) {
    console.log(`[GitFilter] Showing only modified files (forceRefresh: ${forceRefresh})...`);
    
    try {
        const config = vscode.workspace.getConfiguration('files');
        
        // GUARDAR el original ANTES de hacer cualquier cosa (solo la primera vez)
        if (originalExcludeSettings === null) {
            originalExcludeSettings = config.get('exclude') || {};
            console.log(`[GitFilter] Saved ORIGINAL settings: ${Object.keys(originalExcludeSettings).length} entries`);
        }
        
        // Si ya tenemos el filtro cacheado y no es un refresh forzado, usarlo
        if (cachedFilterSettings && !forceRefresh && !isFilterActive) {
            console.log('[GitFilter] Using cached filter settings (instant!)');
            
            // Aplicar el cache directamente
            await config.update('exclude', cachedFilterSettings, vscode.ConfigurationTarget.Workspace);
            
            isFilterActive = true;
            updateStatusBar();
            vscode.window.showInformationMessage(`✅ Filter active (cached)`);
            
            return;
        }
        
        // Si el filtro ya está activo y no es refresh, no hacer nada
        if (isFilterActive && !forceRefresh) {
            console.log('[GitFilter] Filter already active, skipping');
            return;
        }
        
        // Si llegamos acá, necesitamos re-escanear
        console.log('[GitFilter] Scanning project...');
        
        const gitExtension = vscode.extensions.getExtension<GitExtension>('vscode.git');
        if (!gitExtension) {
            vscode.window.showErrorMessage('Git extension not found');
            return;
        }
        
        const git = gitExtension.isActive ? gitExtension.exports : await gitExtension.activate();
        if (!git.enabled) {
            vscode.window.showErrorMessage('Git extension is not enabled');
            return;
        }
        
        const gitAPI = git.getAPI(1);
        
        if (gitAPI.repositories.length === 0) {
            vscode.window.showWarningMessage('No Git repositories found in workspace');
            return;
        }
        
        // Obtener todos los archivos modificados
        const modifiedFiles = new Set<string>();
        
        for (const repo of gitAPI.repositories) {
            const changes = [
                ...repo.state.workingTreeChanges,
                ...repo.state.indexChanges
            ];
            
            changes.forEach(change => {
                modifiedFiles.add(change.uri.fsPath);
            });
        }
        
        console.log(`[GitFilter] Found ${modifiedFiles.size} modified files`);
        
        if (modifiedFiles.size === 0) {
            vscode.window.showInformationMessage('No modified files found');
            cachedFilterSettings = null;
            return;
        }
        
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders) {
            return;
        }
        
        // Crear nuevo objeto de exclusión DESDE EL ORIGINAL
        const newExclude: any = { ...originalExcludeSettings };
        
        // Set para almacenar todas las carpetas que contienen archivos modificados
        const foldersWithModifiedFiles = new Set<string>();
        
        // Marcar todas las carpetas padre de archivos modificados
        for (const filePath of modifiedFiles) {
            let currentDir = path.dirname(filePath);
            const workspaceRoot = workspaceFolders[0].uri.fsPath;
            
            while (currentDir !== workspaceRoot && currentDir.startsWith(workspaceRoot)) {
                foldersWithModifiedFiles.add(currentDir);
                currentDir = path.dirname(currentDir);
            }
        }
        
        console.log(`[GitFilter] Folders with modified files: ${foldersWithModifiedFiles.size}`);
        
        // Escanear directorios
        for (const folder of workspaceFolders) {
            const workspaceRoot = folder.uri.fsPath;
            await hideEmptyDirectories(workspaceRoot, workspaceRoot, foldersWithModifiedFiles, modifiedFiles, newExclude);
        }
        
        // AGREGAR exclusiones automáticas de archivos/carpetas especiales
        const autoExcludePatterns = [
            // Archivos de configuración
            '**/.gitignore',
            '**/.dockerignore',
            '**/.gitattributes',
            '**/.editorconfig',
            '**/.env.example',
            '**/.env.development',
            '**/.eslintrc*',
            '**/.prettierrc*',
            '**/pytest.ini',
            '**/setup.cfg',
            '**/pyproject.toml',
            
            // Archivos JSON y YAML de configuración (raíz)
            'package.json',
            'package-lock.json',
            'tsconfig.json',
            'jsconfig.json',
            'composer.json',
            'docker-compose.yml',
            'docker-compose.yaml',
            '.prettierrc.json',
            '.eslintrc.json',
            
            // Carpetas de configuración de editores
            '**/.vscode',
            '**/.claude',
            '**/.idea',
            
            // Cache y build
            '**/.coverage',
            '**/coverage',
            '**/__pycache__',
            '**/*.pyc',
            '**/.ruff_cache',
            '**/.pytest_cache',
            '**/.mypy_cache',
            '**/node_modules',
            '**/.next',
            '**/dist',
            '**/build',
            
            // Sistema
            '**/.DS_Store',
            '**/Thumbs.db',
            '**/Icon',
            
            // Virtual environments
            '**/.venv312',
            '**/.venv*',
            '**/venv',
            '**/env'
        ];
        
        // Agregar exclusiones SOLO si no matchean con archivos modificados
        for (const pattern of autoExcludePatterns) {
            let shouldExclude = true;
            
            // Verificar si algún archivo modificado matchea con este pattern
            for (const modifiedFile of modifiedFiles) {
                const relativePath = path.relative(workspaceFolders[0].uri.fsPath, modifiedFile);
                
                // Simple pattern matching
                if (pattern.includes('*')) {
                    const patternRegex = pattern.replace(/\*\*/g, '.*').replace(/\*/g, '[^/]*');
                    if (new RegExp(patternRegex).test(relativePath)) {
                        shouldExclude = false;
                        break;
                    }
                } else {
                    if (relativePath === pattern || relativePath.endsWith(pattern.replace('**/', ''))) {
                        shouldExclude = false;
                        break;
                    }
                }
            }
            
            if (shouldExclude) {
                newExclude[pattern] = true;
            }
        }
        
        console.log(`[GitFilter] Added ${Object.keys(newExclude).length - Object.keys(originalExcludeSettings).length} exclusion rules`);
        
        // GUARDAR EN CACHE
        cachedFilterSettings = { ...newExclude }; // Copia profunda
        console.log(`[GitFilter] Filter cached: ${Object.keys(cachedFilterSettings).length} entries`);
        
        // Aplicar la nueva configuración
        await config.update('exclude', newExclude, vscode.ConfigurationTarget.Workspace);
        
        isFilterActive = true;
        updateStatusBar();
        vscode.window.showInformationMessage(
            `✅ Filter active: ${modifiedFiles.size} modified files`
        );
        
    } catch (error) {
        console.error('[GitFilter] Error:', error);
        vscode.window.showErrorMessage(`Error filtering files: ${error}`);
        // En caso de error, intentar restaurar
        await resetToOriginal();
    }
}

async function hideEmptyDirectories(
    currentPath: string,
    workspaceRoot: string,
    foldersWithModified: Set<string>,
    modifiedFiles: Set<string>,
    excludeConfig: any
): Promise<void> {
    try {
        const items = fs.readdirSync(currentPath);
        
        for (const item of items) {
            if (item === 'node_modules' || item === '.git' || item === '__pycache__' || 
                item.startsWith('.') || item === '.venv' || item === 'venv' || 
                item === 'dist' || item === 'build') {
                continue;
            }
            
            const fullPath = path.join(currentPath, item);
            
            try {
                const stat = fs.statSync(fullPath);
                
                if (stat.isDirectory()) {
                    if (!foldersWithModified.has(fullPath)) {
                        const relativePath = path.relative(workspaceRoot, fullPath);
                        excludeConfig[relativePath] = true;
                    } else {
                        await hideEmptyDirectories(fullPath, workspaceRoot, foldersWithModified, modifiedFiles, excludeConfig);
                    }
                } else if (stat.isFile()) {
                    if (!modifiedFiles.has(fullPath)) {
                        const relativePath = path.relative(workspaceRoot, fullPath);
                        excludeConfig[relativePath] = true;
                    }
                }
            } catch (err) {
                // Ignorar errores de permisos
            }
        }
    } catch (err) {
        console.error(`[GitFilter] Error reading directory ${currentPath}:`, err);
    }
}

async function showAllFiles() {
    console.log('[GitFilter] Restoring all files...');
    
    try {
        const config = vscode.workspace.getConfiguration('files');
        const currentExclude = config.get('exclude') || {};
        
        console.log(`[GitFilter] Current exclude has ${Object.keys(currentExclude).length} entries`);
        
        if (originalExcludeSettings === null) {
            console.log('[GitFilter] WARNING: No original settings saved!');
            // Intentar limpiar todo si no tenemos original
            await config.update('exclude', {}, vscode.ConfigurationTarget.Workspace);
            vscode.window.showWarningMessage('⚠️ No original settings found. Cleared all exclusions.');
            isFilterActive = false;
            updateStatusBar();
            return;
        }
        
        console.log(`[GitFilter] Restoring ${Object.keys(originalExcludeSettings).length} original entries`);
        
        // Forzar la actualización usando 'true' como tercer parámetro para workspace
        await config.update('exclude', originalExcludeSettings, vscode.ConfigurationTarget.Workspace);
        
        // Verificar que se aplicó
        const afterRestore = config.get('exclude') || {};
        console.log(`[GitFilter] After restore: ${Object.keys(afterRestore).length} entries`);
        
        isFilterActive = false;
        updateStatusBar();
        
        vscode.window.showInformationMessage('✅ All files restored');
        
        // Forzar refresh del explorador
        vscode.commands.executeCommand('workbench.files.action.refreshFilesExplorer');
        
    } catch (error) {
        console.error('[GitFilter] Error restoring:', error);
        vscode.window.showErrorMessage(`Error restoring files: ${error}`);
    }
}

async function resetToOriginal() {
    console.log('[GitFilter] RESET: Forcing complete restore...');
    
    try {
        const config = vscode.workspace.getConfiguration('files');
        
        if (originalExcludeSettings !== null) {
            // Restaurar desde el original guardado
            console.log(`[GitFilter] RESET: Restoring ${Object.keys(originalExcludeSettings).length} saved settings`);
            await config.update('exclude', originalExcludeSettings, vscode.ConfigurationTarget.Workspace);
        } else {
            // Si no tenemos original, limpiar COMPLETAMENTE
            console.log('[GitFilter] RESET: No saved settings, clearing everything');
            await config.update('exclude', {}, vscode.ConfigurationTarget.Workspace);
        }
        
        // Verificar
        const afterReset = config.get('exclude') || {};
        console.log(`[GitFilter] RESET: After reset, exclude has ${Object.keys(afterReset).length} entries`);
        
        // Resetear estado completamente
        isFilterActive = false;
        cachedFilterSettings = null;
        originalExcludeSettings = null;
        
        updateStatusBar();
        
        // Forzar refresh del explorador
        await vscode.commands.executeCommand('workbench.files.action.refreshFilesExplorer');
        
        vscode.window.showInformationMessage('✅ Complete reset! All files should be visible now.');
        
    } catch (error) {
        console.error('[GitFilter] Error during reset:', error);
        vscode.window.showErrorMessage(`Error during reset: ${error}`);
    }
}

async function prepareForUninstall() {
    console.log('[GitFilter] ========================================');
    console.log('[GitFilter] PREPARING FOR UNINSTALL');
    console.log('[GitFilter] ========================================');
    
    try {
        const config = vscode.workspace.getConfiguration('files');
        
        // LIMPIAR COMPLETAMENTE files.exclude
        console.log('[GitFilter] Setting files.exclude to {} (empty)');
        await config.update('exclude', {}, vscode.ConfigurationTarget.Workspace);
        
        // Verificar
        const afterClear = config.get('exclude') || {};
        console.log(`[GitFilter] After clear: files.exclude has ${Object.keys(afterClear).length} entries`);
        
        // Resetear estado
        isFilterActive = false;
        cachedFilterSettings = null;
        originalExcludeSettings = null;
        
        updateStatusBar();
        
        // Forzar refresh
        await vscode.commands.executeCommand('workbench.files.action.refreshFilesExplorer');
        
        vscode.window.showWarningMessage(
            '✅ Ready to uninstall! files.exclude has been cleared. You can now safely uninstall the extension.',
            'OK'
        );
        
        console.log('[GitFilter] ========================================');
        console.log('[GitFilter] READY FOR UNINSTALL - files.exclude = {}');
        console.log('[GitFilter] ========================================');
        
    } catch (error) {
        console.error('[GitFilter] Error preparing for uninstall:', error);
        vscode.window.showErrorMessage(`Error preparing for uninstall: ${error}`);
    }
}

export function deactivate() {
    console.log('[GitFilter] ========================================');
    console.log('[GitFilter] EXTENSION DEACTIVATING - FORCING COMPLETE CLEANUP');
    console.log('[GitFilter] ========================================');
    
    try {
        const config = vscode.workspace.getConfiguration('files');
        const currentExclude = config.get('exclude') || {};
        
        console.log(`[GitFilter] Current files.exclude has ${Object.keys(currentExclude).length} entries`);
        
        // SIEMPRE limpiar COMPLETAMENTE al desinstalar
        // No importa si hay original guardado o no, LIMPIAMOS TODO
        console.log('[GitFilter] Deactivation: Clearing files.exclude completely (setting to {})');
        
        // Forzar limpieza completa
        config.update('exclude', {}, vscode.ConfigurationTarget.Workspace);
        
        // También intentar a nivel global por si acaso
        config.update('exclude', {}, vscode.ConfigurationTarget.Global);
        
        console.log('[GitFilter] ========================================');
        console.log('[GitFilter] DEACTIVATION COMPLETE - files.exclude should be {}');
        console.log('[GitFilter] ========================================');
        
    } catch (error) {
        console.error('[GitFilter] ERROR during deactivation:', error);
        // Incluso si hay error, intentar limpiar
        try {
            const config = vscode.workspace.getConfiguration('files');
            config.update('exclude', {}, vscode.ConfigurationTarget.Workspace);
        } catch (e) {
            console.error('[GitFilter] CRITICAL: Could not clean up on deactivation:', e);
        }
    }
}
