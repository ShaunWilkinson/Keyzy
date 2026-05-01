const { spawn } = require("child_process");

const trustMap = { '2': 'not known', '3': 'no trust', '4': 'marginal', '5': 'full', '6': 'ultimate' };

async function runGpg(args, input) {
	return await new Promise((resolve, reject) => {
		const proc = spawn("gpg", args, {
			env: {
				...process.env,
				GPG_TTY: process.env.TERM || "",
			}
		});

		let output = "";
		let errorOutput = "";

		proc.stdout.on("data", (data) => {
			output += data.toString();
		});

		proc.stderr.on("data", (data) => {
			errorOutput += data.toString();
		});

		proc.on("error", (err) => {
			console.error("Failed to start GPG process:", err);
			reject(err);
		});

		proc.on("close", (code) => {
			if (code === 0) resolve(output.trim());
			else reject(new Error(errorOutput || `GPG exited with code ${code}`));
		});

		if (input) {
			// Ensure newline, since ownertrust lines must end with it
			if (!input.endsWith("\n")) input += "\n";
			proc.stdin.write(input);
		}
			proc.stdin.end();
	});
}

async function encryptMessage(privateKeyId, recipient, trustKey, plaintext) {
	try {
		// Set up the required params and optionally trust the key regardless of Owner Trust
		const params = ["--armor", "--encrypt", "--local-user", privateKeyId, "--recipient", recipient];
		if (trustKey) {
			params.push("--trust-model", "always");
		}
		return await runGpg(
			params,
			plaintext
		);
	} catch (err) {
		console.error("Failed to encrypt message:", err.message);
		throw err;
	}
}

async function decryptMessage(ciphertext, passphrase = null) {
	try {
		return await runGpg(
			["--decrypt"],
			ciphertext
		);
	} catch (err) {
		console.warn("Pinentry failed, trying passphrase fallback...", err.message);
	}

	if (passphrase) {
		return await runGpg(
			["--batch", "--yes", "--passphrase-fd", "0", "--decrypt"],
			passphrase + "\n" + ciphertext
		);
	}

	throw new Error("No available pinentry program and no passphrase provided.");
}

async function listGpgKeys(public = true) {
	try {
		// List either public or secret keys
		const gpgArgs = public
			? ["--list-public-keys", "--with-colons", "--fingerprint"]
			: ["--list-secret-keys", "--with-colons", "--fingerprint"];

		const keysOutput = await runGpg(gpgArgs);
		const lines = keysOutput.split("\n");
		const keys = [];
		let currentKey = null;

		const selector = public ? "pub" : "sec";
		for (const line of lines) {
			const parts = line.split(":");
			if (parts[0] === selector) {
				// Public key
				currentKey = {
					id: parts[4],
					algo: parts[3],
					created: parts[5],
					expires: parts[6],
					length: parts[2],
					capabilities: parts[11],
					userids: [],
					fingerprint: null
				};
			} else if (parts[0] === "fpr" && currentKey) {
				currentKey.fingerprint = parts[9];
			} else if (parts[0] === "uid" && currentKey) {
				// Add user ID (name/email)
				currentKey.userids.push(parts[9]);
				keys.push(currentKey);
				currentKey = null; // Reset for next key
			}
		}
		

		return keys;
	} catch (err) {
		console.error("Failed to list public keys:", err);
		throw err;
	}
}

async function retrievePublicKey(keyId) {
	try {
		const output = await runGpg(["--armor", "--export", keyId]);
		return output.trim();
	} catch (err) {
		console.error("Failed to retrieve public key:", err);
		throw err;
	}
}

async function retrieveSecretKey(keyId) {
	try {
		const output = await runGpg(["--armor", "--export-secret-keys", keyId]);
		return output.trim();
	} catch (err) {
		console.error("Failed to retrieve secret key:", err);
		throw err;
	}
}

async function importPublicKey(publicKeyArmored) {
	if (!publicKeyArmored || !publicKeyArmored.trim()) {
		throw new Error("Public key content is required.");
	}

	await runGpg(["--batch", "--yes", "--import"], publicKeyArmored);
	return true;
}

async function createPersonalKey(name, email, passphrase = "", expiry = "1y") {
	if (!name || !name.trim()) {
		throw new Error("Name is required.");
	}

	if (!email || !email.trim()) {
		throw new Error("Email is required.");
	}

	const userId = `${name.trim()} <${email.trim()}>`;
	const safeExpiry = expiry && String(expiry).trim() ? String(expiry).trim() : "1y";
	await runGpg([
		"--batch",
		"--yes",
		"--pinentry-mode",
		"loopback",
		"--passphrase",
		passphrase || "",
		"--quick-generate-key",
		userId,
		"rsa3072",
		"default",
		safeExpiry
	]);

	return true;
}

