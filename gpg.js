const { spawn } = require("child_process");

const trustMap = { '2': 'not known', '3': 'no trust', '4': 'marginal', '5': 'full', '6': 'ultimate' };
const allowedSubkeyUsages = new Set(["encrypt", "sign", "auth"]);
const allowedSubkeyAlgorithms = new Set(["rsa2048", "rsa3072", "rsa4096", "ed25519", "cv25519", "default"]);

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
			else {
				const error = new Error(errorOutput || `GPG exited with code ${code}`);
				error.code = code;
				error.stdout = output.trim();
				error.stderr = errorOutput.trim();
				reject(error);
			}
		});

		if (input) {
			// Ensure newline, since ownertrust lines must end with it
			if (!input.endsWith("\n")) input += "\n";
			proc.stdin.write(input);
		}
			proc.stdin.end();
	});
}

function isPinentryUnavailableError(message) {
	const msg = String(message || "").toLowerCase();
	return msg.includes("no pinentry")
		|| msg.includes("inappropriate ioctl for device")
		|| msg.includes("no passphrase provided");
}

function isMissingPublicKeySignatureWarning(message) {
	const msg = String(message || "").toLowerCase();
	return msg.includes("can't check signature: no public key")
		|| msg.includes("no public key");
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
			["--batch", "--yes", "--decrypt"],
			ciphertext
		);
	} catch (err) {
		if (err.stdout && isMissingPublicKeySignatureWarning(err.stderr)) {
			return err.stdout;
		}

		if (!passphrase || !isPinentryUnavailableError(err.message)) {
			throw err;
		}

		console.warn("Pinentry failed, trying passphrase fallback...", err.message);
	}

	if (!passphrase) {
		throw new Error("No available pinentry program and no passphrase provided.");
	}

	try {
		return await runGpg(
			["--batch", "--yes", "--pinentry-mode", "loopback", "--passphrase", passphrase, "--decrypt"],
			ciphertext
		);
	} catch (err) {
		if (err.stdout && isMissingPublicKeySignatureWarning(err.stderr)) {
			return err.stdout;
		}

		throw err;
	}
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

function normalizeSubkeyOptions(options = {}) {
	const usage = String(options.usage || "encrypt").trim().toLowerCase();
	const algo = String(options.algo || "rsa2048").trim().toLowerCase();
	const expiry = options.expiry && String(options.expiry).trim() ? String(options.expiry).trim() : "1y";

	if (!allowedSubkeyUsages.has(usage)) {
		throw new Error(`Unsupported subkey usage: ${usage}`);
	}

	if (!allowedSubkeyAlgorithms.has(algo)) {
		throw new Error(`Unsupported subkey algorithm: ${algo}`);
	}

	return { usage, algo, expiry };
}

function resolveCompatibleSubkeyAlgo(usage, algo) {
	if (usage === "encrypt" && algo === "ed25519") {
		return "cv25519";
	}

	if ((usage === "sign" || usage === "auth") && algo === "cv25519") {
		return "ed25519";
	}

	return algo;
}

function isCurveRelatedSubkeyError(errorMessage) {
	const message = String(errorMessage || "").toLowerCase();
	return message.includes("unknown elliptic curve")
		|| message.includes("invalid value")
		|| message.includes("invalid algorithm")
		|| message.includes("key generation failed");
}

async function findSubkeyContext(subkeyFingerprint) {
	if (!subkeyFingerprint || !subkeyFingerprint.trim()) {
		throw new Error("Subkey fingerprint is required.");
	}

	const targetFingerprint = subkeyFingerprint.trim();
	const output = await runGpg(['--list-secret-keys', '--with-colons', '--fingerprint']);
	const lines = output.split("\n");

	let currentPrimaryFingerprint = null;
	let expectsPrimaryFingerprint = false;
	let currentSubkey = null;
	let currentSubkeyIndex = 0;

	for (const line of lines) {
		const parts = line.split(":");
		const recordType = parts[0];

		if (recordType === "sec") {
			expectsPrimaryFingerprint = true;
			currentPrimaryFingerprint = null;
			currentSubkey = null;
			currentSubkeyIndex = 0;
			continue;
		}

		if (recordType === "fpr" && expectsPrimaryFingerprint) {
			currentPrimaryFingerprint = parts[9];
			expectsPrimaryFingerprint = false;
			continue;
		}

		if (recordType === "ssb") {
			currentSubkeyIndex += 1;
			currentSubkey = {
				id: parts[4],
				index: currentSubkeyIndex,
				primaryFingerprint: currentPrimaryFingerprint,
				fingerprint: null,
			};
			continue;
		}

		if (recordType === "fpr" && currentSubkey) {
			currentSubkey.fingerprint = parts[9];

			if (currentSubkey.fingerprint === targetFingerprint) {
				if (!currentSubkey.primaryFingerprint) {
					throw new Error("Unable to resolve parent key fingerprint for subkey.");
				}

				return {
					primaryFingerprint: currentSubkey.primaryFingerprint,
					subkeyFingerprint: currentSubkey.fingerprint,
					subkeyId: currentSubkey.id,
					subkeyIndex: currentSubkey.index,
				};
			}

			currentSubkey = null;
		}
	}

	throw new Error("Subkey not found.");
}

// Add a new subkey
async function addSubkey(keyId, options = {}) {
	if (!keyId || !keyId.trim()) {
		throw new Error("Primary key identifier is required.");
	}

	const { usage, algo, expiry } = normalizeSubkeyOptions(options);
	const compatibleAlgo = resolveCompatibleSubkeyAlgo(usage, algo);
	// gpg --quick-add-key KEYID usage [algo [expire]]
	try {
		await runGpg(['--batch', '--yes', '--quick-add-key', keyId.trim(), usage, compatibleAlgo, expiry]);
	} catch (err) {
		if (!isCurveRelatedSubkeyError(err.message) || (compatibleAlgo !== "ed25519" && compatibleAlgo !== "cv25519" && compatibleAlgo !== "default")) {
			throw err;
		}

		// Fallback for GPG installations without ECC curve support.
		await runGpg(['--batch', '--yes', '--quick-add-key', keyId.trim(), usage, 'rsa3072', expiry]);
	}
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
async function revokeSubkey(subkeyFingerprint) {
	const context = await findSubkeyContext(subkeyFingerprint);
	await runGpg([
		'--batch',
		'--yes',
		'--quick-revoke-subkey',
		context.primaryFingerprint,
		context.subkeyFingerprint
	]);
	return true;
}

// Delete subkey
async function deleteSubkey(subkeyFingerprint) {
	const context = await findSubkeyContext(subkeyFingerprint);
	const commandsWithConfirmation = `key ${context.subkeyIndex}\ndelkey\ny\nsave\n`;

	try {
		await runGpg([
			'--batch',
			'--yes',
			'--pinentry-mode',
			'loopback',
			'--command-fd',
			'0',
			'--status-fd',
			'1',
			'--edit-key',
			context.primaryFingerprint,
		], commandsWithConfirmation);
	} catch (err) {
		// Some GPG versions do not prompt for explicit Y confirmation.
		const commandsWithoutConfirmation = `key ${context.subkeyIndex}\ndelkey\nsave\n`;
		await runGpg([
			'--batch',
			'--yes',
			'--pinentry-mode',
			'loopback',
			'--command-fd',
			'0',
			'--status-fd',
			'1',
			'--edit-key',
			context.primaryFingerprint,
		], commandsWithoutConfirmation);
	}

	return true;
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