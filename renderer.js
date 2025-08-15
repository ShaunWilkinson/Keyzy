// Helper to show a Bootstrap alert
function showAlert(message, type = "error") {
	let alertBox = document.getElementById(`${type}Alert`);
	let alertClass = 'alert-danger'
	switch(type) {
		case "success":
			alertClass = 'alert-success';
			break;
		case "info":
			alertClass = 'alert-info';
			break;
		case "error":
			alertClass = 'alert-danger';
			break;
	}

	if (!alertBox) {
		alertBox = document.createElement("div");
		alertBox.id = `${type}Alert`;
		alertBox.className = `alert ${alertClass} alert-dismissible fade show position-fixed top-0 start-50 translate-middle-x mt-3`;
		alertBox.style.zIndex = 2000;
		alertBox.role = "alert";
		alertBox.innerHTML = `
			<span id="${type}AlertMsg"></span>
			<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
		`;
		document.body.appendChild(alertBox);
	}
	
	document.getElementById(`${type}AlertMsg`).textContent = message;
	alertBox.classList.add("show");
	setTimeout(() => {
		if (alertBox) alertBox.classList.remove("show");
	}, 6000);
}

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
				<button class="removeKey btn btn-danger btn-sm" data-key-id="${key.id}" title="Remove the Key">Remove</button>
			</td>
		`;
		manageKeyListBody.appendChild(tableRow);
	});

	// Set up the Export Public Key buttons
	setupManageCopyPublicKey();
	setupManageCopySecretKey();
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

loadPrivateKeys();
loadPublicKeys();