async function removeKey(fingerprint) {
	if (!fingerprint || !fingerprint.trim()) {
		throw new Error("Key fingerprint is required.");
	}

	const keyFingerprint = fingerprint.trim();
	await runGpg(["--batch", "--yes", "--delete-secret-keys", keyFingerprint]);

	// Keep public keyring consistent with secret key removals.
	try {
		await runGpg(["--batch", "--yes", "--delete-keys", keyFingerprint]);
	} catch (err) {
		if (!String(err.message || err).includes("not found")) {
			throw err;
		}
	}

	return true;
}

// Get detailed info for a key, including subkeys and trust
async function getKeyDetails(keyId) {
	const output = await runGpg([
		'--list-secret-keys', '--with-colons', '--fingerprint', '--with-keygrip', keyId
	]);
	const lines = output.split('\n');
	let key = null;
	let subkeys = [];
	let fingerprint = null;
	let currentSubkey = null;
	for (const line of lines) {
		const parts = line.split(':');
		if (parts[0] === 'sec') {
			key = {
				id: parts[4],
				algo: parts[3],
				created: parseInt(parts[5]),
				expires: parts[6] ? parseInt(parts[6]) : null,
				length: parts[2],
				capabilities: parts[11],
				userids: [],
				fingerprint: null,
				trust: 'unknown',
				trustId: 1,
				subkeys: subkeys
			};
		} else if (parts[0] === 'fpr' && key && !key.fingerprint) {
			key.fingerprint = parts[9];
			fingerprint = parts[9];
		} else if (parts[0] === 'uid' && key) {
			key.userids.push(parts[9]);
		} else if (parts[0] === 'ssb') {
			currentSubkey = {
				id: parts[4],
				algo: parts[3],
				created: parseInt(parts[5]),
				expires: parts[6] ? parseInt(parts[6]) : null,
				length: parts[2],
				capabilities: parts[11],
				revoked: parts[1].includes('r'),
			};
			subkeys.push(currentSubkey);
		} else if (parts[0] === 'fpr' && currentSubkey) {
			currentSubkey.fingerprint = parts[9];
			currentSubkey = null;
		}
	}

	// Fetch trust value using --export-ownertrust
	let trust = 'unknown';
	let trustId = 1;
	if (fingerprint) {
		const trustOutput = await runGpg(['--export-ownertrust']);
		// Format: FINGERPRINT:TRUST
		const trustLines = trustOutput.split('\n');
		for (const line of trustLines) {
			const [fp, val] = line.split(':');
			if (fp === fingerprint) {
				trust = trustMap[val] || 'unknown';
				trustId = val;
				break;
			}
		}
	}
	if (key) {
		key.subkeys = subkeys;
		key.trust = trust;
		key.trustId = trustId
	}
	return key;
}

// Update key expiry
async function updateKeyExpiry(fingerprint, newExpiry) {
	// EXPIRE_DATE: e.g. 2026-01-01 or 0 for never
	const expireArg = newExpiry ? newExpiry : '0';
	const result = await runGpg(['--batch', '--yes', '--quick-set-expire', fingerprint, expireArg]);

	if(result == '') {
		return true;
	}
}

// Set key trust
async function setKeyTrust(fingerprint, trustId) {
	const key = await getKeyDetails(fingerprint);
	if (!key || !key.fingerprint) throw new Error('Key not found');
	const trustStr = `${key.fingerprint}:${trustId}:`;
	await runGpg(['--import-ownertrust'], trustStr);
	return true;
}

// Add a new subkey
async function addSubkey(keyId) {
	// gpg --quick-add-key KEYID usage [algo [expire]]
	// usage: sign, encrypt, auth, cert
	await runGpg(['--batch', '--yes', '--quick-add-key', keyId, 'encrypt', 'rsa2048', '1y']);
	return true;
}

// Update subkey expiry
async function updateSubkeyExpiry(primaryFingerprint, currentSubkeyFingerprint, newExpiry) {
	// gpg --quick-set-expire PRIMARYFINGERPRINT!SUBKEYFINGERPRINT EXPIRE_DATE
	// subkeyId is the subkey's keyid
	// newExpiry: ISO date string (YYYY-MM-DD)
	const expireArg = newExpiry ? newExpiry : '0';
	await runGpg(['--batch', '--yes', '--quick-set-expire', primaryFingerprint, expireArg, currentSubkeyFingerprint]);
	return true;
}

// Revoke subkey
async function revokeSubkey(subkeyId) {
	// gpg --quick-revoke-subkey KEYID SUBKEYID
	// subkeyId is the subkey's keyid
	// Need to find parent keyid
	// Not all GPG versions support this, fallback to edit-key if needed
	throw new Error('Not implemented: revokeSubkey');
}

// Delete subkey
async function deleteSubkey(subkeyId) {
	// No direct GPG command, must use --edit-key batch
	throw new Error('Not implemented: deleteSubkey');
}

module.exports = {
	encryptMessage,
	decryptMessage,
	listGpgKeys,
	retrievePublicKey,
	retrieveSecretKey,
	importPublicKey,
	createPersonalKey,
	removeKey,
	getKeyDetails,
	updateKeyExpiry,
	setKeyTrust,
	addSubkey,
	updateSubkeyExpiry,
	revokeSubkey,
	deleteSubkey
};