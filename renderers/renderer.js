

// Handle Encryption
document.getElementById("encryptBtn").addEventListener("click", async () => {
	const privateKey = document.getElementById("privateKey").value;
	const recipient = document.getElementById("recipient").value;
	const plaintext = document.getElementById("plaintext").value;
	const trustKey = document.getElementById("trustKey").checked;

	if(privateKey === "") {
		showAlert("Please select a private key.", "error");
		return;
	}

	if(recipient === "") {
		showAlert("Please select a recipient.", "error");
		return;
	}

	try {
		const result = await window.gpgAPI.encryptMessage(privateKey, recipient, trustKey, plaintext);
		if (result && result.success) {
			document.getElementById("ciphertext").value = result.data;
		} else {
			showAlert("Encryption failed: " + (result && result.error ? result.error : "Unknown error"), "error");
		}
	} catch (err) {
		showAlert("Encryption failed: " + (err.message || err), "error");
	}
});

function setupManageCopyPublicKey() {
	document.querySelectorAll(".copyPublicKey").forEach(button => {
		button.addEventListener("click", async (event) => {
			const keyId = event.currentTarget.dataset.keyId;

			try {
				const textExport = await window.gpgAPI.retrievePublicKey(keyId);
				navigator.clipboard.writeText(textExport);

				showAlert("Public key copied to clipboard.", "success");
			} catch (err) {
				showAlert("Failed to copy public key: " + (err.message || err), "error");
			}
		});
	});
}

function setupManageCopySecretKey() {
       document.querySelectorAll(".copySecretKey").forEach(button => {
	       button.addEventListener("click", async (event) => {
		       const keyId = event.currentTarget.dataset.keyId;
		       try {
			       const textExport = await window.gpgAPI.retrieveSecretKey(keyId);
			       navigator.clipboard.writeText(textExport);
			       showAlert("Secret key copied to clipboard.", "success");
		       } catch (err) {
			       showAlert("Failed to copy secret key: " + (err.message || err), "error");
		       }
	       });
       });
}

function setupManageEditKey() {
       document.querySelectorAll(".editSecretKey").forEach(button => {
	       button.addEventListener("click", async (event) => {
		       const keyId = event.currentTarget.dataset.keyId;
		       await window.gpgAPI.openEditKeyWindow(keyId);
	       });
       });
}

function setupManageRemoveKey() {
	document.querySelectorAll(".removeKey").forEach(button => {
		button.addEventListener("click", async (event) => {
			const fingerprint = event.currentTarget.dataset.fingerprint || event.currentTarget.dataset.keyId;
			const userId = event.currentTarget.dataset.userId;

			const confirmed = confirm(`Are you sure you want to remove the key: ${userId}? This action cannot be undone.`);
			if (!confirmed) return;

			try {
				const result = await window.gpgAPI.removeKey(fingerprint);
				if (!result || !result.success) {
					throw new Error(result && result.error ? result.error : "Key removal failed.");
				}

				showAlert(`Key ${userId} removed successfully.`, "success");
				await refreshKeyViews();
			} catch (err) {
				showAlert("Failed to remove key: " + (err.message || err), "error");
			}
		});
	});
}

// Handle decryption
document.getElementById("decryptBtn").addEventListener("click", async () => {
	const ciphertext = document.getElementById("encryptedInput").value;

	try {
		const result = await window.gpgAPI.decryptMessage(ciphertext);
		if (result && result.success) {
			document.getElementById("decryptedOutput").value = result.data;
		} else if (result && result.error && (result.error.includes("pinentry") || result.error.includes("passphrase"))) {
			const passphrase = prompt("Enter your GPG key passphrase:");
			if (passphrase) {
				try {
					const retryResult = await window.gpgAPI.decryptMessage(ciphertext, passphrase);
					if (retryResult && retryResult.success) {
						document.getElementById("decryptedOutput").value = retryResult.data;
						return;
					} else {
						showAlert("Decryption failed: " + (retryResult && retryResult.error ? retryResult.error : "Unknown error"), "error");
						return;
					}
				} catch (err2) {
					showAlert("Decryption failed: " + (err2.message || err2), "error");
					return;
				}
			}
		} else {
			showAlert("Decryption failed: " + (result && result.error ? result.error : "Unknown error"), "error");
		}
	} catch (err) {
		showAlert("Decryption failed: " + (err.message || err), "error");
	}
});

function clearKeyViews() {
	const privateKeySelect = document.getElementById("privateKey");
	const recipientSelect = document.getElementById("recipient");
	const privateKeyListBody = document.getElementById("privateKeyList").querySelector("tbody");

	privateKeySelect.innerHTML = '<option value="">Select a private key</option>';
	recipientSelect.innerHTML = '<option value="">Select a recipient</option>';
	privateKeyListBody.innerHTML = "";
}

