import { useEffect, useMemo, useState } from 'react';
import { useAccount, useReadContract } from 'wagmi';
import { Contract, getAddress } from 'ethers';
import { Header } from './Header';
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../config/contracts';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { decryptTextWithAddress, encryptTextWithAddress, generateRandomAddress } from '../utils/crypto';
import '../styles/DocumentApp.css';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

type DocumentInfo = {
  owner: string;
  name: string;
  encryptedBody: string;
  encryptedKey: string;
  createdAt: bigint;
  updatedAt: bigint;
};

const formatAddress = (value: string) => {
  if (!value) return '';
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
};

const formatTimestamp = (value?: bigint) => {
  if (!value) return 'Not available';
  return new Date(Number(value) * 1000).toLocaleString();
};

const normalizeKey = (value: string) => {
  const trimmed = value.trim();
  const withPrefix = trimmed.startsWith('0x') ? trimmed : `0x${trimmed}`;
  return getAddress(withPrefix);
};

export function DocumentApp() {
  const { address } = useAccount();
  const signerPromise = useEthersSigner();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();

  const [newName, setNewName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createMessage, setCreateMessage] = useState<string | null>(null);
  const [lastCreatedKey, setLastCreatedKey] = useState<string | null>(null);

  const [activeName, setActiveName] = useState<string>('');
  const [decryptedKey, setDecryptedKey] = useState<string>('');
  const [decryptedBody, setDecryptedBody] = useState<string>('');
  const [draftBody, setDraftBody] = useState<string>('');
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [decryptMessage, setDecryptMessage] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [grantAddress, setGrantAddress] = useState('');
  const [isGranting, setIsGranting] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);
  const [grantMessage, setGrantMessage] = useState<string | null>(null);

  const hasContractAddress = CONTRACT_ADDRESS !== ZERO_ADDRESS;

  const {
    data: documentNamesData,
    isLoading: namesLoading,
    error: namesError,
    refetch: refetchDocumentNames,
  } = useReadContract({
    address: CONTRACT_ADDRESS as `0x${string}`,
    abi: CONTRACT_ABI,
    functionName: 'getDocumentNames',
    query: {
      enabled: hasContractAddress,
    },
  });

  const {
    data: documentData,
    isLoading: documentLoading,
    error: documentError,
    refetch: refetchDocument,
  } = useReadContract({
    address: CONTRACT_ADDRESS as `0x${string}`,
    abi: CONTRACT_ABI,
    functionName: 'getDocument',
    args: activeName ? [activeName] : undefined,
    query: {
      enabled: hasContractAddress && Boolean(activeName),
    },
  });

  const { data: isEditorData } = useReadContract({
    address: CONTRACT_ADDRESS as `0x${string}`,
    abi: CONTRACT_ABI,
    functionName: 'isEditor',
    args: activeName && address ? [activeName, address] : undefined,
    query: {
      enabled: hasContractAddress && Boolean(activeName) && Boolean(address),
    },
  });

  const documentNames = useMemo(() => {
    return (documentNamesData as string[] | undefined) ?? [];
  }, [documentNamesData]);

  const documentInfo = useMemo(() => {
    if (!documentData) return null;
    const [owner, docName, encryptedBody, encryptedKey, createdAt, updatedAt] = documentData as [
      string,
      string,
      string,
      string,
      bigint,
      bigint
    ];
    return {
      owner,
      name: docName,
      encryptedBody,
      encryptedKey,
      createdAt,
      updatedAt,
    } satisfies DocumentInfo;
  }, [documentData]);

  const isOwner = useMemo(() => {
    if (!address || !documentInfo?.owner) return false;
    return documentInfo.owner.toLowerCase() === address.toLowerCase();
  }, [address, documentInfo]);

  const isEditor = Boolean(isEditorData) || isOwner;

  useEffect(() => {
    setDecryptedKey('');
    setDecryptedBody('');
    setDraftBody('');
    setDecryptError(null);
    setDecryptMessage(null);
    setSaveError(null);
    setSaveMessage(null);
    setGrantError(null);
    setGrantMessage(null);
  }, [activeName]);

  const handleCreate = async () => {
    setCreateError(null);
    setCreateMessage(null);

    const trimmedName = newName.trim();
    if (!trimmedName) {
      setCreateError('Document name is required.');
      return;
    }
    if (!hasContractAddress) {
      setCreateError('Contract address is not configured.');
      return;
    }
    if (!instance || !address || !signerPromise) {
      setCreateError('Connect your wallet and wait for encryption to initialize.');
      return;
    }

    setIsCreating(true);
    try {
      const accessKey = generateRandomAddress();
      const input = instance.createEncryptedInput(CONTRACT_ADDRESS, address);
      input.addAddress(accessKey);
      const encryptedInput = await input.encrypt();

      const signer = await signerPromise;
      if (!signer) {
        throw new Error('Signer not available.');
      }

      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.createDocument(
        trimmedName,
        '',
        encryptedInput.handles[0],
        encryptedInput.inputProof
      );
      await tx.wait();

      setLastCreatedKey(accessKey);
      setCreateMessage('Document created. Access key encrypted on-chain.');
      setNewName('');
      setActiveName(trimmedName);
      await refetchDocumentNames();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to create document.';
      setCreateError(message);
    } finally {
      setIsCreating(false);
    }
  };

  const handleDecryptKey = async () => {
    if (!documentInfo) return;
    setDecryptError(null);
    setDecryptMessage(null);

    if (!instance || !address || !signerPromise) {
      setDecryptError('Connect your wallet and wait for encryption to initialize.');
      return;
    }

    setIsDecrypting(true);
    try {
      const signer = await signerPromise;
      if (!signer) {
        throw new Error('Signer not available.');
      }

      const keypair = instance.generateKeypair();
      const handleContractPairs = [
        {
          handle: documentInfo.encryptedKey,
          contractAddress: CONTRACT_ADDRESS,
        },
      ];
      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '10';
      const contractAddresses = [CONTRACT_ADDRESS];

      const eip712 = instance.createEIP712(
        keypair.publicKey,
        contractAddresses,
        startTimeStamp,
        durationDays
      );

      const signature = await signer.signTypedData(
        eip712.domain,
        {
          UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification,
        },
        eip712.message
      );

      const result = await instance.userDecrypt(
        handleContractPairs,
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays
      );

      const decryptedValue = result[documentInfo.encryptedKey];
      if (!decryptedValue) {
        throw new Error('Unable to decrypt access key.');
      }

      const normalizedKey = normalizeKey(decryptedValue);
      setDecryptedKey(normalizedKey);

      if (documentInfo.encryptedBody) {
        const plaintext = await decryptTextWithAddress(normalizedKey, documentInfo.encryptedBody);
        setDecryptedBody(plaintext);
        setDraftBody(plaintext);
      } else {
        setDecryptedBody('');
        setDraftBody('');
      }

      setDecryptMessage('Access key decrypted.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to decrypt access key.';
      setDecryptError(message);
    } finally {
      setIsDecrypting(false);
    }
  };

  const handleSave = async () => {
    if (!documentInfo) return;
    setSaveError(null);
    setSaveMessage(null);

    if (!decryptedKey) {
      setSaveError('Decrypt the access key before saving.');
      return;
    }
    if (!isEditor) {
      setSaveError('You are not authorized to update this document.');
      return;
    }
    if (!signerPromise) {
      setSaveError('Connect your wallet to save changes.');
      return;
    }

    setIsSaving(true);
    try {
      const encryptedPayload = await encryptTextWithAddress(decryptedKey, draftBody);
      const signer = await signerPromise;
      if (!signer) {
        throw new Error('Signer not available.');
      }

      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.updateDocument(documentInfo.name, encryptedPayload);
      await tx.wait();

      setDecryptedBody(draftBody);
      setSaveMessage('Document saved on-chain.');
      await refetchDocument();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to save document.';
      setSaveError(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleGrantAccess = async () => {
    if (!documentInfo) return;
    setGrantError(null);
    setGrantMessage(null);

    if (!isOwner) {
      setGrantError('Only the owner can grant access.');
      return;
    }
    if (!signerPromise) {
      setGrantError('Connect your wallet to grant access.');
      return;
    }

    const trimmedAddress = grantAddress.trim();
    if (!trimmedAddress) {
      setGrantError('Editor address is required.');
      return;
    }

    let normalizedAddress: string;
    try {
      normalizedAddress = getAddress(trimmedAddress);
    } catch {
      setGrantError('Editor address is invalid.');
      return;
    }

    setIsGranting(true);
    try {
      const signer = await signerPromise;
      if (!signer) {
        throw new Error('Signer not available.');
      }

      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.grantAccess(documentInfo.name, normalizedAddress);
      await tx.wait();

      setGrantMessage(`Access granted to ${formatAddress(normalizedAddress)}.`);
      setGrantAddress('');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to grant access.';
      setGrantError(message);
    } finally {
      setIsGranting(false);
    }
  };

  return (
    <div className="app-shell">
      <Header />

      <section className="status-row">
        <div className="status-card">
          <div>
            <h2 className="status-title">Network status</h2>
            <p className="status-subtitle">
              {hasContractAddress ? 'Sepolia contract configured.' : 'Update the contract address in config.'}
            </p>
          </div>
          <div className="status-meta">
            <span className={`status-pill ${address ? 'active' : 'inactive'}`}>
              {address ? 'Wallet connected' : 'Wallet disconnected'}
            </span>
            <span className={`status-pill ${zamaLoading ? 'inactive' : 'active'}`}>
              {zamaLoading ? 'Encryptor loading' : 'Encryptor ready'}
            </span>
          </div>
        </div>
        {zamaError && (
          <div className="status-warning">
            <p>{zamaError}</p>
          </div>
        )}
      </section>

      <section className="app-grid">
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Create</p>
              <h3 className="panel-title">New document</h3>
              <p className="panel-subtitle">
                A fresh access key is generated locally, encrypted with FHE, and stored with an empty body.
              </p>
            </div>
          </div>
          <div className="panel-body">
            <label className="field-label" htmlFor="doc-name">
              Document name
            </label>
            <input
              id="doc-name"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="e.g. Research Log Alpha"
              className="field-input"
            />
            <button
              className="action-button primary"
              onClick={handleCreate}
              disabled={isCreating || !address || !instance}
            >
              {isCreating ? 'Creating...' : 'Create Document'}
            </button>
            {createError && <p className="message error">{createError}</p>}
            {createMessage && <p className="message success">{createMessage}</p>}
            {lastCreatedKey && (
              <div className="note-box">
                <p className="note-title">Generated access key</p>
                <p className="note-body">{lastCreatedKey}</p>
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Index</p>
              <h3 className="panel-title">Document library</h3>
              <p className="panel-subtitle">Select a document to decrypt and edit its body.</p>
            </div>
            <div className="count-pill">{documentNames.length} total</div>
          </div>
          <div className="panel-body">
            {namesLoading && <p className="message neutral">Loading documents...</p>}
            {namesError && <p className="message error">Failed to load document list.</p>}
            {!namesLoading && documentNames.length === 0 && (
              <p className="message neutral">No documents found yet.</p>
            )}
            <div className="doc-list">
              {documentNames.map((name, index) => (
                <button
                  key={`${name}-${index}`}
                  className={`doc-item ${activeName === name ? 'active' : ''}`}
                  onClick={() => setActiveName(name)}
                  style={{ animationDelay: `${index * 0.05}s` }}
                >
                  <span className="doc-name">{name}</span>
                  {activeName === name && <span className="doc-active">Selected</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="detail-grid">
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Document</p>
              <h3 className="panel-title">Details & access key</h3>
              <p className="panel-subtitle">Decrypt the access key to unlock the document body.</p>
            </div>
          </div>
          <div className="panel-body">
            {!activeName && <p className="message neutral">Select a document to see details.</p>}
            {activeName && documentLoading && <p className="message neutral">Loading document details...</p>}
            {activeName && documentError && <p className="message error">Document not found or unavailable.</p>}
            {documentInfo && !documentLoading && !documentError && (
              <div className="detail-stack">
                <div className="detail-row">
                  <span className="detail-label">Name</span>
                  <span className="detail-value">{documentInfo.name}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Owner</span>
                  <span className="detail-value">{formatAddress(documentInfo.owner)}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Encrypted key</span>
                  <span className="detail-value mono">{formatAddress(documentInfo.encryptedKey)}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Encrypted body</span>
                  <span className="detail-value">
                    {documentInfo.encryptedBody ? 'Stored' : 'Empty'}
                  </span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Created</span>
                  <span className="detail-value">{formatTimestamp(documentInfo.createdAt)}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Updated</span>
                  <span className="detail-value">{formatTimestamp(documentInfo.updatedAt)}</span>
                </div>

                <button
                  className="action-button"
                  onClick={handleDecryptKey}
                  disabled={isDecrypting || !address || !instance}
                >
                  {isDecrypting ? 'Decrypting...' : 'Decrypt Access Key'}
                </button>
                {decryptError && <p className="message error">{decryptError}</p>}
                {decryptMessage && <p className="message success">{decryptMessage}</p>}
                {decryptedKey && (
                  <div className="note-box">
                    <p className="note-title">Decrypted access key</p>
                    <p className="note-body mono">{decryptedKey}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Body</p>
              <h3 className="panel-title">Edit encrypted content</h3>
              <p className="panel-subtitle">
                The body is encrypted locally with the access key and written back to the chain.
              </p>
            </div>
          </div>
          <div className="panel-body">
            <textarea
              className="field-textarea"
              placeholder="Decrypt the access key to view and edit the document."
              value={draftBody}
              onChange={(event) => setDraftBody(event.target.value)}
              disabled={!decryptedKey || !isEditor}
            />
            {!isEditor && activeName && (
              <p className="message warning">You do not have edit permission for this document.</p>
            )}
            <button
              className="action-button primary"
              onClick={handleSave}
              disabled={!decryptedKey || !isEditor || isSaving}
            >
              {isSaving ? 'Saving...' : 'Encrypt & Save'}
            </button>
            {saveError && <p className="message error">{saveError}</p>}
            {saveMessage && <p className="message success">{saveMessage}</p>}
            {decryptedBody && (
              <div className="note-box">
                <p className="note-title">Last decrypted body</p>
                <p className="note-body">{decryptedBody}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="panel access-panel">
        <div className="panel-header">
          <div>
            <p className="panel-kicker">Sharing</p>
            <h3 className="panel-title">Grant access</h3>
            <p className="panel-subtitle">
              Allow another address to decrypt the access key and submit encrypted updates.
            </p>
          </div>
        </div>
        <div className="panel-body">
          <div className="grant-row">
            <input
              value={grantAddress}
              onChange={(event) => setGrantAddress(event.target.value)}
              placeholder="0x..."
              className="field-input"
              disabled={!isOwner || !activeName}
            />
            <button
              className="action-button"
              onClick={handleGrantAccess}
              disabled={!isOwner || !activeName || isGranting}
            >
              {isGranting ? 'Granting...' : 'Grant Access'}
            </button>
          </div>
          {!activeName && <p className="message neutral">Select a document to grant access.</p>}
          {activeName && !isOwner && (
            <p className="message warning">Only the document owner can grant access.</p>
          )}
          {grantError && <p className="message error">{grantError}</p>}
          {grantMessage && <p className="message success">{grantMessage}</p>}
        </div>
      </section>
    </div>
  );
}
