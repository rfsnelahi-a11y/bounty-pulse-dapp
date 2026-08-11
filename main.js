
import "./style.css";

import { ethers } from "ethers";

import {
    connectWallet,
    detectWallet,
    setupAccountListener,
    getCurrentAccount
} from "./js/wallet.js";

import {
    getContract,
    getReadOnlyContract
} from "./js/contract.js";

import {
    uploadToPinata,
    getIPFSUrl,
    fetchIPFSText
} from "./js/ipfsHelper.js";

const app =
    document.querySelector("#app");

const ZERO_ADDRESS =
    ethers.ZeroAddress;

const ROLE = {
    NONE: 0,
    ARBITER: 1,
    CLIENT: 2,
    FREELANCER: 3
};

const STATUS = {
    OPEN: 0,
    LOCKED: 1,
    SUBMITTED: 2,
    RESOLVED: 3,
    DISPUTED: 4
};

const ROLE_NAMES = {
    0: "None",
    1: "Arbiter",
    2: "Client",
    3: "Freelancer"
};

const STATUS_NAMES = {
    0: "Open",
    1: "Locked",
    2: "Submitted",
    3: "Resolved",
    4: "Disputed"
};

let currentUser = null;
let bountyRegistryData = [];
let eventContract = null;

/* ============================================================
   INITIAL HTML
============================================================ */

app.innerHTML = `
<div class="app">

    <nav class="navbar">
        <div class="logo">
            <div class="logo-mark">B</div>
            <div class="logo-text">BountyPulse</div>
        </div>

        <button
            id="connectBtn"
            class="btn btn-connect"
        >
            Connect MetaMask
        </button>
    </nav>

    <section class="hero">
        <div class="hero-eyebrow">
            Decentralized Micro-Bounties
        </div>

        <h1>
            Work without
            <span>middlemen.</span>
        </h1>

        <p>
            A decentralized bounty marketplace powered by
            Ethereum, MetaMask and IPFS.
        </p>
    </section>

    <section class="wallet-panel">
        <div class="wallet-card">

            <div>
                <div class="wallet-label">
                    ACTIVE WALLET
                </div>

                <div
                    id="walletAddress"
                    class="wallet-address"
                >
                    Not connected
                </div>
            </div>

            <div
                id="walletStatus"
                class="status"
            >
                Connect MetaMask to begin.
            </div>

        </div>
    </section>

    <main class="container">

        <div id="dashboard"></div>

        <section class="card">
            <h3>
                Open Bounty Registry
            </h3>

            <p class="card-description">
                Live bounty and bid data retrieved directly
                from the BountyPulse blockchain.
            </p>

            <div class="form-group">
                <label>
                    Sort Bounties
                </label>

                <select id="bountySort">
                    <option value="id-desc">
                        Newest First
                    </option>

                    <option value="budget-desc">
                        Highest Budget
                    </option>

                    <option value="budget-asc">
                        Lowest Budget
                    </option>
                </select>
            </div>

            <div id="bountyRegistry">
                <p class="status">
                    Connect MetaMask to load bounties.
                </p>
            </div>
        </section>

    </main>

</div>
`;

/* ============================================================
   ELEMENTS
============================================================ */

const walletAddress =
    document.querySelector(
        "#walletAddress"
    );

const walletStatus =
    document.querySelector(
        "#walletStatus"
    );

const connectBtn =
    document.querySelector(
        "#connectBtn"
    );

const dashboard =
    document.querySelector(
        "#dashboard"
    );

const bountyRegistry =
    document.querySelector(
        "#bountyRegistry"
    );

const bountySort =
    document.querySelector(
        "#bountySort"
    );

/* ============================================================
   UI HELPERS
============================================================ */

