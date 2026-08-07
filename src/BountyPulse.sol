// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title BountyPulse - Decentralized Micro-Bounty & Escrow Platform
 * @notice Handles user registration, bounty posting, budget constraints, exact-match escrow funding,
 *         percentage-based fee processing, pull-payment payouts, and dispute resolution.
 */
contract BountyPulse {
    // ==========================================
    // ENUMS & STRUCTS
    // ==========================================
    enum Role { None, Arbiter, Client, Freelancer }
    enum BountyStatus { Open, Locked, Submitted, Resolved, Disputed }

    struct User {
        string name;
        Role role;
        string ipfsAvatarHash;
        uint256 reputation;
        bool isRegistered;
    }

    struct Bid {
        address freelancer;
        uint256 proposedPrice;
    }

    struct Bounty {
        uint256 id;
        address client;
        uint256 maxBudget;
        string ipfsDetailsHash;
        BountyStatus status;
        address selectedFreelancer;
        uint256 acceptedPrice;
        string ipfsWorkFileHash;
    }

    // ==========================================
    // STATE VARIABLES
    // ==========================================
    address public immutable arbiter;
    uint256 public bountyCount;

    mapping(address => User) public users;
    mapping(uint256 => Bounty) public bounties;
    mapping(uint256 => Bid[]) public bountyBids;
    mapping(address => uint256) public withdrawableBalances;

    // ==========================================
    // EVENTS (Crucial for Checkpoint 5 Real-Time Sync)
    // ==========================================
    event UserRegistered(address indexed userAddress, string name, Role role);
    event BountyPosted(uint256 indexed bountyId, address indexed client, uint256 maxBudget);
    event BidSubmitted(uint256 indexed bountyId, address indexed freelancer, uint256 proposedPrice);
    event EscrowFunded(uint256 indexed bountyId, address indexed client, address indexed freelancer, uint256 amount);
    event WorkSubmitted(uint256 indexed bountyId, address indexed freelancer, string workHash);
    event WorkApproved(uint256 indexed bountyId, uint256 freelancerPayout, uint256 fee);
    event DisputeRaised(uint256 indexed bountyId, address indexed client);
    event DisputeResolved(uint256 indexed bountyId, bool freelancerAtFault);
    event FundsClaimed(address indexed user, uint256 amount);

    // ==========================================
    // CUSTOM ERRORS (Gas-Optimized)
    // ==========================================
    error AlreadyRegistered();
    error NotRegistered();
    error UnauthorizedRole(Role requiredRole);
    error InsufficientReputation();
    error ExceedsMaxBudget();
    error InvalidBountyState(BountyStatus expected);
    error InsufficientETH();
    error NoBalanceToClaim();
    error TransferFailed();
    error BidNotFound();
    error NotBountyOwner();

    // ==========================================
    // MODIFIERS
    // ==========================================
    modifier onlyRegistered() {
        if (!users[msg.sender].isRegistered) revert NotRegistered();
        _;
    }

    modifier onlyRole(Role _role) {
        if (users[msg.sender].role != _role) revert UnauthorizedRole(_role);
        _;
    }

    // ==========================================
    // CONSTRUCTOR
    // ==========================================
    constructor() {
        arbiter = msg.sender;
        users[msg.sender] = User({
            name: "Platform Arbiter",
            role: Role.Arbiter,
            ipfsAvatarHash: "",
            reputation: 100,
            isRegistered: true
        });
        emit UserRegistered(msg.sender, "Platform Arbiter", Role.Arbiter);
    }

    // ==========================================
    // 2.1 REGISTRATION
    // ==========================================
    function registerUser(string memory _name, Role _role, string memory _ipfsAvatarHash) external {
        if (users[msg.sender].isRegistered) revert AlreadyRegistered();
        require(_role == Role.Client || _role == Role.Freelancer, "Invalid Role");

        uint256 initialRep = (_role == Role.Freelancer) ? 100 : 0;

        users[msg.sender] = User({
            name: _name,
            role: _role,
            ipfsAvatarHash: _ipfsAvatarHash,
            reputation: initialRep,
            isRegistered: true
        });

        emit UserRegistered(msg.sender, _name, _role);
    }

    // ==========================================
    // 2.2 CORE APPLICATION LOGIC
    // ==========================================

    // 1. Post a Bounty
    function postBounty(uint256 _maxBudget, string memory _ipfsDetailsHash) external onlyRole(Role.Client) {
        bountyCount++;
        bounties[bountyCount] = Bounty({
            id: bountyCount,
            client: msg.sender,
            maxBudget: _maxBudget,
            ipfsDetailsHash: _ipfsDetailsHash,
            status: BountyStatus.Open,
            selectedFreelancer: address(0),
            acceptedPrice: 0,
            ipfsWorkFileHash: ""
        });

        emit BountyPosted(bountyCount, msg.sender, _maxBudget);
    }

    // 2. Submit Bid (Non-payable)
    function submitBid(uint256 _bountyId, uint256 _proposedPrice) external onlyRole(Role.Freelancer) {
        Bounty storage bounty = bounties[_bountyId];
        if (bounty.status != BountyStatus.Open) revert InvalidBountyState(BountyStatus.Open);
        if (_proposedPrice > bounty.maxBudget) revert ExceedsMaxBudget();
        if (users[msg.sender].reputation < 40) revert InsufficientReputation();

        bountyBids[_bountyId].push(Bid({
            freelancer: msg.sender,
            proposedPrice: _proposedPrice
        }));

        emit BidSubmitted(_bountyId, msg.sender, _proposedPrice);
    }

    // 3. Escrow Funding & Revert/Refund Logic (Payable)
    function fundEscrow(uint256 _bountyId, address _freelancer) external payable onlyRole(Role.Client) {
        Bounty storage bounty = bounties[_bountyId];
        if (bounty.client != msg.sender) revert NotBountyOwner();
        if (bounty.status != BountyStatus.Open) revert InvalidBountyState(BountyStatus.Open);

        // Retrieve bid price
        uint256 bidPrice = 0;
        bool found = false;
        Bid[] memory bids = bountyBids[_bountyId];
        for (uint256 i = 0; i < bids.length; i++) {
            if (bids[i].freelancer == _freelancer) {
                bidPrice = bids[i].proposedPrice;
                found = true;
                break;
            }
        }
        if (!found) revert BidNotFound();

        // Strict payment check
        if (msg.value < bidPrice) revert InsufficientETH();

        // Lock bounty details
        bounty.selectedFreelancer = _freelancer;
        bounty.acceptedPrice = bidPrice;
        bounty.status = BountyStatus.Locked;

        // Refund excess ETH back to Client if overpaid
        uint256 excess = msg.value - bidPrice;
        if (excess > 0) {
            (bool success, ) = payable(msg.sender).call{value: excess}("");
            if (!success) revert TransferFailed();
        }

        emit EscrowFunded(_bountyId, msg.sender, _freelancer, bidPrice);
    }

    // 4. Work Submission
    function submitWork(uint256 _bountyId, string memory _ipfsWorkFileHash) external onlyRole(Role.Freelancer) {
        Bounty storage bounty = bounties[_bountyId];
        require(bounty.selectedFreelancer == msg.sender, "Not assigned freelancer");
        if (bounty.status != BountyStatus.Locked) revert InvalidBountyState(BountyStatus.Locked);

        bounty.ipfsWorkFileHash = _ipfsWorkFileHash;
        bounty.status = BountyStatus.Submitted;

        emit WorkSubmitted(_bountyId, msg.sender, _ipfsWorkFileHash);
    }

    // Work Approval & Percentage Math (2% Arbiter Fee, 98% Freelancer Balance)
    function approveWork(uint256 _bountyId) external onlyRole(Role.Client) {
        Bounty storage bounty = bounties[_bountyId];
        if (bounty.client != msg.sender) revert NotBountyOwner();
        if (bounty.status != BountyStatus.Submitted) revert InvalidBountyState(BountyStatus.Submitted);

        uint256 total = bounty.acceptedPrice;
        uint256 fee = (total * 2) / 100;
        uint256 freelancerAmount = total - fee;

        // Pull-Payment allocation
        withdrawableBalances[arbiter] += fee;
        withdrawableBalances[bounty.selectedFreelancer] += freelancerAmount;

        // Reward Reputation
        users[bounty.selectedFreelancer].reputation += 15;
        bounty.status = BountyStatus.Resolved;

        emit WorkApproved(_bountyId, freelancerAmount, fee);
    }

    // 5. Claim Funds (Pull-Payment Pattern)
    function claimFunds() external {
        uint256 amount = withdrawableBalances[msg.sender];
        if (amount == 0) revert NoBalanceToClaim();

        // Checks-Effects-Interactions Pattern (Prevents Reentrancy Attacks)
        withdrawableBalances[msg.sender] = 0;

        (bool success, ) = payable(msg.sender).call{value: amount}("");
        if (!success) revert TransferFailed();

        emit FundsClaimed(msg.sender, amount);
    }

    // 6. Dispute, Refund & Penalty
    function markDisputed(uint256 _bountyId) external onlyRole(Role.Client) {
        Bounty storage bounty = bounties[_bountyId];
        if (bounty.client != msg.sender) revert NotBountyOwner();
        if (bounty.status != BountyStatus.Submitted) revert InvalidBountyState(BountyStatus.Submitted);

        bounty.status = BountyStatus.Disputed;
        emit DisputeRaised(_bountyId, msg.sender);
    }

    function resolveDispute(uint256 _bountyId, bool _freelancerAtFault) external {
        require(msg.sender == arbiter, "Only arbiter can resolve");
        Bounty storage bounty = bounties[_bountyId];
        if (bounty.status != BountyStatus.Disputed) revert InvalidBountyState(BountyStatus.Disputed);

        if (_freelancerAtFault) {
            // Outcome A: 100% Escrow refunded to Client, -30 reputation penalty to Freelancer
            withdrawableBalances[bounty.client] += bounty.acceptedPrice;

            uint256 currentRep = users[bounty.selectedFreelancer].reputation;
            if (currentRep > 30) {
                users[bounty.selectedFreelancer].reputation -= 30;
            } else {
                users[bounty.selectedFreelancer].reputation = 0; // Prevent underflow
            }
        } else {
            // Outcome B: Client Fault -> 2% fee to Arbiter, 98% to Freelancer
            uint256 total = bounty.acceptedPrice;
            uint256 fee = (total * 2) / 100;
            uint256 freelancerAmount = total - fee;

            withdrawableBalances[arbiter] += fee;
            withdrawableBalances[bounty.selectedFreelancer] += freelancerAmount;
        }

        bounty.status = BountyStatus.Resolved;
        emit DisputeResolved(_bountyId, _freelancerAtFault);
    }

    // Helper view function for Member 3 (Frontend Data Retrieval)
    function getBountyBids(uint256 _bountyId) external view returns (Bid[] memory) {
        return bountyBids[_bountyId];
    }
}
