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

async function renderBounties() {
  let bounties = await fetchAllBounties();
  if (sorted) bounties = sortByHighestBudget(bounties);

  const list = document.getElementById("bountyList");
  if (bounties.length === 0) {
    list.innerHTML = "<p>No bounties yet.</p>";
    return;
  }
  list.innerHTML = bounties.map(b => `
    <div style="border:1px solid #ccc; padding:8px; margin:8px 0;">
      #${b.id} — Budget: ${ethers.formatEther(b.maxBudget)} ETH — Status: ${b.status}
    </div>
  `).join("");
}
