// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, eaddress, externalEaddress} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title ShadowLedger
/// @notice Stores encrypted document access keys and encrypted document payloads.
contract ShadowLedger is ZamaEthereumConfig {
    struct Document {
        address owner;
        string name;
        string encryptedBody;
        eaddress encryptedKey;
        uint256 createdAt;
        uint256 updatedAt;
        bool exists;
    }

    mapping(bytes32 => Document) private documents;
    mapping(bytes32 => mapping(address => bool)) private editors;
    string[] private documentNames;

    event DocumentCreated(bytes32 indexed documentId, address indexed owner, string name);
    event DocumentUpdated(bytes32 indexed documentId, address indexed editor);
    event AccessGranted(bytes32 indexed documentId, address indexed owner, address indexed editor);

    error DocumentAlreadyExists();
    error DocumentNotFound();
    error InvalidDocumentName();
    error InvalidEditorAddress();
    error NotAuthorized();

    /// @notice Creates a new document entry with an encrypted access key.
    function createDocument(
        string calldata name,
        string calldata encryptedBody,
        externalEaddress encryptedKey,
        bytes calldata inputProof
    ) external {
        if (bytes(name).length == 0) {
            revert InvalidDocumentName();
        }

        bytes32 documentId = _documentId(name);
        if (documents[documentId].exists) {
            revert DocumentAlreadyExists();
        }

        eaddress validatedKey = FHE.fromExternal(encryptedKey, inputProof);

        documents[documentId] = Document({
            owner: msg.sender,
            name: name,
            encryptedBody: encryptedBody,
            encryptedKey: validatedKey,
            createdAt: block.timestamp,
            updatedAt: block.timestamp,
            exists: true
        });

        editors[documentId][msg.sender] = true;

        FHE.allowThis(validatedKey);
        FHE.allow(validatedKey, msg.sender);

        documentNames.push(name);

        emit DocumentCreated(documentId, msg.sender, name);
    }

    /// @notice Updates the encrypted document body.
    function updateDocument(string calldata name, string calldata encryptedBody) external {
        bytes32 documentId = _documentId(name);
        Document storage doc = documents[documentId];
        if (!doc.exists) {
            revert DocumentNotFound();
        }
        if (doc.owner != msg.sender && !editors[documentId][msg.sender]) {
            revert NotAuthorized();
        }

        doc.encryptedBody = encryptedBody;
        doc.updatedAt = block.timestamp;

        emit DocumentUpdated(documentId, msg.sender);
    }

    /// @notice Grants an editor permission and allows them to decrypt the access key.
    function grantAccess(string calldata name, address editor) external {
        if (editor == address(0)) {
            revert InvalidEditorAddress();
        }

        bytes32 documentId = _documentId(name);
        Document storage doc = documents[documentId];
        if (!doc.exists) {
            revert DocumentNotFound();
        }
        if (doc.owner != msg.sender) {
            revert NotAuthorized();
        }

        editors[documentId][editor] = true;
        FHE.allow(doc.encryptedKey, editor);

        emit AccessGranted(documentId, msg.sender, editor);
    }

    /// @notice Returns document metadata and encrypted fields for a given name.
    function getDocument(
        string calldata name
    )
        external
        view
        returns (
            address owner,
            string memory docName,
            string memory encryptedBody,
            eaddress encryptedKey,
            uint256 createdAt,
            uint256 updatedAt
        )
    {
        bytes32 documentId = _documentId(name);
        Document storage doc = documents[documentId];
        if (!doc.exists) {
            revert DocumentNotFound();
        }

        return (doc.owner, doc.name, doc.encryptedBody, doc.encryptedKey, doc.createdAt, doc.updatedAt);
    }

    /// @notice Returns the list of document names.
    function getDocumentNames() external view returns (string[] memory) {
        return documentNames;
    }

    /// @notice Returns whether an address is an editor for a document.
    function isEditor(string calldata name, address user) external view returns (bool) {
        bytes32 documentId = _documentId(name);
        Document storage doc = documents[documentId];
        if (!doc.exists) {
            return false;
        }
        return editors[documentId][user];
    }

    function _documentId(string memory name) private pure returns (bytes32) {
        return keccak256(bytes(name));
    }
}
