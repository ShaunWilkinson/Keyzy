let activeKeyId = null;
let activeKeyFingerprint = null;
let currentSubkeyFingerprint = null;
let addSubkeyModal = null;
let expiryModal = null;

window.addEventListener('DOMContentLoaded', async () => {
    const urlParams = new URLSearchParams(window.location.search);
    activeKeyId = urlParams.get('keyId');

    if (!activeKeyId) {
        document.getElementById('keyInfo').textContent = 'No key selected.';
        return;
    }

    addSubkeyModal = new bootstrap.Modal(document.getElementById('addSubkeyModal'));
    expiryModal = new bootstrap.Modal(document.getElementById('expiryModal'));

    setupGlobalHandlers();
    await refreshKeyDetails();
});

function setupGlobalHandlers() {
    document.getElementById('updateExpiryBtn').addEventListener('click', updatePrimaryKeyExpiry);
    document.getElementById('updateTrustBtn').addEventListener('click', updatePrimaryKeyTrust);

    document.getElementById('addSubkeyUsage').addEventListener('change', syncAddSubkeyAlgorithmWithUsage);

    document.getElementById('addSubkeyBtn').addEventListener('click', () => {
        document.getElementById('addSubkeyUsage').value = 'encrypt';
        document.getElementById('addSubkeyAlgo').value = 'rsa3072';
        document.getElementById('addSubkeyExpiry').value = '1y';
        syncAddSubkeyAlgorithmWithUsage();
        addSubkeyModal.show();
    });

    document.getElementById('addSubkeySaveBtn').addEventListener('click', addNewSubkey);
    document.getElementById('expiryModalSave').addEventListener('click', saveSubkeyExpiry);
    document.getElementById('neverExpiresCheck').addEventListener('change', (event) => {
        document.getElementById('expiryDateInput').disabled = event.currentTarget.checked;
    });
}

function syncAddSubkeyAlgorithmWithUsage() {
    const usage = document.getElementById('addSubkeyUsage').value;
    const algoSelect = document.getElementById('addSubkeyAlgo');

    if (usage === 'encrypt' && algoSelect.value === 'ed25519') {
        algoSelect.value = 'cv25519';
        return;
    }

    if ((usage === 'sign' || usage === 'auth') && algoSelect.value === 'cv25519') {
        algoSelect.value = 'ed25519';
    }
}

async function refreshKeyDetails() {
    const key = await window.gpgAPI.getKeyDetails(activeKeyId);
    if (!key || key.error) {
        showAlert(key && key.error ? key.error : 'Failed to load key details.', 'error');
        return;
    }

    activeKeyFingerprint = key.fingerprint;
    renderKeyInfo(key);
    renderSubkeys(key.subkeys || []);
    setExpiryField(key.expires);
    setTrustField(key.trustId);
}

async function updatePrimaryKeyExpiry() {
    const newExpiry = document.getElementById('expiryDate').value;
    const result = await window.gpgAPI.updateKeyExpiry(activeKeyFingerprint, newExpiry);

    if (!result?.success) {
        showAlert(result?.error || 'Failed to update key expiry.', 'error');
        return;
    }

    showAlert('Key expiry updated successfully.', 'success');
    await refreshKeyDetails();
}

async function updatePrimaryKeyTrust() {
    const trust = document.getElementById('trustLevel').value;
    const result = await window.gpgAPI.setKeyTrust(activeKeyFingerprint, trust);

    if (!result?.success) {
        showAlert(result?.error || 'Failed to update trust level.', 'error');
        return;
    }

    showAlert('Key trust level updated successfully.', 'success');
}

async function addNewSubkey() {
    const usage = document.getElementById('addSubkeyUsage').value;
    const algo = document.getElementById('addSubkeyAlgo').value;
    const expiry = document.getElementById('addSubkeyExpiry').value.trim() || '1y';

    const result = await window.gpgAPI.addSubkey(activeKeyFingerprint, { usage, algo, expiry });
    if (!result?.success) {
        showAlert(result?.error || 'Failed to add subkey.', 'error');
        return;
    }

    addSubkeyModal.hide();
    showAlert('Subkey added successfully.', 'success');
    await refreshKeyDetails();
}

function openSubkeyExpiryModal(subkey) {
    currentSubkeyFingerprint = subkey.fingerprint;
    const expiryDateInput = document.getElementById('expiryDateInput');
    const neverExpiresCheck = document.getElementById('neverExpiresCheck');

    if (subkey.expires) {
        const date = new Date(subkey.expires * 1000);
        expiryDateInput.value = date.toISOString().split('T')[0];
        neverExpiresCheck.checked = false;
        expiryDateInput.disabled = false;
    } else {
        expiryDateInput.value = '';
        neverExpiresCheck.checked = true;
        expiryDateInput.disabled = true;
    }

    expiryModal.show();
}