async function loadPrivateKeys() {
       const keys = await window.gpgAPI.listPrivateKeys();
       const select = document.getElementById("privateKey");

       keys.forEach(key => {
	       // Create Encrypt Message selector
	       const option = document.createElement("option");
	       option.value = key.id;
	       option.textContent = `${key.userids[0]} - (${key.fingerprint})`;
	       select.appendChild(option);

	       const expires = key.expires ? new Date(key.expires * 1000).toLocaleDateString() : "Never";

	       // Create Manage Keys List
	       const manageKeyListBody = document.getElementById("privateKeyList").querySelector("tbody");
	       const tableRow = document.createElement("tr");
	       const userIdTd = document.createElement("td");
	       userIdTd.innerText = key.userids[0];
	       tableRow.innerHTML = `
		       ${userIdTd.outerHTML}
		       <td>${new Date(key.created*1000).toLocaleDateString()}</td>
		       <td>${expires}</td>
		       <td>
			       <button class="copyPublicKey btn btn-success btn-sm" data-key-id="${key.id}" title="Copy the Public Key">Public</button>
			       <button class="editSecretKey btn btn-success btn-sm me-2" data-key-id="${key.id}" title="Edit the Secret Key">Edit</button>
			       <button class="copySecretKey btn btn-danger btn-sm" data-key-id="${key.id}" title="Copy the Secret Key">Secret</button>
			       <button class="removeKey btn btn-danger btn-sm" data-key-id="${key.id}" data-fingerprint="${key.fingerprint}" data-user-id="${key.userids[0]}" title="Remove the Key">Remove</button>
		       </td>
	       `;
	       manageKeyListBody.appendChild(tableRow);
       });

       // Set up the Export Public Key buttons
       setupManageCopyPublicKey();
       setupManageCopySecretKey();
       setupManageEditKey();
       setupManageRemoveKey();
}

async function loadPublicKeys() {
	const keys = await window.gpgAPI.listPublicKeys();
	const select = document.getElementById("recipient");

	keys.forEach(key => {
		// Create Encrypt Message selector
		const option = document.createElement("option");
		option.value = key.id;
		option.textContent = `${key.userids[0]} - (${key.fingerprint})`;
		select.appendChild(option);
	});
}

async function refreshKeyViews() {
	clearKeyViews();
	try {
		await Promise.all([loadPrivateKeys(), loadPublicKeys()]);
	} catch (err) {
		showAlert("Failed to refresh keys: " + (err.message || err), "error");
	}
}

function setupCreateKeyModal() {
	const openButton = document.getElementById("addPrivateKeyBtn");
	const modalElement = document.getElementById("createKeyModal");
	const modeImport = document.getElementById("createKeyModeImport");
	const modePersonal = document.getElementById("createKeyModePersonal");
	const importSection = document.getElementById("importKeySection");
	const personalSection = document.getElementById("personalKeySection");
	const submitButton = document.getElementById("createKeySubmitBtn");

	const modal = new bootstrap.Modal(modalElement);

	const toggleModeSections = () => {
		if (modeImport.checked) {
			importSection.classList.remove("d-none");
			personalSection.classList.add("d-none");
		} else {
			importSection.classList.add("d-none");
			personalSection.classList.remove("d-none");
		}
	};

	openButton.addEventListener("click", () => {
		modal.show();
	});

	modeImport.addEventListener("change", toggleModeSections);
	modePersonal.addEventListener("change", toggleModeSections);

	submitButton.addEventListener("click", async () => {
		submitButton.disabled = true;

		try {
			if (modeImport.checked) {
				const publicKeyArmored = document.getElementById("importPublicKeyText").value;
				const importResult = await window.gpgAPI.importPublicKey(publicKeyArmored);

				if (!importResult || !importResult.success) {
					throw new Error(importResult && importResult.error ? importResult.error : "Import failed.");
				}

				showAlert("Public key imported successfully.", "success");
			} else {
				const name = document.getElementById("personalKeyName").value.trim();
				const email = document.getElementById("personalKeyEmail").value.trim();
				const passphrase = document.getElementById("personalKeyPassphrase").value;
				const expiry = document.getElementById("personalKeyExpiry").value.trim();

				if (!name || !email) {
					throw new Error("Name and email are required to create a personal key.");
				}

				const createResult = await window.gpgAPI.createPersonalKey(name, email, passphrase, expiry || "1y");
				if (!createResult || !createResult.success) {
					throw new Error(createResult && createResult.error ? createResult.error : "Key creation failed.");
				}

				showAlert("Personal key created successfully.", "success");
			}

			document.getElementById("createKeyForm").reset();
			modeImport.checked = true;
			toggleModeSections();
			modal.hide();
			await refreshKeyViews();
		} catch (err) {
			showAlert("Create key failed: " + (err.message || err), "error");
		} finally {
			submitButton.disabled = false;
		}
	});

	toggleModeSections();
}

setupCreateKeyModal();
refreshKeyViews();
