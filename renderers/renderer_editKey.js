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
    renderSubkeys(key.subkeys);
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

function renderSubkeys(subkeys) {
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
                <button class="btn btn-primary btn-sm" onclick="window.gpgAPI.updateSubkeyExpiry('${subkey.id}')">Change Expiry</button>
                <button class="btn btn-danger btn-sm" onclick="window.gpgAPI.revokeSubkey('${subkey.id}')">Revoke</button>
                <button class="btn btn-danger btn-sm" onclick="window.gpgAPI.deleteSubkey('${subkey.id}')">Delete</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}
