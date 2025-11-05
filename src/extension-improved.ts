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

let originalExcludeSettings: any = {};
let cachedFilterSettings: any = null; // Cache del filtro calculado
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
        await showOnlyModifiedFiles(false); // false = usar cache si existe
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
            await showOnlyModifiedFiles(false); // false = usar cache si existe
        }
    });
    
    // Comando refresh - NUEVO
    const refreshCommand = vscode.commands.registerCommand('gitFilter.refresh', async () => {
        vscode.window.showInformationMessage('🔄 Refreshing filter...');
        await showOnlyModifiedFiles(true); // true = forzar re-escaneo
    });
    
    context.subscriptions.push(filterCommand);
    context.subscriptions.push(showAllCommand);
    context.subscriptions.push(toggleCommand);
    context.subscriptions.push(refreshCommand);
    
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
        
        // SIEMPRE guardar el original si no está activo el filtro
        if (!isFilterActive) {
            originalExcludeSettings = config.get('exclude') || {};
            console.log('[GitFilter] Saved original settings');
        }
        
        // Si ya tenemos el filtro cacheado y no es un refresh forzado, usarlo
        if (cachedFilterSettings && !forceRefresh) {
            console.log('[GitFilter] Using cached filter settings (instant!)');
            
            // Aplicar el cache directamente
            await config.update('exclude', cachedFilterSettings, vscode.ConfigurationTarget.Workspace);
            
            isFilterActive = true;
            updateStatusBar();
            
            // Mostrar mensaje rápido sin bloquear
            vscode.window.showInformationMessage(`✅ Filter active (cached)`);
            
            return;
        }
        
        // Si llegamos acá, necesitamos re-escanear
        console.log('[GitFilter] Scanning project (this may take a moment)...');
        
        // Obtener la extensión de Git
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
            cachedFilterSettings = null; // Limpiar cache si no hay archivos
            return;
        }
        
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders) {
            return;
        }
        
        // Crear nuevo objeto de exclusión
        const newExclude: any = { ...originalExcludeSettings };
        
        // Set para almacenar todas las carpetas que contienen archivos modificados
        const foldersWithModifiedFiles = new Set<string>();
        
        // Marcar todas las carpetas padre de archivos modificados
        for (const filePath of modifiedFiles) {
            let currentDir = path.dirname(filePath);
            const workspaceRoot = workspaceFolders[0].uri.fsPath;
            
            // Agregar todas las carpetas padre hasta llegar a la raíz del workspace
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
        
        // GUARDAR EN CACHE
        cachedFilterSettings = newExclude;
        console.log('[GitFilter] Filter settings cached for next time!');
        console.log(`[GitFilter] Original has ${Object.keys(originalExcludeSettings).length} entries`);
        console.log(`[GitFilter] Cached has ${Object.keys(cachedFilterSettings).length} entries`);
        
        // Aplicar la nueva configuración
        await config.update('exclude', newExclude, vscode.ConfigurationTarget.Workspace);
        
        isFilterActive = true;
        updateStatusBar();
        vscode.window.showInformationMessage(
            `✅ Filter active: Showing ${modifiedFiles.size} modified files`
        );
        
    } catch (error) {
        console.error('[GitFilter] Error:', error);
        vscode.window.showErrorMessage(`Error filtering files: ${error}`);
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
            // Ignorar carpetas especiales
            if (item === 'node_modules' || item === '.git' || item === '__pycache__' || 
                item.startsWith('.') || item === '.venv' || item === 'venv' || 
                item === 'dist' || item === 'build') {
                continue;
            }
            
            const fullPath = path.join(currentPath, item);
            
            try {
                const stat = fs.statSync(fullPath);
                
                if (stat.isDirectory()) {
                    // Si esta carpeta NO contiene archivos modificados, ocultarla
                    if (!foldersWithModified.has(fullPath)) {
                        const relativePath = path.relative(workspaceRoot, fullPath);
                        excludeConfig[relativePath] = true;
                        console.log(`[GitFilter] Hiding directory: ${relativePath}`);
                    } else {
                        // Si la carpeta contiene archivos modificados, procesarla recursivamente
                        await hideEmptyDirectories(fullPath, workspaceRoot, foldersWithModified, modifiedFiles, excludeConfig);
                    }
                } else if (stat.isFile()) {
                    // Si el archivo NO está modificado, ocultarlo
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
    console.log('[GitFilter] Restoring all files (instant!)...');
    console.log(`[GitFilter] Restoring ${Object.keys(originalExcludeSettings).length} original settings`);
    
    try {
        const config = vscode.workspace.getConfiguration('files');
        
        // Restaurar la configuración original (esto es instantáneo)
        await config.update('exclude', originalExcludeSettings, vscode.ConfigurationTarget.Workspace);
        
        isFilterActive = false;
        updateStatusBar();
        
        // Mensaje sin bloquear
        vscode.window.showInformationMessage('✅ All files restored');
        
    } catch (error) {
        console.error('[GitFilter] Error restoring:', error);
        vscode.window.showErrorMessage(`Error restoring files: ${error}`);
    }
}

export function deactivate() {
    // Restaurar archivos al desactivar la extensión
    if (isFilterActive) {
        const config = vscode.workspace.getConfiguration('files');
        config.update('exclude', originalExcludeSettings, vscode.ConfigurationTarget.Workspace);
    }
}