async function saveSubkeyExpiry() {
    if (!currentSubkeyFingerprint) {
        showAlert('No subkey selected.', 'error');
        return;
    }

    const neverExpires = document.getElementById('neverExpiresCheck').checked;
    const expiryDateValue = document.getElementById('expiryDateInput').value;
    const newExpiry = neverExpires ? '0' : expiryDateValue;

    if (!newExpiry) {
        showAlert('Please choose an expiry date or select never expires.', 'error');
        return;
    }

    const result = await window.gpgAPI.updateSubkeyExpiry(activeKeyFingerprint, currentSubkeyFingerprint, newExpiry);
    if (!result?.success) {
        showAlert(result?.error || 'Failed to update subkey expiry.', 'error');
        return;
    }

    expiryModal.hide();
    showAlert('Subkey expiry updated successfully.', 'success');
    await refreshKeyDetails();
}

async function handleRevokeSubkey(subkeyFingerprint) {
    if (!confirm('Are you sure you want to revoke this subkey?')) return;

    const result = await window.gpgAPI.revokeSubkey(subkeyFingerprint);
    if (!result?.success) {
        showAlert(result?.error || 'Failed to revoke subkey.', 'error');
        return;
    }

    showAlert('Subkey revoked successfully.', 'success');
    await refreshKeyDetails();
}

async function handleDeleteSubkey(subkeyFingerprint) {
    if (!confirm('Are you sure you want to delete this subkey? This cannot be undone.')) return;

    const result = await window.gpgAPI.deleteSubkey(subkeyFingerprint);
    if (!result?.success) {
        showAlert(result?.error || 'Failed to delete subkey.', 'error');
        return;
    }

    showAlert('Subkey deleted successfully.', 'success');
    await refreshKeyDetails();
}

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
    const expiryInput = document.getElementById('expiryDate');
    expiryInput.value = '';

    if (expires) {
        const date = new Date(expires * 1000);
        expiryInput.value = date.toISOString().split('T')[0];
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

    if (!subkeys.length) {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td colspan="6">No subkeys available</td>';
        tbody.appendChild(tr);
        return;
    }

    subkeys.forEach((subkey) => {
        const isRevoked = Boolean(subkey.revoked);
        const createdDate = new Date(subkey.created * 1000).toLocaleDateString();
        const expiryDate = subkey.expires ? new Date(subkey.expires * 1000).toLocaleDateString() : 'Never';
        const statusBadge = isRevoked
            ? '<span class="badge text-bg-danger">Revoked</span>'
            : '<span class="badge text-bg-success">Active</span>';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${subkey.id}</td>
            <td>${createdDate}</td>
            <td>${expiryDate}</td>
            <td>${subkey.capabilities || '-'}</td>
            <td>${statusBadge}</td>
            <td>
                <button class="btn btn-primary btn-sm change-expiry" data-subkey-fingerprint="${subkey.fingerprint}">Change Expiry</button>
                <button class="btn btn-warning btn-sm revoke-subkey" data-subkey-fingerprint="${subkey.fingerprint}" ${isRevoked ? 'disabled' : ''}>Revoke</button>
                <button class="btn btn-danger btn-sm delete-subkey" data-subkey-fingerprint="${subkey.fingerprint}">Delete</button>
            </td>
        `;

        tbody.appendChild(tr);
    });

    tbody.querySelectorAll('.change-expiry').forEach((button) => {
        button.addEventListener('click', (event) => {
            const subkeyFingerprint = event.currentTarget.dataset.subkeyFingerprint;
            const selectedSubkey = subkeys.find((subkey) => subkey.fingerprint === subkeyFingerprint);
            if (!selectedSubkey) {
                showAlert('Subkey not found.', 'error');
                return;
            }

            openSubkeyExpiryModal(selectedSubkey);
        });
    });

    tbody.querySelectorAll('.revoke-subkey').forEach((button) => {
        button.addEventListener('click', async (event) => {
            const subkeyFingerprint = event.currentTarget.dataset.subkeyFingerprint;
            await handleRevokeSubkey(subkeyFingerprint);
        });
    });

    tbody.querySelectorAll('.delete-subkey').forEach((button) => {
        button.addEventListener('click', async (event) => {
            const subkeyFingerprint = event.currentTarget.dataset.subkeyFingerprint;
            await handleDeleteSubkey(subkeyFingerprint);
        });
    });
}
