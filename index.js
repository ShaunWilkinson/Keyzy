const { app, BrowserWindow, ipcMain, shell } = require("electron/main");
const path = require("path");
const {encryptMessage, decryptMessage, listGpgKeys, retrievePublicKey, retrieveSecretKey, importPublicKey, createPersonalKey, removeKey, getKeyDetails, updateKeyExpiry, setKeyTrust, addSubkey, updateSubkeyExpiry, revokeSubkey, deleteSubkey} = require("./gpg");

// Creates the main browser window
function createWindow() {
       const win = new BrowserWindow({
	       width: 900,
	       height: 700,
	       resizable: false,
	       autoHideMenuBar: true,
	       webPreferences: {
		       preload: path.join(__dirname, "preload.js")
	       },
	       nodeIntegration: false,
       });
       // Load the default index page for the app
       win.loadFile(path.join(__dirname, "views", "index.html"));
}

// Create a window for editing a key
function createEditKeyWindow(keyId) {
       const editWin = new BrowserWindow({
	       width: 600,
	       height: 700,
	       resizable: false,
	       autoHideMenuBar: true,
	       parent: BrowserWindow.getAllWindows()[0],
	       modal: true,
	       webPreferences: {
		       preload: path.join(__dirname, "preload.js"),
	       },
	       nodeIntegration: false,
       });
       editWin.loadFile(path.join(__dirname, "views", "editKey.html"), { query: { keyId } });
}
// IPC to open the edit key window
ipcMain.handle("open-edit-key-window", (event, keyId) => {
	if (!validateSender(event.senderFrame)) return;
	createEditKeyWindow(keyId);
});

ipcMain.handle("encrypt-message", async (event, { privateKeyId, plaintext, recipient, trustKey }) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		const encrypted = await encryptMessage(privateKeyId, recipient, trustKey, plaintext);
		return { success: true, data: encrypted };
	} catch (error) {
		console.error("Error encrypting message:", error.message);
		return { success: false, error: error.message || String(error) };
	}
});

ipcMain.handle("decrypt-message", async (event, { ciphertext, passphrase }) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		const decrypted = await decryptMessage(ciphertext, passphrase);
		return { success: true, data: decrypted };
	} catch (error) {
		console.error("Error decrypting message:", error.message);
		return { success: false, error: error.message || String(error) };
	}
});

ipcMain.handle("list-public-keys", async (event) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	const keys = await listGpgKeys(true);
	return keys;
});

ipcMain.handle("list-private-keys", async (event) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	const keys = await listGpgKeys(false);
	return keys;
});

ipcMain.handle("retrieve-public-key", async (event, { keyId }) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	const publicKey = await retrievePublicKey(keyId);
	return publicKey;
});

ipcMain.handle("retrieve-secret-key", async (event, { keyId }) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	const secretKey = await retrieveSecretKey(keyId);
	return secretKey;
});

ipcMain.handle("import-public-key", async (event, { publicKeyArmored }) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		await importPublicKey(publicKeyArmored);
		return { success: true };
	} catch (error) {
		return { success: false, error: error.message || String(error) };
	}
});

ipcMain.handle("create-personal-key", async (event, { name, email, passphrase, expiry }) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		await createPersonalKey(name, email, passphrase, expiry);
		return { success: true };
	} catch (error) {
		return { success: false, error: error.message || String(error) };
	}
});

ipcMain.handle("remove-key", async (event, { keyId }) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		await removeKey(keyId);
		return { success: true };
	} catch (error) {
		return { success: false, error: error.message || String(error) };
	}
});

// IPC: Get key details for edit window
ipcMain.handle("get-key-details", async (event, keyId) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		const key = await getKeyDetails(keyId);
		if (!key) return { error: 'Key not found' };
		return key;
	} catch (e) {
		return { error: e.message };
	}
});

ipcMain.handle("update-key-expiry", async (event, { fingerprint, newExpiry }) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		await updateKeyExpiry(fingerprint, newExpiry);
		return { success: true };
	} catch (e) {
		return { success: false, error: e.message };
	}
});

ipcMain.handle("set-key-trust", async (event, { fingerprint, trustId }) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		await setKeyTrust(fingerprint, trustId);
		return { success: true };
	} catch (e) {
		return { success: false, error: e.message };
	}
});

ipcMain.handle("add-subkey", async (event, payload) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		const keyId = typeof payload === "string" ? payload : payload?.keyId;
		const options = typeof payload === "string" ? {} : (payload?.options || {});
		await addSubkey(keyId, options);
		return { success: true };
	} catch (e) {
		return { success: false, error: e.message };
	}
});

ipcMain.handle("update-subkey-expiry", async (event, { primaryFingerprint, subkeyFingerprint, newExpiry }) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		const expiryValue = String(newExpiry).trim() === "0"
			? "0"
			: new Date(newExpiry).toISOString().split('T')[0];
		await updateSubkeyExpiry(primaryFingerprint, subkeyFingerprint, expiryValue);
		return { success: true };
	} catch (e) {
		return { success: false, error: e.message };
	}
});

ipcMain.handle("revoke-subkey", async (event, subkeyId) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		await revokeSubkey(subkeyId);
		return { success: true };
	} catch (e) {
		return { success: false, error: e.message };
	}
});

ipcMain.handle("delete-subkey", async (event, subkeyId) => {
	if(!validateSender(event.senderFrame)) { return { success: false, error: 'Invalid sender' }; }

	try {
		await deleteSubkey(subkeyId);
		return { success: true };
	} catch (e) {
		return { success: false, error: e.message };
	}
});

// Called when Electron has finished initialization
app.whenReady().then(() => {
	createWindow();

	app.on('activate', () => {
		if (BrowserWindow.getAllWindows().length === 0) {
			createWindow()
		}
  	})
});

// Quits the app when all windows are closed, except on macOS where it's common to keep apps open in the menu bar until explicitly quit
app.on("window-all-closed", () => {
  	if (process.platform !== "darwin") {
		app.quit();
	}
});


// Validate the sender of all IPC messages
// https://www.electronjs.org/docs/latest/tutorial/security#17-validate-the-sender-of-all-ipc-messages
function validateSender(senderFrame) {
	const validSenders = [
		`file://${__dirname}/views/index.html`,
		`file://${__dirname}/views/editKey.html`
	];

	// Contains the senderFrame URL without any params
	const sanitizedFrameUrl = senderFrame.url.split('?')[0];

	// Only allow messages from the app's main window
	return validSenders.includes(sanitizedFrameUrl);
}

app.on("web-contents-created", (event, contents) => {
	// https://www.electronjs.org/docs/latest/tutorial/security#13-disable-or-limit-navigation
	// Block navigating to sites/pages etc from within the app 
	contents.on("will-navigate", (event, navigationUrl) => {
		const parseUrl = new URL(navigationUrl);

		// Allow refreshes and local files
		if(parseUrl.origin === "null" || parseUrl.origin === `file://${__dirname}`) {
			return; // Allow
		}

		// Block navigation to external URLs
		event.preventDefault();
		console.warn("Navigation to external URL blocked:", navigationUrl);
	});

	// https://www.electronjs.org/docs/latest/tutorial/security#14-disable-or-limit-creation-of-new-windows
	// Block opening new windows
	contents.setWindowOpenHandler(({url}) => {
		console.warn("Opening new windows is blocked:", url);
		return { action: 'deny' }
	});
});
