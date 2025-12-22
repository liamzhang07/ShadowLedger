import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm, deployments } from "hardhat";
import { ShadowLedger } from "../types";
import { expect } from "chai";

type Signers = {
  alice: HardhatEthersSigner;
};

describe("ShadowLedgerSepolia", function () {
  let signers: Signers;
  let shadowLedger: ShadowLedger;
  let shadowLedgerAddress: string;
  let step: number;
  let steps: number;

  function progress(message: string) {
    console.log(`${++step}/${steps} ${message}`);
  }

  before(async function () {
    if (fhevm.isMock) {
      console.warn(`This hardhat test suite can only run on Sepolia Testnet`);
      this.skip();
    }

    try {
      const deployment = await deployments.get("ShadowLedger");
      shadowLedgerAddress = deployment.address;
      shadowLedger = await ethers.getContractAt("ShadowLedger", deployment.address);
    } catch (e) {
      (e as Error).message += ". Call 'npx hardhat deploy --network sepolia'";
      throw e;
    }

    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { alice: ethSigners[0] };
  });

  beforeEach(async () => {
    step = 0;
    steps = 0;
  });

  it("creates and updates a document", async function () {
    steps = 6;
    this.timeout(4 * 40000);

    const name = `Doc-${Date.now()}`;
    const keyAddress = ethers.Wallet.createRandom().address;

    progress("Encrypting access key...");
    const encryptedKey = await fhevm
      .createEncryptedInput(shadowLedgerAddress, signers.alice.address)
      .addAddress(keyAddress)
      .encrypt();

    progress("Creating document...");
    let tx = await shadowLedger
      .connect(signers.alice)
      .createDocument(name, "", encryptedKey.handles[0], encryptedKey.inputProof);
    await tx.wait();

    progress("Reading document...");
    const [, docName, encryptedBody] = await shadowLedger.getDocument(name);
    expect(docName).to.eq(name);
    expect(encryptedBody).to.eq("");

    progress("Updating document...");
    tx = await shadowLedger.connect(signers.alice).updateDocument(name, "ciphertext-v1");
    await tx.wait();

    progress("Validating update...");
    const [, , updatedBody] = await shadowLedger.getDocument(name);
    expect(updatedBody).to.eq("ciphertext-v1");
  });
});
