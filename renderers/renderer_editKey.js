// Renderer for editKey.html: handles loading key info, updating expiry, trust, and subkey actions
window.addEventListener('DOMContentLoaded', async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const keyId = urlParams.get('keyId');
    if (!keyId) {
        document.getElementById('keyInfo').textContent = 'No key selected.';
        return;
    }

    // Load key info
    const key = await window.gpgAPI.getKeyDetails(keyId);
    renderKeyInfo(key);
    renderSubkeys(key.fingerprint, key.subkeys);
    setExpiryField(key.expires);
    setTrustField(key.trustId);

    // Update expiry
	document.getElementById("updateExpiryBtn").addEventListener("click", async () => {
        const newExpiry = document.getElementById('expiryDate').value;
        const result = await window.gpgAPI.updateKeyExpiry(key.fingerprint, newExpiry);

		if(!result?.success) {
			showAlert(result.error, "error");
		} else {
			showAlert("Key expiry updated successfully.", "success");
		}
    });

    // Update trust
    document.getElementById('updateTrustBtn').addEventListener("click", async () => {
        const trust = document.getElementById('trustLevel').value;
        const result = await window.gpgAPI.setKeyTrust(key.fingerprint, trust);

		if(!result?.success) {
			showAlert(result.error, "error");
		} else {
			showAlert("Key trust level updated successfully.", "success");
		}
    });

    // Add subkey
    document.getElementById('addSubkeyBtn').addEventListener("click", async () => {
        const result = await window.gpgAPI.addSubkey(keyId);
        if(!result?.success) {
			showAlert(result.error, "error");
		} else {
			showAlert("Subkey added successfully.", "success");
		}
    });
});

function renderKeyInfo(key) {
	const userId = key.userids?.[0] || '';

    document.getElementById('keyInfo').innerHTML = `
        <b>User ID:</b> ${userId}<br>
        <b>Fingerprint:</b> ${key.fingerprint}<br>
        <b>Created:</b> ${new Date(key.created * 1000).toLocaleDateString()}<br>
        <b>Expires:</b> ${key.expires ? new Date(key.expires * 1000).toLocaleDateString() : 'Never'}<br>
    `;
}

function setExpiryField(expires) {
    if (expires) {
        const d = new Date(expires * 1000);
        document.getElementById('expiryDate').value = d.toISOString().split('T')[0];
    }
}

function setTrustField(trustId) {
    if (trustId) {
        document.getElementById('trustLevel').value = trustId;
    }
}

