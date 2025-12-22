import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

task("task:address", "Prints the ShadowLedger address").setAction(async function (_taskArguments: TaskArguments, hre) {
  const { deployments } = hre;
  const deployment = await deployments.get("ShadowLedger");
  console.log("ShadowLedger address is " + deployment.address);
});

task("task:create-document", "Creates a document with an encrypted access key")
  .addParam("name", "Document name")
  .addOptionalParam("body", "Encrypted document body", "")
  .addOptionalParam("key", "Access key address (defaults to random)")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, fhevm, ethers } = hre;
    await fhevm.initializeCLIApi();

    const deployment = await deployments.get("ShadowLedger");
    const [signer] = await ethers.getSigners();
    const accessKey = taskArguments.key ?? ethers.Wallet.createRandom().address;

    const encryptedInput = await fhevm
      .createEncryptedInput(deployment.address, signer.address)
      .addAddress(accessKey)
      .encrypt();

    const contract = await ethers.getContractAt("ShadowLedger", deployment.address);
    const tx = await contract.createDocument(
      taskArguments.name,
      taskArguments.body,
      encryptedInput.handles[0],
      encryptedInput.inputProof,
    );
    console.log(`Wait for tx:${tx.hash}...`);
    await tx.wait();
    console.log(`Created document "${taskArguments.name}" with key ${accessKey}`);
  });

task("task:update-document", "Updates the encrypted document body")
  .addParam("name", "Document name")
  .addParam("body", "Encrypted document body")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers } = hre;
    const deployment = await deployments.get("ShadowLedger");
    const [signer] = await ethers.getSigners();

    const contract = await ethers.getContractAt("ShadowLedger", deployment.address, signer);
    const tx = await contract.updateDocument(taskArguments.name, taskArguments.body);
    console.log(`Wait for tx:${tx.hash}...`);
    await tx.wait();
    console.log(`Updated document "${taskArguments.name}"`);
  });

task("task:grant-access", "Grants document access to an editor address")
  .addParam("name", "Document name")
  .addParam("editor", "Editor address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers } = hre;
    const deployment = await deployments.get("ShadowLedger");
    const [signer] = await ethers.getSigners();

    const contract = await ethers.getContractAt("ShadowLedger", deployment.address, signer);
    const tx = await contract.grantAccess(taskArguments.name, taskArguments.editor);
    console.log(`Wait for tx:${tx.hash}...`);
    await tx.wait();
    console.log(`Granted access to ${taskArguments.editor} for "${taskArguments.name}"`);
  });

task("task:get-document", "Reads document metadata and encrypted payload")
  .addParam("name", "Document name")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers } = hre;
    const deployment = await deployments.get("ShadowLedger");
    const contract = await ethers.getContractAt("ShadowLedger", deployment.address);

    const [owner, name, encryptedBody, encryptedKey, createdAt, updatedAt] = await contract.getDocument(
      taskArguments.name,
    );

    console.log(`Owner: ${owner}`);
    console.log(`Name: ${name}`);
    console.log(`Encrypted body: ${encryptedBody}`);
    console.log(`Encrypted key: ${encryptedKey}`);
    console.log(`Created: ${createdAt.toString()}`);
    console.log(`Updated: ${updatedAt.toString()}`);
  });