function escapeHTML(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function setStatus(
    element,
    message
) {
    if (!element) return;

    element.classList.remove(
        "hidden"
    );

    element.textContent =
        message;
}

function shortAddress(address) {
    if (!address) {
        return "Unknown";
    }

    return `${address.slice(
        0,
        6
    )}...${address.slice(-4)}`;
}

function getErrorMessage(error) {
    return (
        error?.shortMessage ||
        error?.reason ||
        error?.message ||
        "Transaction failed."
    );
}

function formatETH(value) {
    try {
        return ethers.formatEther(
            value
        );
    } catch {
        return "0";
    }
}

function roleName(role) {
    return (
        ROLE_NAMES[
            Number(role)
        ] || "Unknown"
    );
}

function statusName(status) {
    return (
        STATUS_NAMES[
            Number(status)
        ] || "Unknown"
    );
}

/* ============================================================
   WALLET UI
============================================================ */

function updateWalletUI(address) {
    if (!address) {
        walletAddress.textContent =
            "Not connected";

        walletStatus.textContent =
            "Connect MetaMask to begin.";

        connectBtn.textContent =
            "Connect MetaMask";

        return;
    }

    walletAddress.textContent =
        shortAddress(address);

    walletStatus.textContent =
        currentUser
            ? `Connected as ${roleName(
                  currentUser.role
              )}`
            : "MetaMask connected.";

    connectBtn.textContent =
        "Wallet Connected";
}

/* ============================================================
   READ USER FROM BLOCKCHAIN
============================================================ */

async function loadCurrentUser() {
    const address =
        getCurrentAccount();

    if (!address) {
        currentUser = null;
        return null;
    }

    const contract =
        getReadOnlyContract();

    const user =
        await contract.users(
            address
        );

    const isRegistered =
        user.isRegistered;

    if (!isRegistered) {
        currentUser = null;
        return null;
    }

    currentUser = {
        address,

        name:
            user.name,

        role:
            Number(user.role),

        ipfsAvatarHash:
            user.ipfsAvatarHash,

        reputation:
            user.reputation,

        isRegistered:
            user.isRegistered
    };

    return currentUser;
}

/* ============================================================
   REGISTRATION DASHBOARD
============================================================ */

function renderRegistration() {
    dashboard.innerHTML = `
        <section class="card">
            <h2>
                Register on BountyPulse
            </h2>

            <p class="card-description">
                Your wallet is not registered yet.
                Register once to access the platform.
            </p>

            <form id="registerForm">

                <div class="form-group">
                    <label>Name</label>

                    <input
                        id="registerName"
                        type="text"
                        placeholder="Your name"
                        required
                    >
                </div>

                <div class="form-group">
                    <label>Role</label>

                    <select
                        id="registerRole"
                        required
                    >
                        <option value="">
                            Select role
                        </option>

                        <option value="2">
                            Client
                        </option>

                        <option value="3">
                            Freelancer
                        </option>
                    </select>
                </div>

                <div class="form-group">
                    <label>Avatar</label>

                    <input
                        id="avatarFile"
                        type="file"
                        accept="image/*"
                        required
                    >
                </div>

                <button
                    class="btn btn-primary"
                    type="submit"
                >
                    Register
                </button>

            </form>

            <div
                id="registerStatus"
                class="status hidden"
            ></div>
        </section>
    `;

    document
        .querySelector(
            "#registerForm"
        )
        .addEventListener(
            "submit",
            handleRegistration
        );
}

/* ============================================================
   CLIENT DASHBOARD
============================================================ */

function renderClientDashboard() {
    dashboard.innerHTML = `
        <section class="card">
            <h2>
                Client Dashboard
            </h2>

            <p>
                Welcome,
                <strong>
                    ${escapeHTML(
                        currentUser.name
                    )}
                </strong>
            </p>

            <p>
                Wallet:
                ${shortAddress(
                    currentUser.address
                )}
            </p>
        </section>

        <section class="card">
            <h3>
                Post a Bounty
            </h3>

            <p class="card-description">
                Upload the bounty description to IPFS,
                then store its CID on-chain.
            </p>

            <form id="bountyForm">

                <div class="form-group">
                    <label>
                        Maximum Budget (Wei)
                    </label>

                    <input
                        id="bountyBudget"
                        type="text"
                        placeholder="100000000000000000"
                        required
                    >
                </div>

                <div class="form-group">
                    <label>
                        Bounty Details
                    </label>

                    <input
                        id="bountyFile"
                        type="file"
                        required
                    >
                </div>

                <button
                    class="btn btn-primary"
                    type="submit"
                >
                    Pin & Post Bounty
                </button>

            </form>

            <div
                id="bountyStatus"
                class="status hidden"
            ></div>
        </section>

        <section class="card">
            <h3>
                Client Actions
            </h3>

            <form id="approveForm">

                <div class="form-group">
                    <label>
                        Approve Submitted Bounty ID
                    </label>

                    <input
                        id="approveBountyId"
                        type="number"
                        min="1"
                        required
                    >
                </div>

                <button
                    class="btn btn-primary"
                    type="submit"
                >
                    Approve Work
                </button>

            </form>

            <div
                id="approveStatus"
                class="status hidden"
            ></div>

            <hr>

            <form id="disputeForm">

                <div class="form-group">
                    <label>
                        Dispute Bounty ID
                    </label>

                    <input
                        id="disputeBountyId"
                        type="number"
                        min="1"
                        required
                    >
                </div>

                <button
                    class="btn btn-primary"
                    type="submit"
                >
                    Raise Dispute
                </button>

            </form>

            <div
                id="disputeStatus"
                class="status hidden"
            ></div>
        </section>
    `;

    document
        .querySelector(
            "#bountyForm"
        )
        .addEventListener(
            "submit",
            handlePostBounty
        );

    document
        .querySelector(
            "#approveForm"
        )
        .addEventListener(
            "submit",
            handleApproveWork
        );

    document
        .querySelector(
            "#disputeForm"
        )
        .addEventListener(
            "submit",
            handleRaiseDispute
        );
}

/* ============================================================
   FREELANCER DASHBOARD
============================================================ */

function renderFreelancerDashboard() {
    dashboard.innerHTML = `
        <section class="card">

            <h2>
                Freelancer Dashboard
            </h2>

            <p>
                Welcome,
                <strong>
                    ${escapeHTML(
                        currentUser.name
                    )}
                </strong>
            </p>

            <p>
                Reputation:
                <strong>
                    ${currentUser.reputation.toString()}
                </strong>
            </p>

            <p>
                Reputation must remain at least
                <strong>40</strong>
                to submit bids.
            </p>

        </section>

        <section class="card">

            <h3>
                Unclaimed Earnings
            </h3>

            <div
                id="earningsAmount"
                style="font-size: 2rem; font-weight: 700;"
            >
                Loading...
            </div>

            <button
                id="claimFundsButton"
                class="btn btn-primary"
                type="button"
            >
                Claim Funds
            </button>

            <div
                id="claimFundsStatus"
                class="status hidden"
            ></div>

        </section>

        <section class="card">

            <h3>
                Submit Work
            </h3>

            <form id="workForm">

                <div class="form-group">
                    <label>
                        Bounty ID
                    </label>

                    <input
                        id="workBountyId"
                        type="number"
                        min="1"
                        required
                    >
                </div>

                <div class="form-group">
                    <label>
                        Work File
                    </label>

                    <input
                        id="workFile"
                        type="file"
                        required
                    >
                </div>

                <button
                    class="btn btn-primary"
                    type="submit"
                >
                    Pin & Submit Work
                </button>

            </form>

            <div
                id="workStatus"
                class="status hidden"
            ></div>

        </section>
    `;

    document
        .querySelector(
            "#claimFundsButton"
        )
        .addEventListener(
            "click",
            handleClaimFunds
        );

    document
        .querySelector(
            "#workForm"
        )
        .addEventListener(
            "submit",
            handleSubmitWork
        );
}

/* ============================================================
   ARBITER DASHBOARD
============================================================ */

function renderArbiterDashboard() {
    dashboard.innerHTML = `
        <section class="card">

            <h2>
                Arbiter Dashboard
            </h2>

            <p>
                Platform administrator
            </p>

        </section>

        <section class="card">

            <h3>
                Unclaimed Protocol Fees
            </h3>

            <div
                id="earningsAmount"
                style="font-size: 2rem; font-weight: 700;"
            >
                Loading...
            </div>

            <button
                id="claimFundsButton"
                class="btn btn-primary"
                type="button"
            >
                Claim Funds
            </button>

            <div
                id="claimFundsStatus"
                class="status hidden"
            ></div>

        </section>

        <section class="card">

            <h3>
                Resolve Dispute
            </h3>

            <form id="resolveDisputeForm">

                <div class="form-group">
                    <label>
                        Bounty ID
                    </label>

                    <input
                        id="resolveBountyId"
                        type="number"
                        min="1"
                        required
                    >
                </div>

                <div class="form-group">
                    <label>
                        Freelancer at fault?
                    </label>

                    <select
                        id="freelancerAtFault"
                        required
                    >
                        <option value="true">
                            Yes — Freelancer at fault
                        </option>

                        <option value="false">
                            No — Client at fault
                        </option>
                    </select>
                </div>

                <button
                    class="btn btn-primary"
                    type="submit"
                >
                    Resolve Dispute
                </button>

            </form>

            <div
                id="resolveDisputeStatus"
                class="status hidden"
            ></div>

        </section>
    `;

    document
        .querySelector(
            "#claimFundsButton"
        )
        .addEventListener(
            "click",
            handleClaimFunds
        );

    document
        .querySelector(
            "#resolveDisputeForm"
        )
        .addEventListener(
            "submit",
            handleResolveDispute
        );
}

/* ============================================================
   DASHBOARD ROUTER
============================================================ */

async function renderDashboard() {
    if (!getCurrentAccount()) {
        dashboard.innerHTML = `
            <section class="card">
                <h2>
                    Connect your wallet
                </h2>

                <p>
                    Connect MetaMask to access BountyPulse.
                </p>
            </section>
        `;

        return;
    }

    if (!currentUser) {
        renderRegistration();
        return;
    }

    switch (
        currentUser.role
    ) {
        case ROLE.CLIENT:
            renderClientDashboard();
            break;

        case ROLE.FREELANCER:
            renderFreelancerDashboard();
            break;

        case ROLE.ARBITER:
            renderArbiterDashboard();
            break;

        default:
            dashboard.innerHTML = `
                <section class="card">
                    <h2>
                        Unknown role
                    </h2>
                </section>
            `;
    }

    await updateEarnings();
}

/* ============================================================
   REGISTRATION
============================================================ */

async function handleRegistration(event) {
    event.preventDefault();

    const status =
        document.querySelector(
            "#registerStatus"
        );

    try {
        const name =
            document
                .querySelector(
                    "#registerName"
                )
                .value
                .trim();

        const role =
            Number(
                document.querySelector(
                    "#registerRole"
                ).value
            );

        const file =
            document.querySelector(
                "#avatarFile"
            ).files[0];

        if (!name) {
            throw new Error(
                "Please enter your name."
            );
        }

        if (
            role !== ROLE.CLIENT &&
            role !== ROLE.FREELANCER
        ) {
            throw new Error(
                "Please select a valid role."
            );
        }

        if (!file) {
            throw new Error(
                "Please select an avatar."
            );
        }

        setStatus(
            status,
            "Uploading avatar to IPFS..."
        );

        const cid =
            await uploadToPinata(
                file
            );

        setStatus(
            status,
            `Avatar uploaded.\nCID: ${cid}\nConfirm the transaction in MetaMask.`
        );

        const contract =
            getContract();

        const tx =
            await contract.registerUser(
                name,
                role,
                cid
            );

        setStatus(
            status,
            `Transaction submitted: ${tx.hash}`
        );

        await tx.wait();

        await refreshApplication();

    } catch (error) {
        console.error(error);

        setStatus(
            status,
            `Registration failed: ${getErrorMessage(
                error
            )}`
        );
    }
}

/* ============================================================
   POST BOUNTY
============================================================ */

async function handlePostBounty(event) {
    event.preventDefault();

    const status =
        document.querySelector(
            "#bountyStatus"
        );

    try {
        const budget =
            document
                .querySelector(
                    "#bountyBudget"
                )
                .value
                .trim();

        const file =
            document.querySelector(
                "#bountyFile"
            ).files[0];

        if (
            !budget ||
            BigInt(budget) <= 0n
        ) {
            throw new Error(
                "Enter a valid Wei budget."
            );
        }

        if (!file) {
            throw new Error(
                "Please select bounty details."
            );
        }

        setStatus(
            status,
            "Uploading bounty details to IPFS..."
        );

        const cid =
            await uploadToPinata(
                file
            );

        const contract =
            getContract();

        setStatus(
            status,
            `CID: ${cid}\nConfirm the bounty transaction.`
        );

        const tx =
            await contract.postBounty(
                BigInt(budget),
                cid
            );

        setStatus(
            status,
            `Transaction submitted: ${tx.hash}`
        );

        await tx.wait();

        setStatus(
            status,
            "Bounty posted successfully."
        );

    } catch (error) {
        console.error(error);

        setStatus(
            status,
            `Bounty posting failed: ${getErrorMessage(
                error
            )}`
        );
    }
}

/* ============================================================
   SUBMIT BID
============================================================ */

async function handleSubmitBid(
    bountyId
) {
    const price =
        prompt(
            "Enter your bid price in ETH:"
        );

    if (
        price === null
    ) {
        return;
    }

    try {
        if (
            !price ||
            Number(price) <= 0
        ) {
            throw new Error(
                "Invalid bid price."
            );
        }

        const contract =
            getContract();

        const proposedPrice =
            ethers.parseEther(
                price
            );

        const tx =
            await contract.submitBid(
                bountyId,
                proposedPrice
            );

        await tx.wait();

        await refreshBounties();

    } catch (error) {
        alert(
            `Bid failed: ${getErrorMessage(
                error
            )}`
        );
    }
}

/* ============================================================
   FUND ESCROW
============================================================ */

async function handleFundEscrow(
    bountyId,
    freelancer,
    bidPrice
) {
    try {
        const contract =
            getContract();

        const amount =
            formatETH(
                bidPrice
            );

        const confirmed =
            confirm(
                `Fund Bounty #${bountyId} with ${amount} ETH for ${shortAddress(
                    freelancer
                )}?`
            );

        if (!confirmed) {
            return;
        }

        const tx =
            await contract.fundEscrow(
                bountyId,
                freelancer,
                {
                    value: bidPrice
                }
            );

        await tx.wait();

        await refreshBounties();

    } catch (error) {
        alert(
            `Escrow funding failed: ${getErrorMessage(
                error
            )}`
        );
    }
}

/* ============================================================
   APPROVE WORK
============================================================ */

async function handleApproveWork(
    event
) {
    event.preventDefault();

    const status =
        document.querySelector(
            "#approveStatus"
        );

    try {
        const bountyId =
            document
                .querySelector(
                    "#approveBountyId"
                )
                .value
                .trim();

        const contract =
            getContract();

        setStatus(
            status,
            "Confirm approval in MetaMask..."
        );

        const tx =
            await contract.approveWork(
                bountyId
            );

        await tx.wait();

        setStatus(
            status,
            "Work approved. Freelancer earnings are now withdrawable."
        );

    } catch (error) {
        setStatus(
            status,
            `Approval failed: ${getErrorMessage(
                error
            )}`
        );
    }
}

/* ============================================================
   SUBMIT WORK
============================================================ */

async function handleSubmitWork(
    event
) {
    event.preventDefault();

    const status =
        document.querySelector(
            "#workStatus"
        );

    try {
        const bountyId =
            document
                .querySelector(
                    "#workBountyId"
                )
                .value
                .trim();

        const file =
            document.querySelector(
                "#workFile"
            ).files[0];

        if (!bountyId) {
            throw new Error(
                "Enter a bounty ID."
            );
        }

        if (!file) {
            throw new Error(
                "Select a work file."
            );
        }

        setStatus(
            status,
            "Uploading work to IPFS..."
        );

        const cid =
            await uploadToPinata(
                file
            );

        const contract =
            getContract();

        const tx =
            await contract.submitWork(
                bountyId,
                cid
            );

        await tx.wait();

        setStatus(
            status,
            `Work submitted successfully.\nCID: ${cid}`
        );

    } catch (error) {
        setStatus(
            status,
            `Work submission failed: ${getErrorMessage(
                error
            )}`
        );
    }
}

/* ============================================================
   RAISE DISPUTE
============================================================ */

async function handleRaiseDispute(
    event
) {
    event.preventDefault();

    const status =
        document.querySelector(
            "#disputeStatus"
        );

    try {
        const bountyId =
            document
                .querySelector(
                    "#disputeBountyId"
                )
                .value
                .trim();

        const contract =
            getContract();

        const tx =
            await contract.markDisputed(
                bountyId
            );

        await tx.wait();

        setStatus(
            status,
            "Dispute raised successfully."
        );

    } catch (error) {
        setStatus(
            status,
            `Dispute failed: ${getErrorMessage(
                error
            )}`
        );
    }
}

/* ============================================================
   RESOLVE DISPUTE
============================================================ */

async function handleResolveDispute(
    event
) {
    event.preventDefault();

    const status =
        document.querySelector(
            "#resolveDisputeStatus"
        );

    try {
        const bountyId =
            document
                .querySelector(
                    "#resolveBountyId"
                )
                .value
                .trim();

        const freelancerAtFault =
            document.querySelector(
                "#freelancerAtFault"
            ).value === "true";

        const contract =
            getContract();

        const tx =
            await contract.resolveDispute(
                bountyId,
                freelancerAtFault
            );

        await tx.wait();

        setStatus(
            status,
            "Dispute resolved successfully."
        );

    } catch (error) {
        setStatus(
            status,
            `Resolution failed: ${getErrorMessage(
                error
            )}`
        );
    }
}

/* ============================================================
   CLAIM FUNDS
============================================================ */

async function handleClaimFunds() {
    const status =
        document.querySelector(
            "#claimFundsStatus"
        );

    try {
        const contract =
            getContract();

        const tx =
            await contract.claimFunds();

        setStatus(
            status,
            `Transaction submitted: ${tx.hash}`
        );

        await tx.wait();

        await updateEarnings();

        setStatus(
            status,
            "Funds claimed successfully."
        );

    } catch (error) {
        setStatus(
            status,
            `Claim failed: ${getErrorMessage(
                error
            )}`
        );
    }
}

/* ============================================================
   EARNINGS
============================================================ */

async function updateEarnings() {
    if (!currentUser) {
        return;
    }

    if (
        currentUser.role !==
            ROLE.FREELANCER &&
        currentUser.role !==
            ROLE.ARBITER
    ) {
        return;
    }

    const earningsElement =
        document.querySelector(
            "#earningsAmount"
        );

    if (!earningsElement) {
        return;
    }

    try {
        const contract =
            getReadOnlyContract();

        const balance =
            await contract.withdrawableBalances(
                currentUser.address
            );

        earningsElement.textContent =
            `${formatETH(
                balance
            )} ETH`;

    } catch (error) {
        console.error(
            "Could not load earnings:",
            error
        );

        earningsElement.textContent =
            "Unable to load";
    }
}

/* ============================================================
   LOAD BOUNTIES
============================================================ */

async function loadBounties() {
    const contract =
        getReadOnlyContract();

    const count =
        Number(
            await contract.bountyCount()
        );

    bountyRegistryData = [];

    for (
        let id = 1;
        id <= count;
        id++
    ) {
        const bounty =
            await contract.bounties(
                id
            );

        const bids =
            await contract.getBountyBids(
                id
            );

        bountyRegistryData.push({
            id: Number(
                bounty.id
            ),

            client:
                bounty.client,

            maxBudget:
                bounty.maxBudget,

            ipfsDetailsHash:
                bounty.ipfsDetailsHash,

            status:
                Number(
                    bounty.status
                ),

            selectedFreelancer:
                bounty.selectedFreelancer,

            acceptedPrice:
                bounty.acceptedPrice,

            ipfsWorkFileHash:
                bounty.ipfsWorkFileHash,

            bids: bids.map(
                (bid) => ({
                    freelancer:
                        bid.freelancer,

                    proposedPrice:
                        bid.proposedPrice
                })
            )
        });
    }

    renderBounties();
}

/* ============================================================
   RENDER BOUNTIES
============================================================ */

function renderBounties() {
    if (
        bountyRegistryData.length ===
        0
    ) {
        bountyRegistry.innerHTML = `
            <p class="status">
                No bounties have been posted yet.
            </p>
        `;

        return;
    }

    const sorted =
        [
            ...bountyRegistryData
        ];

    switch (
        bountySort.value
    ) {
        case "budget-desc":
            sorted.sort(
                (a, b) =>
                    b.maxBudget >
                    a.maxBudget
                        ? 1
                        : b.maxBudget <
                          a.maxBudget
                            ? -1
                            : 0
            );
            break;

        case "budget-asc":
            sorted.sort(
                (a, b) =>
                    a.maxBudget >
                    b.maxBudget
                        ? 1
                        : a.maxBudget <
                          b.maxBudget
                            ? -1
                            : 0
            );
            break;

        case "id-desc":
        default:
            sorted.sort(
                (a, b) =>
                    b.id - a.id
            );
    }

    bountyRegistry.innerHTML =
        sorted
            .map(
                (
                    bounty
                ) =>
                    renderBounty(
                        bounty
                    )
            )
            .join("");

    attachBountyActions();
}

/* ============================================================
   RENDER ONE BOUNTY
============================================================ */

function renderBounty(
    bounty
) {
    const isClientOwner =
        currentUser &&
        currentUser.role ===
            ROLE.CLIENT &&
        bounty.client.toLowerCase() ===
            currentUser.address.toLowerCase();

    const isFreelancer =
        currentUser &&
        currentUser.role ===
            ROLE.FREELANCER;

    const bidsHTML =
        bounty.bids.length === 0
        ? `
            <p>
                No bids yet.
            </p>
        `
        : `
            <div class="bids-list">
                ${bounty.bids
                    .map(
                        (
                            bid,
                            index
                        ) => `
                            <div
                                class="bounty-registry-item"
                                style="margin-top: 10px;"
                            >

                                <div>
                                    <strong>
                                        Bid #${
                                            index + 1
                                        }
                                    </strong>

                                    <p>
                                        Freelancer:
                                        ${shortAddress(
                                            bid.freelancer
                                        )}
                                    </p>

                                    <p>
                                        Proposed Price:
                                        <strong>
                                            ${formatETH(
                                                bid.proposedPrice
                                            )}
                                            ETH
                                        </strong>
                                    </p>
                                </div>

                                ${
                                    isClientOwner &&
                                    bounty.status ===
                                        STATUS.OPEN
                                        ? `
                                    <button
                                        class="btn btn-primary select-bid-btn"
                                        data-bounty-id="${
                                            bounty.id
                                        }"
                                        data-freelancer="${
                                            bid.freelancer
                                        }"
                                        data-price="${
                                            bid.proposedPrice.toString()
                                        }"
                                    >
                                        Fund This Bid
                                    </button>
                                `
                                        : ""
                                }

                            </div>
                        `
                    )
                    .join("")}
            </div>
        `;
console.log("DEBUG BID:", {
    isFreelancer,
    bountyStatus: bounty.status,
    bountyStatusNumber: Number(bounty.status),
    STATUS_OPEN: STATUS.OPEN,
    statusMatches: bounty.status === STATUS.OPEN,
    numberStatusMatches: Number(bounty.status) === STATUS.OPEN
});
    const bidButtonHTML =
        isFreelancer &&
        bounty.status === STATUS.OPEN
        ? `
            <button
                class="btn btn-primary submit-bid-btn"
                data-bounty-id="${bounty.id}"
            >
                Bid on This Bounty
            </button>
        `
        : "";
console.log("DEBUG BUTTON HTML:", bidButtonHTML);

    const detailsUrl =
        getIPFSUrl(
            bounty.ipfsDetailsHash
        );

    const workUrl =
        getIPFSUrl(
            bounty.ipfsWorkFileHash
        );

    return `
        <div
            class="bounty-registry-item"
            data-bounty-id="${bounty.id}"
        >

            <div>

                <strong>
                    Bounty #${bounty.id}
                </strong>

                <p>
                    Maximum Budget:
                    <strong>
                        ${formatETH(
                            bounty.maxBudget
                        )}
                        ETH
                    </strong>
                </p>

                <p>
                    Client:
                    ${shortAddress(
                        bounty.client
                    )}
                </p>

                <p>
                    Status:
                    <strong>
                        ${statusName(
                            bounty.status
                        )}
                    </strong>
                </p>

                <p>
                    <a
                        href="${detailsUrl}"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        View Bounty Details on IPFS
                    </a>
                </p>

                ${
                    bounty.status ===
                        STATUS.SUBMITTED &&
                    bounty.ipfsWorkFileHash
                        ? `
                    <p>
                        <a
                            href="${workUrl}"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            View Submitted Work on IPFS
                        </a>
                    </p>
                `
                        : ""
                }

                ${
                    bounty.selectedFreelancer !==
                    ZERO_ADDRESS
                        ? `
                    <p>
                        Selected Freelancer:
                        ${shortAddress(
                            bounty.selectedFreelancer
                        )}
                    </p>

                    <p>
                        Accepted Price:
                        ${formatETH(
                            bounty.acceptedPrice
                        )}
                        ETH
                    </p>
                `
                        : ""
                }

                
                    ${bounty.bids.length > 0
                    ? `
                        <details>
                            <summary>
                            View ${bounty.bids.length} Bid(s)
                            </summary>

                        ${bidsHTML}

                        </details>
                        `
                        : `
                            <div style="margin-top: 10px;">
                                ${bidsHTML}
                            </div>
                        `
                    }

                    ${bidButtonHTML}



            </div>

        </div>
    `;
}

