const { contextBridge, ipcRenderer } = require("electron");

// Do not expose Electron APIs to untrusted web content
// https://www.electronjs.org/docs/latest/tutorial/security#20-do-not-expose-electron-apis-to-untrusted-web-content
contextBridge.exposeInMainWorld("gpgAPI", {
	encryptMessage: (privateKeyId, recipient, trustKey, plaintext) =>
		ipcRenderer.invoke("encrypt-message", { privateKeyId, recipient, trustKey, plaintext }),
	decryptMessage: (ciphertext) =>
		ipcRenderer.invoke("decrypt-message", { ciphertext }),
	listPublicKeys: () =>
		ipcRenderer.invoke("list-public-keys"),
	listPrivateKeys: () =>
		ipcRenderer.invoke("list-private-keys"),
	retrievePublicKey: (keyId) =>
		ipcRenderer.invoke("retrieve-public-key", { keyId }),
	retrieveSecretKey: (keyId) =>
		ipcRenderer.invoke("retrieve-secret-key", { keyId }),
});
