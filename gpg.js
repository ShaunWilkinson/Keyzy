const { spawn } = require("child_process");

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
			: ["--list-secret-keys", "--with-colons"];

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

module.exports = {encryptMessage, decryptMessage, listGpgKeys, retrievePublicKey, retrieveSecretKey};