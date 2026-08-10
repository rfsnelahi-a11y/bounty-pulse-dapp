const CONTRACT_ADDRESS = "0x5FbDB2315678afecb367f032d93F642f64180aa3"; // LOCAL TESTING
// const CONTRACT_ADDRESS = "0x8464135c8F25Da09e49BC8782676a84730C318bC"; // TEAM SHARED (use later)

let provider, signer, contract;

async function initContract() {
  if (!window.ethereum) {
    alert("MetaMask not found");
    return;
  }
  provider = new ethers.BrowserProvider(window.ethereum);
  signer = await provider.getSigner();
  const res = await fetch("./BountyPulse.json");
  const artifact = await res.json();
  contract = new ethers.Contract(CONTRACT_ADDRESS, artifact.abi, signer);
  console.log("Contract connected:", contract.target);
  return contract;
}

async function fetchAllBounties() {
  const count = await contract.bountyCount();
  const bounties = [];
  for (let i = 1; i <= count; i++) {
    const b = await contract.bounties(i);
    bounties.push({
      id: b.id,
      client: b.client,
      maxBudget: b.maxBudget,
      ipfsDetailsHash: b.ipfsDetailsHash,
      status: Number(b.status),
      selectedFreelancer: b.selectedFreelancer,
      acceptedPrice: b.acceptedPrice,
      ipfsWorkFileHash: b.ipfsWorkFileHash
    });
  }
  return bounties;
}

function sortByHighestBudget(bounties) {
  return [...bounties].sort((a, b) => (a.maxBudget > b.maxBudget ? -1 : 1));
}

let sorted = false;
async function sortToggle() {
  sorted = !sorted;
  renderBounties();
}

async function fetchBids(bountyId) {
  const bids = await contract.getBountyBids(bountyId);
  return bids.map(b => ({
    freelancer: b.freelancer,
    proposedPrice: b.proposedPrice
  }));
}

async function payEscrow(bountyId, freelancerAddress, bidAmountWei) {
  try {
    const tx = await contract.fundEscrow(bountyId, freelancerAddress, { value: bidAmountWei });
    await tx.wait();
    alert("Escrow funded!");
    renderBounties();
  } catch (err) {
    console.error(err);
    alert("Transaction failed: " + (err.reason || err.message));
  }
}

async function claimFunds() {
  try {
    const tx = await contract.claimFunds();
    await tx.wait();
    alert("Funds claimed!");
    showBalance();
  } catch (err) {
    console.error(err);
    alert("Nothing to claim or transaction failed: " + (err.reason || err.message));
  }
}

async function getWithdrawable(address) {
  const balance = await contract.withdrawableBalances(address);
  return ethers.formatEther(balance);
}

async function showBalance() {
  if (!signer) {
    alert("Connect wallet first");
    return;
  }
  const addr = await signer.getAddress();
  const bal = await getWithdrawable(addr);
  document.getElementById("balanceDisplay").innerText = bal + " ETH";
}

async function renderBounties() {
  let bounties = await fetchAllBounties();
  if (sorted) bounties = sortByHighestBudget(bounties);

  const list = document.getElementById("bountyList");
  if (bounties.length === 0) {
    list.innerHTML = "<p>No bounties yet.</p>";
    return;
  }

  let html = "";
  for (const b of bounties) {
    const bids = await fetchBids(b.id);
    const bidsHtml = bids.map(bid => `
      <div style="margin-left:16px;">
        Freelancer: ${bid.freelancer} — Bid: ${ethers.formatEther(bid.proposedPrice)} ETH
        <button onclick="payEscrow(${b.id}, '${bid.freelancer}', '${bid.proposedPrice}')">Fund Escrow</button>
      </div>
    `).join("");

    html += `
      <div style="border:1px solid #ccc; padding:8px; margin:8px 0;">
        #${b.id} — Budget: ${ethers.formatEther(b.maxBudget)} ETH — Status: ${b.status}
        ${bidsHtml || "<div style='margin-left:16px;'>No bids yet.</div>"}
      </div>
    `;
  }
  list.innerHTML = html;
}
