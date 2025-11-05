import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

class PythonFile extends vscode.TreeItem {
    constructor(
        public readonly resourceUri: vscode.Uri,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState
    ) {
        super(resourceUri, collapsibleState);
        
        this.tooltip = this.resourceUri.fsPath;
        this.description = path.dirname(this.resourceUri.fsPath);
        this.iconPath = new vscode.ThemeIcon('file-code');
        this.contextValue = 'file';
        this.command = {
            command: 'pythonFilesFilter.openFile',
            title: 'Open File',
            arguments: [resourceUri]
        };
    }
}

class PythonFilesProvider implements vscode.TreeDataProvider<PythonFile> {
    private _onDidChangeTreeData: vscode.EventEmitter<PythonFile | undefined | null | void> = new vscode.EventEmitter<PythonFile | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<PythonFile | undefined | null | void> = this._onDidChangeTreeData.event;

    constructor() {
        console.log('[PythonFilesFilter] Provider created');
    }

    refresh(): void {
        console.log('[PythonFilesFilter] Refresh called');
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: PythonFile): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: PythonFile): Promise<PythonFile[]> {
        console.log('[PythonFilesFilter] getChildren called');
        
        if (element) {
            return [];
        }

        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders) {
            console.log('[PythonFilesFilter] No workspace folders');
            vscode.window.showWarningMessage('No workspace folder open');
            return [];
        }

        console.log(`[PythonFilesFilter] Found ${workspaceFolders.length} workspace folders`);
        const pythonFiles: PythonFile[] = [];

        for (const folder of workspaceFolders) {
            console.log(`[PythonFilesFilter] Searching in: ${folder.uri.fsPath}`);
            const files = await this.findPythonFiles(folder.uri.fsPath);
            console.log(`[PythonFilesFilter] Found ${files.length} Python files in ${folder.name}`);
            
            files.forEach(file => {
                pythonFiles.push(new PythonFile(
                    vscode.Uri.file(file),
                    vscode.TreeItemCollapsibleState.None
                ));
            });
        }

        // Ordenar por nombre
        pythonFiles.sort((a, b) => {
            const aName = path.basename(a.resourceUri.fsPath);
            const bName = path.basename(b.resourceUri.fsPath);
            return aName.localeCompare(bName);
        });

        console.log(`[PythonFilesFilter] Returning ${pythonFiles.length} total Python files`);
        
        if (pythonFiles.length === 0) {
            vscode.window.showInformationMessage('No Python files found in workspace');
        } else {
            vscode.window.showInformationMessage(`Found ${pythonFiles.length} Python files!`);
        }

        return pythonFiles;
    }

    private async findPythonFiles(dir: string, fileList: string[] = []): Promise<string[]> {
        const files = fs.readdirSync(dir);

        for (const file of files) {
            const filePath = path.join(dir, file);
            
            // Ignorar node_modules, .git, etc
            if (file === 'node_modules' || file === '.git' || file === '__pycache__' || file.startsWith('.')) {
                continue;
            }

            try {
                const stat = fs.statSync(filePath);
                
                if (stat.isDirectory()) {
                    // Recursivamente buscar en subdirectorios (hasta 5 niveles de profundidad)
                    const depth = filePath.split(path.sep).length - dir.split(path.sep).length;
                    if (depth < 5) {
                        await this.findPythonFiles(filePath, fileList);
                    }
                } else if (file.endsWith('.py')) {
                    fileList.push(filePath);
                }
            } catch (err) {
                console.error(`[PythonFilesFilter] Error reading ${filePath}:`, err);
            }
        }

        return fileList;
    }
}

export function activate(context: vscode.ExtensionContext) {
    console.log('[PythonFilesFilter] Extension activating...');
    
    // Mensaje visible para confirmar que se activó
    vscode.window.showInformationMessage('Python Files Filter is now active!');
    
    const provider = new PythonFilesProvider();
    
    const treeView = vscode.window.createTreeView('pythonFilesFilter', {
        treeDataProvider: provider,
        showCollapseAll: false
    });

    console.log('[PythonFilesFilter] TreeView created');
    context.subscriptions.push(treeView);

    context.subscriptions.push(
        vscode.commands.registerCommand('pythonFilesFilter.refresh', () => {
            console.log('[PythonFilesFilter] Refresh command called');
            vscode.window.showInformationMessage('Refreshing Python files...');
            provider.refresh();
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('pythonFilesFilter.openFile', (uri: vscode.Uri) => {
            console.log(`[PythonFilesFilter] Opening file: ${uri.fsPath}`);
            vscode.window.showTextDocument(uri);
        })
    );
    
    console.log('[PythonFilesFilter] Extension activated successfully');
}

export function deactivate() {
    console.log('[PythonFilesFilter] Extension deactivated');
}