/* ============================================================
   BOUNTY BUTTON HANDLERS
============================================================ */

function attachBountyActions() {
    document
        .querySelectorAll(
            ".select-bid-btn"
        )
        .forEach(
            (button) => {
                button.addEventListener(
                    "click",
                    async () => {
                        await handleFundEscrow(
                            button.dataset
                                .bountyId,
                            button.dataset
                                .freelancer,
                            BigInt(
                                button.dataset
                                    .price
                            )
                        );
                    }
                );
            }
        );

    document
        .querySelectorAll(
            ".submit-bid-btn"
        )
        .forEach(
            (button) => {
                button.addEventListener(
                    "click",
                    async () => {
                        await handleSubmitBid(
                            button.dataset
                                .bountyId
                        );
                    }
                );
            }
        );
}

/* ============================================================
   REFRESH FUNCTIONS
============================================================ */

async function refreshBounties() {
    try {
        await loadBounties();
    } catch (error) {
        console.error(
            "Bounty refresh failed:",
            error
        );
    }
}

async function refreshApplication() {
    try {
        await loadCurrentUser();

        updateWalletUI(
            getCurrentAccount()
        );

        await renderDashboard();

        await refreshBounties();

        await updateEarnings();

    } catch (error) {
        console.error(
            "Application refresh failed:",
            error
        );

        walletStatus.textContent =
            getErrorMessage(
                error
            );
    }
}

