"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = require("vscode");
const path = require("path");
var Status;
(function (Status) {
    Status[Status["INDEX_MODIFIED"] = 0] = "INDEX_MODIFIED";
    Status[Status["INDEX_ADDED"] = 1] = "INDEX_ADDED";
    Status[Status["INDEX_DELETED"] = 2] = "INDEX_DELETED";
    Status[Status["INDEX_RENAMED"] = 3] = "INDEX_RENAMED";
    Status[Status["INDEX_COPIED"] = 4] = "INDEX_COPIED";
    Status[Status["MODIFIED"] = 5] = "MODIFIED";
    Status[Status["DELETED"] = 6] = "DELETED";
    Status[Status["UNTRACKED"] = 7] = "UNTRACKED";
    Status[Status["IGNORED"] = 8] = "IGNORED";
    Status[Status["ADDED_BY_US"] = 9] = "ADDED_BY_US";
    Status[Status["ADDED_BY_THEM"] = 10] = "ADDED_BY_THEM";
    Status[Status["DELETED_BY_US"] = 11] = "DELETED_BY_US";
    Status[Status["DELETED_BY_THEM"] = 12] = "DELETED_BY_THEM";
    Status[Status["BOTH_ADDED"] = 13] = "BOTH_ADDED";
    Status[Status["BOTH_DELETED"] = 14] = "BOTH_DELETED";
    Status[Status["BOTH_MODIFIED"] = 15] = "BOTH_MODIFIED";
})(Status || (Status = {}));
class GitModifiedFile extends vscode.TreeItem {
    constructor(resourceUri, status, collapsibleState) {
        super(resourceUri, collapsibleState);
        this.resourceUri = resourceUri;
        this.status = status;
        this.collapsibleState = collapsibleState;
        this.tooltip = this.getTooltip();
        this.description = this.getStatusText();
        this.iconPath = this.getIconPath();
        this.contextValue = 'file';
        this.command = {
            command: 'gitModifiedFiles.openFile',
            title: 'Open File',
            arguments: [resourceUri]
        };
    }
    getStatusText() {
        switch (this.status) {
            case Status.MODIFIED: return 'M';
            case Status.INDEX_MODIFIED: return 'M';
            case Status.ADDED_BY_US: return 'A';
            case Status.INDEX_ADDED: return 'A';
            case Status.DELETED: return 'D';
            case Status.INDEX_DELETED: return 'D';
            case Status.UNTRACKED: return 'U';
            case Status.INDEX_RENAMED: return 'R';
            default: return '?';
        }
    }
    getTooltip() {
        return `${this.resourceUri.fsPath} [${this.getStatusText()}]`;
    }
    getIconPath() {
        switch (this.status) {
            case Status.MODIFIED:
            case Status.INDEX_MODIFIED:
                return new vscode.ThemeIcon('diff-modified', new vscode.ThemeColor('gitDecoration.modifiedResourceForeground'));
            case Status.ADDED_BY_US:
            case Status.INDEX_ADDED:
            case Status.UNTRACKED:
                return new vscode.ThemeIcon('diff-added', new vscode.ThemeColor('gitDecoration.addedResourceForeground'));
            case Status.DELETED:
            case Status.INDEX_DELETED:
                return new vscode.ThemeIcon('diff-removed', new vscode.ThemeColor('gitDecoration.deletedResourceForeground'));
            case Status.INDEX_RENAMED:
                return new vscode.ThemeIcon('diff-renamed', new vscode.ThemeColor('gitDecoration.renamedResourceForeground'));
            default:
                return new vscode.ThemeIcon('file');
        }
    }
}
class GitModifiedFilesProvider {
    constructor() {
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
        this.initialize();
    }
    async initialize() {
        try {
            console.log('[GitModifiedFiles] Initializing...');
            const gitExtension = vscode.extensions.getExtension('vscode.git');
            if (!gitExtension) {
                console.error('[GitModifiedFiles] Git extension not found');
                vscode.window.showErrorMessage('Git extension not found');
                return;
            }
            console.log('[GitModifiedFiles] Git extension found, activating...');
            const git = gitExtension.isActive ? gitExtension.exports : await gitExtension.activate();
            if (!git.enabled) {
                console.warn('[GitModifiedFiles] Git extension is not enabled');
                vscode.window.showWarningMessage('Git extension is not enabled');
                return;
            }
            console.log('[GitModifiedFiles] Getting Git API...');
            this.gitAPI = git.getAPI(1);
            console.log(`[GitModifiedFiles] Found ${this.gitAPI.repositories.length} repositories`);
            // Escuchar cambios en los repositorios
            this.gitAPI.repositories.forEach((repo, index) => {
                console.log(`[GitModifiedFiles] Listening to repository ${index}: ${repo.rootUri.fsPath}`);
                repo.onDidRunGitStatus(() => {
                    console.log(`[GitModifiedFiles] Git status changed for repo: ${repo.rootUri.fsPath}`);
                    this.refresh();
                });
            });
            this.gitAPI.onDidOpenRepository(repo => {
                console.log(`[GitModifiedFiles] New repository opened: ${repo.rootUri.fsPath}`);
                repo.onDidRunGitStatus(() => this.refresh());
                this.refresh();
            });
            this.refresh();
            console.log('[GitModifiedFiles] Initialization complete');
        }
        catch (error) {
            console.error('[GitModifiedFiles] Error initializing Git API:', error);
            vscode.window.showErrorMessage(`Failed to initialize Git Modified Files: ${error}`);
        }
    }
    refresh() {
        this._onDidChangeTreeData.fire();
    }
    getTreeItem(element) {
        return element;
    }
    async getChildren(element) {
        console.log('[GitModifiedFiles] getChildren called');
        if (element) {
            console.log('[GitModifiedFiles] Element provided, returning empty array');
            return [];
        }
        if (!this.gitAPI) {
            console.log('[GitModifiedFiles] Git API not initialized yet');
            vscode.window.showWarningMessage('Git API not initialized. Make sure you are in a Git repository.');
            return [];
        }
        console.log(`[GitModifiedFiles] Processing ${this.gitAPI.repositories.length} repositories`);
        if (this.gitAPI.repositories.length === 0) {
            vscode.window.showWarningMessage('No Git repositories found in workspace.');
            return [];
        }
        const allChanges = [];
        for (const repo of this.gitAPI.repositories) {
            console.log(`[GitModifiedFiles] Checking repo: ${repo.rootUri.fsPath}`);
            const workspaceFolder = vscode.workspace.getWorkspaceFolder(repo.rootUri);
            // Obtener todos los cambios (staged y unstaged)
            const changes = [
                ...repo.state.workingTreeChanges,
                ...repo.state.indexChanges
            ];
            console.log(`[GitModifiedFiles] Found ${changes.length} changes in repo`);
            console.log(`[GitModifiedFiles] Working tree changes: ${repo.state.workingTreeChanges.length}`);
            console.log(`[GitModifiedFiles] Index changes: ${repo.state.indexChanges.length}`);
            // Crear una lista única de archivos modificados
            const uniqueFiles = new Map();
            changes.forEach(change => {
                const key = change.uri.fsPath;
                if (!uniqueFiles.has(key)) {
                    uniqueFiles.set(key, change);
                }
            });
            console.log(`[GitModifiedFiles] Unique files: ${uniqueFiles.size}`);
            uniqueFiles.forEach((change) => {
                console.log(`[GitModifiedFiles] Adding file: ${change.uri.fsPath} (status: ${change.status})`);
                allChanges.push(new GitModifiedFile(change.uri, change.status, vscode.TreeItemCollapsibleState.None));
            });
        }
        // Ordenar por nombre de archivo
        allChanges.sort((a, b) => {
            const aName = path.basename(a.resourceUri.fsPath);
            const bName = path.basename(b.resourceUri.fsPath);
            return aName.localeCompare(bName);
        });
        console.log(`[GitModifiedFiles] Returning ${allChanges.length} total modified files`);
        if (allChanges.length === 0) {
            vscode.window.showInformationMessage('No modified files found in Git repositories.');
        }
        return allChanges;
    }
}
function activate(context) {
    console.log('[GitModifiedFiles] Extension activating...');
    // Mensaje visible para el usuario
    vscode.window.showInformationMessage('Git Modified Files extension is now active!');
    const provider = new GitModifiedFilesProvider();
    const treeView = vscode.window.createTreeView('gitModifiedFiles', {
        treeDataProvider: provider,
        showCollapseAll: false
    });
    console.log('[GitModifiedFiles] TreeView created');
    context.subscriptions.push(treeView);
    context.subscriptions.push(vscode.commands.registerCommand('gitModifiedFiles.refresh', () => {
        console.log('[GitModifiedFiles] Refresh command called');
        vscode.window.showInformationMessage('Refreshing Git Modified Files...');
        provider.refresh();
    }));
    context.subscriptions.push(vscode.commands.registerCommand('gitModifiedFiles.openFile', (uri) => {
        console.log(`[GitModifiedFiles] Opening file: ${uri.fsPath}`);
        vscode.window.showTextDocument(uri);
    }));
    console.log('[GitModifiedFiles] Extension activated successfully');
}
function deactivate() { }
//# sourceMappingURL=extension-git-backup.js.map