function renderSubkeys(primaryFingerprint, subkeys) {
    const tbody = document.getElementById('subkeyTable').querySelector('tbody');
    tbody.innerHTML = '';

	if(!subkeys || subkeys.length === 0) {
		const tr = document.createElement('tr');
		tr.innerHTML = `<td colspan="4">No subkeys available</td>`;
		tbody.appendChild(tr);
		return;
	}

    subkeys.forEach(subkey => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${subkey.id}</td>
            <td>${new Date(subkey.created * 1000).toLocaleDateString()}</td>
            <td>${subkey.expires ? new Date(subkey.expires * 1000).toLocaleDateString() : 'Never'}</td>
            <td>
                <button class="btn btn-primary btn-sm change-expiry" data-subkey-fingerprint="${subkey.fingerprint}">Change Expiry</button>
                <button class="btn btn-danger btn-sm revoke-subkey" data-subkey-fingerprint="${subkey.fingerprint}">Revoke</button>
                <button class="btn btn-danger btn-sm delete-subkey" data-subkey-fingerprint="${subkey.fingerprint}">Delete</button>
            </td>
        `;
        tbody.appendChild(tr);
    });

    // Attach event listeners for subkey actions
        // Create modal for expiry input if not present
        if (!document.getElementById('expiryModal')) {
                const modalHtml = `
                <div class="modal fade" id="expiryModal" tabindex="-1" aria-labelledby="expiryModalLabel" aria-hidden="true">
                    <div class="modal-dialog">
                        <div class="modal-content">
                            <div class="modal-header">
                                <h5 class="modal-title" id="expiryModalLabel">Change Subkey Expiry</h5>
                                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                            </div>
                            <div class="modal-body">
                                <label for="expiryDateInput" class="form-label">Expiry Date:</label>
                                <input type="date" class="form-control mb-2" id="expiryDateInput" value="2025-04-04">
                                <div class="form-check">
                                    <input class="form-check-input" type="checkbox" value="" id="neverExpiresCheck">
                                    <label class="form-check-label" for="neverExpiresCheck">Never Expires</label>
                                </div>
                            </div>
                            <div class="modal-footer">
                                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
                                <button type="button" class="btn btn-primary" id="expiryModalSave">Save</button>
                            </div>
                        </div>
                    </div>
                </div>`;
                document.body.insertAdjacentHTML('beforeend', modalHtml);
        }

        let currentSubkeyFingerprint = null;
        const expiryModal = new bootstrap.Modal(document.getElementById('expiryModal'));
        const expiryDateInput = document.getElementById('expiryDateInput');
        const neverExpiresCheck = document.getElementById('neverExpiresCheck');
        const expirySaveBtn = document.getElementById('expiryModalSave');

        neverExpiresCheck.addEventListener('change', () => {
			expiryDateInput.disabled = neverExpiresCheck.checked;
        });

        tbody.querySelectorAll('.change-expiry').forEach(btn => {
            btn.addEventListener('click', (e) => {
                currentSubkeyFingerprint = e.currentTarget.dataset.subkeyFingerprint;
                // Find the subkey object
                const subkey = subkeys.find(sk => sk.fingerprint === currentSubkeyFingerprint);
                if (subkey && subkey.expires) {
                    const d = new Date(subkey.expires * 1000);
                    expiryDateInput.value = d.toISOString().split('T')[0];
                    neverExpiresCheck.checked = false;
                    expiryDateInput.disabled = false;
                } else {
                    expiryDateInput.value = '';
                    neverExpiresCheck.checked = true;
                    expiryDateInput.disabled = true;
                }
                expiryModal.show();
            });
        });

        expirySaveBtn.onclick = async () => {
            let newExpiry = '0';
            if (!neverExpiresCheck.checked) {
                newExpiry = expiryDateInput.value;
            }
            if (newExpiry && currentSubkeyFingerprint) {
                const result = await window.gpgAPI.updateSubkeyExpiry(primaryFingerprint, currentSubkeyFingerprint, newExpiry);
                expiryModal.hide();
                if(!result?.success) {
                    showAlert(result.error, "error");
                } else {
                    showAlert("Subkey expiry updated successfully.", "success");
                    // Refresh key info and subkeys only
                    const key = await window.gpgAPI.getKeyDetails(primaryFingerprint);
                    renderKeyInfo(key);
                    renderSubkeys(primaryFingerprint, key.subkeys);
                }
            }
        };

    tbody.querySelectorAll('.revoke-subkey').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const subkeyFingerprint = e.currentTarget.dataset.subkeyFingerprint;
            if (confirm('Are you sure you want to revoke this subkey?')) {
                const result = await window.gpgAPI.revokeSubkey(subkeyFingerprint);
                if(!result?.success) {
                    showAlert(result.error, "error");
                } else {
                    showAlert("Subkey revoked successfully.", "success");
                    // Refresh key info and subkeys only
                    const key = await window.gpgAPI.getKeyDetails(primaryFingerprint);
                    renderKeyInfo(key);
                    renderSubkeys(primaryFingerprint, key.subkeys);
                }
            }
        });
    });
    tbody.querySelectorAll('.delete-subkey').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const subkeyFingerprint = e.currentTarget.dataset.subkeyFingerprint;
            if (confirm('Are you sure you want to delete this subkey? This cannot be undone.')) {
                const result = await window.gpgAPI.deleteSubkey(subkeyFingerprint);
                if(!result?.success) {
                    showAlert(result.error, "error");
                } else {
                    showAlert("Subkey deleted successfully.", "success");
                    // Refresh key info and subkeys only
                    const key = await window.gpgAPI.getKeyDetails(primaryFingerprint);
                    renderKeyInfo(key);
                    renderSubkeys(primaryFingerprint, key.subkeys);
                }
            }
        });
    });
}
