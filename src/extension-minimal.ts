import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {
    console.log('========================================');
    console.log('[TEST] EXTENSION IS ACTIVATING NOW!!!');
    console.log('[TEST] Current time:', new Date().toISOString());
    console.log('========================================');
    
    // Mostrar popup inmediatamente
    vscode.window.showInformationMessage('🚀 TEST EXTENSION LOADED!!! If you see this, the extension works!');
    
    // Registrar un comando simple
    const disposable = vscode.commands.registerCommand('test.helloWorld', () => {
        vscode.window.showInformationMessage('Hello World from test extension!');
    });
    
    context.subscriptions.push(disposable);
    
    console.log('[TEST] Extension activated successfully');
    console.log('========================================');
}

export function deactivate() {
    console.log('[TEST] Extension deactivated');
}
