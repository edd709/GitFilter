import * as vscode from 'vscode';
import * as path from 'path';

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
let isFilterActive = false;

export function activate(context: vscode.ExtensionContext) {
    console.log('[GitFilter] Extension activating...');
    
    // Comando para activar el filtro
    const filterCommand = vscode.commands.registerCommand('gitFilter.showOnlyModified', async () => {
        await showOnlyModifiedFiles();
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
            await showOnlyModifiedFiles();
        }
    });
    
    context.subscriptions.push(filterCommand);
    context.subscriptions.push(showAllCommand);
    context.subscriptions.push(toggleCommand);
    
    vscode.window.showInformationMessage('Git Filter ready! Use "Git Filter: Show Only Modified Files" command');
    console.log('[GitFilter] Extension activated');
}

async function showOnlyModifiedFiles() {
    console.log('[GitFilter] Showing only modified files...');
    
    try {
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
            return;
        }
        
        // Guardar la configuración actual de files.exclude
        const config = vscode.workspace.getConfiguration('files');
        originalExcludeSettings = config.get('exclude') || {};
        
        // Obtener todos los archivos del workspace
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders) {
            return;
        }
        
        // Crear nuevo objeto de exclusión
        const newExclude: any = { ...originalExcludeSettings };
        
        // Para cada workspace folder, encontrar todos los archivos
        for (const folder of workspaceFolders) {
            const allFiles = await vscode.workspace.findFiles(
                new vscode.RelativePattern(folder, '**/*'),
                '**/node_modules/**'
            );
            
            console.log(`[GitFilter] Total files in workspace: ${allFiles.length}`);
            
            // Ocultar todos los archivos que NO están modificados
            for (const file of allFiles) {
                const filePath = file.fsPath;
                
                // Si el archivo NO está en la lista de modificados, ocultarlo
                if (!modifiedFiles.has(filePath)) {
                    // Obtener la ruta relativa al workspace
                    const relativePath = vscode.workspace.asRelativePath(file, false);
                    
                    // Agregar patrón de exclusión
                    newExclude[relativePath] = true;
                }
            }
        }
        
        // Aplicar la nueva configuración
        await config.update('exclude', newExclude, vscode.ConfigurationTarget.Workspace);
        
        isFilterActive = true;
        vscode.window.showInformationMessage(
            `✅ Filter active: Showing ${modifiedFiles.size} modified files. Use "Git Filter: Show All Files" to restore.`
        );
        
    } catch (error) {
        console.error('[GitFilter] Error:', error);
        vscode.window.showErrorMessage(`Error filtering files: ${error}`);
    }
}

async function showAllFiles() {
    console.log('[GitFilter] Restoring all files...');
    
    try {
        const config = vscode.workspace.getConfiguration('files');
        
        // Restaurar la configuración original
        await config.update('exclude', originalExcludeSettings, vscode.ConfigurationTarget.Workspace);
        
        isFilterActive = false;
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