/* ============================================================
   REAL-TIME EVENT SYNC
============================================================ */

function setupContractEvents() {
    if (eventContract) {
        eventContract.removeAllListeners();
    }

    eventContract =
        getReadOnlyContract();

    const refresh = async () => {
        await refreshBounties();
        await updateEarnings();
        await loadCurrentUser();
        updateWalletUI(
            getCurrentAccount()
        );
    };

    eventContract.on(
        "UserRegistered",
        async (
            userAddress
        ) => {
            if (
                currentUser &&
                userAddress.toLowerCase() ===
                    currentUser.address.toLowerCase()
            ) {
                await refreshApplication();
            }
        }
    );

    eventContract.on(
        "BountyPosted",
        async () => {
            await refresh();
        }
    );

    eventContract.on(
        "BidSubmitted",
        async () => {
            await refresh();
        }
    );

    eventContract.on(
        "EscrowFunded",
        async () => {
            await refresh();
        }
    );

    eventContract.on(
        "WorkSubmitted",
        async () => {
            await refresh();
        }
    );

    eventContract.on(
        "WorkApproved",
        async () => {
            await refresh();
        }
    );

    eventContract.on(
        "DisputeRaised",
        async () => {
            await refresh();
        }
    );

    eventContract.on(
        "DisputeResolved",
        async () => {
            await refresh();
        }
    );

    eventContract.on(
        "FundsClaimed",
        async () => {
            await refresh();
        }
    );
}

