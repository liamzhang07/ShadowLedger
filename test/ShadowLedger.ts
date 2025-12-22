import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { ShadowLedger, ShadowLedger__factory } from "../types";
import { expect } from "chai";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = (await ethers.getContractFactory("ShadowLedger")) as ShadowLedger__factory;
  const shadowLedger = (await factory.deploy()) as ShadowLedger;
  const shadowLedgerAddress = await shadowLedger.getAddress();

  return { shadowLedger, shadowLedgerAddress };
}

describe("ShadowLedger", function () {
  let signers: Signers;
  let shadowLedger: ShadowLedger;
  let shadowLedgerAddress: string;

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn(`This hardhat test suite cannot run on Sepolia Testnet`);
      this.skip();
    }

    ({ shadowLedger, shadowLedgerAddress } = await deployFixture());
  });

  it("creates a document and returns metadata", async function () {
    const name = "Project-A";
    const keyAddress = ethers.Wallet.createRandom().address;

    const encryptedInput = await fhevm
      .createEncryptedInput(shadowLedgerAddress, signers.alice.address)
      .addAddress(keyAddress)
      .encrypt();

    const tx = await shadowLedger
      .connect(signers.alice)
      .createDocument(name, "", encryptedInput.handles[0], encryptedInput.inputProof);
    await tx.wait();

    const [owner, docName, encryptedBody, encryptedKey] = await shadowLedger.getDocument(name);
    expect(owner).to.eq(signers.alice.address);
    expect(docName).to.eq(name);
    expect(encryptedBody).to.eq("");
    expect(encryptedKey).to.not.eq(ethers.ZeroHash);

    const names = await shadowLedger.getDocumentNames();
    expect(names).to.include(name);
  });

  it("allows owner to grant access and editor to update", async function () {
    const name = "Project-B";
    const keyAddress = ethers.Wallet.createRandom().address;
    const encryptedInput = await fhevm
      .createEncryptedInput(shadowLedgerAddress, signers.alice.address)
      .addAddress(keyAddress)
      .encrypt();

    await shadowLedger
      .connect(signers.alice)
      .createDocument(name, "", encryptedInput.handles[0], encryptedInput.inputProof);

    await shadowLedger.connect(signers.alice).grantAccess(name, signers.bob.address);
    await shadowLedger.connect(signers.bob).updateDocument(name, "ciphertext-v1");

    const [, , encryptedBody] = await shadowLedger.getDocument(name);
    expect(encryptedBody).to.eq("ciphertext-v1");
  });

  it("rejects updates from non-editors", async function () {
    const name = "Project-C";
    const keyAddress = ethers.Wallet.createRandom().address;
    const encryptedInput = await fhevm
      .createEncryptedInput(shadowLedgerAddress, signers.alice.address)
      .addAddress(keyAddress)
      .encrypt();

    await shadowLedger
      .connect(signers.alice)
      .createDocument(name, "", encryptedInput.handles[0], encryptedInput.inputProof);

    await expect(shadowLedger.connect(signers.bob).updateDocument(name, "ciphertext"))
      .to.be.revertedWithCustomError(shadowLedger, "NotAuthorized");
  });
});
