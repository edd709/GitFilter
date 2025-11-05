"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = require("vscode");
const path = require("path");
const fs = require("fs");
class PythonFile extends vscode.TreeItem {
    constructor(resourceUri, collapsibleState) {
        super(resourceUri, collapsibleState);
        this.resourceUri = resourceUri;
        this.collapsibleState = collapsibleState;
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
class PythonFilesProvider {
    constructor() {
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
        console.log('[PythonFilesFilter] Provider created');
    }
    refresh() {
        console.log('[PythonFilesFilter] Refresh called');
        this._onDidChangeTreeData.fire();
    }
    getTreeItem(element) {
        return element;
    }
    async getChildren(element) {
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
        const pythonFiles = [];
        for (const folder of workspaceFolders) {
            console.log(`[PythonFilesFilter] Searching in: ${folder.uri.fsPath}`);
            const files = await this.findPythonFiles(folder.uri.fsPath);
            console.log(`[PythonFilesFilter] Found ${files.length} Python files in ${folder.name}`);
            files.forEach(file => {
                pythonFiles.push(new PythonFile(vscode.Uri.file(file), vscode.TreeItemCollapsibleState.None));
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
        }
        else {
            vscode.window.showInformationMessage(`Found ${pythonFiles.length} Python files!`);
        }
        return pythonFiles;
    }
    async findPythonFiles(dir, fileList = []) {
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
                }
                else if (file.endsWith('.py')) {
                    fileList.push(filePath);
                }
            }
            catch (err) {
                console.error(`[PythonFilesFilter] Error reading ${filePath}:`, err);
            }
        }
        return fileList;
    }
}
function activate(context) {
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
    context.subscriptions.push(vscode.commands.registerCommand('pythonFilesFilter.refresh', () => {
        console.log('[PythonFilesFilter] Refresh command called');
        vscode.window.showInformationMessage('Refreshing Python files...');
        provider.refresh();
    }));
    context.subscriptions.push(vscode.commands.registerCommand('pythonFilesFilter.openFile', (uri) => {
        console.log(`[PythonFilesFilter] Opening file: ${uri.fsPath}`);
        vscode.window.showTextDocument(uri);
    }));
    console.log('[PythonFilesFilter] Extension activated successfully');
}
function deactivate() {
    console.log('[PythonFilesFilter] Extension deactivated');
}
//# sourceMappingURL=extension-python-backup.js.map