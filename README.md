# ShadowLedger

ShadowLedger is a confidential document registry built on Zama FHEVM. It stores an encrypted per-document access key
and an encrypted document body on-chain while keeping the plaintext fully off-chain. Owners can create documents with a
locally generated access key, decrypt that key via the Zama relayer, encrypt or decrypt the body locally, and grant other
addresses permission to decrypt and edit.

## Project overview

ShadowLedger focuses on secure collaboration for sensitive text where the blockchain should not learn the content.
Instead of uploading plaintext, the dApp stores ciphertext and relies on Zama's FHE access control so only authorized
addresses can recover the document access key.

## Problems solved

- Confidential data storage on a public chain without exposing plaintext.
- Fine-grained access control for decrypting the document key.
- Auditable edits with on-chain timestamps and a public document index.
- Simple sharing model for collaboration without off-chain key distribution.

## Key advantages

- End-to-end confidentiality: content never appears in plaintext on-chain.
- Verifiable access control: permissions are enforced by FHE ACLs.
- Collaborative by design: owners can grant edit rights to other addresses.
- Simple key management: a single per-document access key protects the body.
- Chain-native audit trail: created and updated timestamps are recorded on-chain.

## End-to-end user flow

1. The client generates a random EVM address A locally as the document access key.
2. The client encrypts A using the Zama relayer and submits:
   - document name
   - empty encrypted body
   - encrypted A
3. The contract stores the encrypted key and allows the owner to decrypt it.
4. The owner (or an authorized editor) decrypts A via user decryption and uses it to decrypt or encrypt the document body.
5. The encrypted body is written back on-chain, replacing the prior ciphertext.
6. The owner can grant access to other addresses, allowing them to decrypt A and submit edits.

## Architecture at a glance

- Smart contract: `contracts/ShadowLedger.sol` holds document metadata, encrypted key, and encrypted body.
- Frontend: `app/` is a React + Vite app using RainbowKit for wallet connection.
- Encryption: Zama Relayer SDK for FHE input and user decryption, Web Crypto for body encryption.
- Storage model: document names are public; body and key are stored as ciphertext strings/handles.

## Tech stack

- Smart contracts: Solidity 0.8.27, Hardhat, hardhat-deploy, TypeChain
- FHE layer: Zama FHEVM Solidity library, Zama Relayer SDK
- Frontend: React 19, Vite 7, TypeScript, Wagmi, RainbowKit, TanStack Query
- Web3 client: viem for reads, ethers v6 for writes
- Crypto: Web Crypto API (AES-GCM, SHA-256)

## Smart contract design

Document storage is keyed by `keccak256(name)` to keep names human-readable while allowing constant-time lookup.

Document fields:

- `owner`: creator address
- `name`: public document name
- `encryptedBody`: ciphertext string stored by the client
- `encryptedKey`: FHE-encrypted access key (eaddress handle)
- `createdAt` and `updatedAt`: block timestamps
- `exists`: existence guard

Access control:

- Owner is set at creation and is always an editor.
- `grantAccess` can only be called by the owner.
- Editors can update encrypted body; non-editors are rejected.
- ACL permissions are set using `FHE.allowThis` and `FHE.allow`.

Contract API:

- `createDocument(name, encryptedBody, encryptedKey, inputProof)`
- `updateDocument(name, encryptedBody)`
- `grantAccess(name, editor)`
- `getDocument(name)` returns metadata and encrypted fields
- `getDocumentNames()` returns the public index
- `isEditor(name, user)` checks edit permission

Events:

- `DocumentCreated(documentId, owner, name)`
- `DocumentUpdated(documentId, editor)`
- `AccessGranted(documentId, owner, editor)`

## Frontend behavior

The app in `app/` implements the full workflow:

- Generates a random access key locally.
- Encrypts the access key with Zama and submits `createDocument`.
- Reads document metadata via viem.
- Uses user decryption to recover the access key for authorized users.
- Encrypts and decrypts the document body locally using the access key.
- Writes updates using ethers v6.
- Grants access to other addresses from the owner account.

Frontend constraints and choices:

- No local storage usage; state is kept in memory.
- No frontend environment variables; configuration is checked in as TypeScript.
- No localhost network configuration; the UI targets Sepolia FHEVM.
- No Tailwind; styling is authored in CSS files.

## Body encryption format

The document body is encrypted locally and stored as a compact ASCII payload:

- Algorithm: AES-GCM
- Key derivation: SHA-256(access key address) -> 256-bit key
- Payload: `v1:<base64(iv)>:<base64(ciphertext)>`

See `app/src/utils/crypto.ts` for the exact implementation.

## Repository layout

- `contracts/` smart contracts
- `deploy/` deployment scripts
- `tasks/` Hardhat tasks
- `test/` tests (local and Sepolia)
- `docs/` Zama references
- `app/` React frontend

## Getting started

Prerequisites:

- Node.js 20+
- npm 7+
- A wallet with Sepolia ETH for deployment and UI usage

Install contract dependencies:

```bash
npm install
```

## Local workflow (contracts and tests)

Run a local node, deploy, and test:

```bash
npm run compile
npm run test
npm run chain
npm run deploy:localhost
```

Useful tasks:

```bash
npx hardhat task:address
npx hardhat task:create-document --name "Example"
npx hardhat task:get-document --name "Example"
npx hardhat task:update-document --name "Example" --body "ciphertext"
npx hardhat task:grant-access --name "Example" --editor 0x0000000000000000000000000000000000000000
```

## Sepolia deployment flow

1. Set contract environment variables in `.env` (no mnemonic):

```bash
INFURA_API_KEY=your_infura_key
PRIVATE_KEY=your_private_key
ETHERSCAN_API_KEY=your_etherscan_key
```

2. Run compile and tests first:

```bash
npm run compile
npm run test
npm run test:sepolia
```

3. Deploy to Sepolia using the private key:

```bash
npm run deploy:sepolia
```

4. Optional verification:

```bash
npm run verify:sepolia -- <DEPLOYED_CONTRACT_ADDRESS>
```

## Frontend setup

The frontend is in `app/`.

1. Install frontend dependencies:

```bash
cd app
npm install
```

2. Set the contract address and ABI in `app/src/config/contracts.ts`.
   - Copy the ABI from `deployments/sepolia/ShadowLedger.json` after deployment.
   - Update `CONTRACT_ADDRESS` to your deployed Sepolia address.

3. Run the UI:

```bash
npm run dev
```

## Usage guide

Create a document:

- Enter a unique document name.
- Click "Create Document".
- A random access key is generated locally and encrypted on-chain.

Decrypt access key:

- Select a document.
- Click "Decrypt Access Key".
- If authorized, the key is revealed and the body is decrypted locally.

Edit and save:

- Update the body in the editor.
- Click "Encrypt and Save" to write ciphertext back on-chain.

Grant access:

- The owner enters an editor address.
- Click "Grant Access" to allow decryption and editing for that address.

## Operational notes and limitations

- Document names are public and globally unique.
- There is no delete or rename operation in the contract.
- Encrypted bodies are stored as strings; large payloads increase gas cost.
- Losing the access key makes the body unrecoverable.
- Editors can overwrite the encrypted body; there is no versioning on-chain.

## Future roadmap

- Document version history and diffing.
- Optional on-chain access revocation flow.
- Batch granting and role-based permissions.
- Pagination for document list and improved indexing.
- Metadata encryption for name privacy.
- Gas-optimized storage options for large bodies.

## License

BSD-3-Clause-Clear. See `LICENSE`.