/* ============================================================
   SORTING
============================================================ */

bountySort.addEventListener(
    "change",
    () => {
        renderBounties();
    }
);

/* ============================================================
   CONNECT BUTTON
============================================================ */

connectBtn.addEventListener(
    "click",
    async () => {
        try {
            const address =
                await connectWallet();

            updateWalletUI(
                address
            );

            await refreshApplication();

            setupContractEvents();

        } catch (error) {
            console.error(error);

            walletStatus.textContent =
                getErrorMessage(
                    error
                );
        }
    }
);

/* ============================================================
   ACCOUNT CHANGES
============================================================ */

setupAccountListener(
    async (address) => {

        if (!address) {
            currentUser = null;

            updateWalletUI(
                null
            );

            await renderDashboard();

            bountyRegistry.innerHTML = `
                <p class="status">
                    Connect MetaMask to load bounties.
                </p>
            `;

            if (eventContract) {
                eventContract.removeAllListeners();
                eventContract = null;
            }

            return;
        }

        updateWalletUI(
            address
        );

        await refreshApplication();

        setupContractEvents();
    }
);

/* ============================================================
   INITIALIZE
============================================================ */

async function initialize() {
    try {
        const address =
            await detectWallet();

        updateWalletUI(
            address
        );

        if (!address) {
            await renderDashboard();
            return;
        }

        await refreshApplication();

        setupContractEvents();

    } catch (error) {
        console.error(
            "Initialization failed:",
            error
        );

        walletStatus.textContent =
            getErrorMessage(
                error
            );

        await renderDashboard();
    }
}

initialize();
window.debugContract = getReadOnlyContract();