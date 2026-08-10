// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title BountyPulse
 * @notice Decentralized micro-bounty platform with escrow, IPFS metadata,
 *         reputation, platform fees, pull payments, and dispute resolution.
 */
contract BountyPulse {
    // =============================================================
    // ENUMS
    // =============================================================

    enum Role {
        None,
        Arbiter,
        Client,
        Freelancer
    }

    enum BountyStatus {
        Open,
        Locked,
        Submitted,
        Resolved,
        Disputed
    }

    // =============================================================
    // STRUCTS
    // =============================================================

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

    // =============================================================
    // STATE VARIABLES
    // =============================================================

    /// @notice Contract deployer and platform administrator.
    address public immutable arbiter;

    /// @notice Number of bounties created.
    uint256 public bountyCount;

    /// @notice On-chain user registry.
    mapping(address => User) public users;

    /// @notice Bounty registry.
    mapping(uint256 => Bounty) public bounties;

    /// @notice Bids submitted for each bounty.
    mapping(uint256 => Bid[]) public bountyBids;

    /// @notice Pull-payment balances.
    mapping(address => uint256) public withdrawableBalances;

    // =============================================================
    // EVENTS
    // =============================================================

    event UserRegistered(
        address indexed userAddress,
        string name,
        Role role
    );

    event BountyPosted(
        uint256 indexed bountyId,
        address indexed client,
        uint256 maxBudget
    );

    event BidSubmitted(
        uint256 indexed bountyId,
        address indexed freelancer,
        uint256 proposedPrice
    );

    event EscrowFunded(
        uint256 indexed bountyId,
        address indexed client,
        address indexed freelancer,
        uint256 amount
    );

    event WorkSubmitted(
        uint256 indexed bountyId,
        address indexed freelancer,
        string workHash
    );

    event WorkApproved(
        uint256 indexed bountyId,
        uint256 freelancerPayout,
        uint256 fee
    );

    event DisputeRaised(
        uint256 indexed bountyId,
        address indexed client
    );

    event DisputeResolved(
        uint256 indexed bountyId,
        bool freelancerAtFault
    );

    event FundsClaimed(
        address indexed user,
        uint256 amount
    );

    // =============================================================
    // CUSTOM ERRORS
    // =============================================================

    error AlreadyRegistered();
    error NotRegistered();
    error UnauthorizedRole(Role requiredRole);
    error InvalidRole();
    error InsufficientReputation();
    error ExceedsMaxBudget();
    error InvalidBounty();
    error InvalidBountyState(BountyStatus expected);
    error InsufficientETH();
    error NoBalanceToClaim();
    error TransferFailed();
    error BidNotFound();
    error NotBountyOwner();
    error OnlyArbiter();
    error InvalidBidPrice();

    // =============================================================
    // MODIFIERS
    // =============================================================

    modifier onlyRegistered() {
        if (!users[msg.sender].isRegistered) {
            revert NotRegistered();
        }
        _;
    }

    modifier onlyRole(Role _role) {
        if (!users[msg.sender].isRegistered) {
            revert NotRegistered();
        }

        if (users[msg.sender].role != _role) {
            revert UnauthorizedRole(_role);
        }

        _;
    }

    modifier validBounty(uint256 _bountyId) {
        if (_bountyId == 0 || _bountyId > bountyCount) {
            revert InvalidBounty();
        }
        _;
    }

    // =============================================================
    // CONSTRUCTOR
    // =============================================================

    constructor() {
        arbiter = msg.sender;

        // The deployer is automatically the Arbiter.
        users[msg.sender] = User({
            name: "Platform Arbiter",
            role: Role.Arbiter,
            ipfsAvatarHash: "",
            reputation: 100,
            isRegistered: true
        });

        emit UserRegistered(
            msg.sender,
            "Platform Arbiter",
            Role.Arbiter
        );
    }

    // =============================================================
    // 2.1 USER REGISTRATION
    // =============================================================

    function registerUser(
        string calldata _name,
        Role _role,
        string calldata _ipfsAvatarHash
    ) external {
        if (users[msg.sender].isRegistered) {
            revert AlreadyRegistered();
        }

        if (
            _role != Role.Client &&
            _role != Role.Freelancer
        ) {
            revert InvalidRole();
        }

        uint256 initialReputation;

        if (_role == Role.Freelancer) {
            initialReputation = 100;
        }

        users[msg.sender] = User({
            name: _name,
            role: _role,
            ipfsAvatarHash: _ipfsAvatarHash,
            reputation: initialReputation,
            isRegistered: true
        });

        emit UserRegistered(
            msg.sender,
            _name,
            _role
        );
    }

    // =============================================================
    // 2.2 POST BOUNTY
    // =============================================================

    function postBounty(
        uint256 _maxBudget,
        string calldata _ipfsDetailsHash
    ) external onlyRole(Role.Client) {
        if (_maxBudget == 0) {
            revert InvalidBidPrice();
        }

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

        emit BountyPosted(
            bountyCount,
            msg.sender,
            _maxBudget
        );
    }

    // =============================================================
    // 2.3 SUBMIT BID
    // =============================================================

    function submitBid(
        uint256 _bountyId,
        uint256 _proposedPrice
    )
        external
        onlyRole(Role.Freelancer)
        validBounty(_bountyId)
    {
        Bounty storage bounty = bounties[_bountyId];

        if (bounty.status != BountyStatus.Open) {
            revert InvalidBountyState(BountyStatus.Open);
        }

        if (_proposedPrice == 0) {
            revert InvalidBidPrice();
        }

        if (_proposedPrice > bounty.maxBudget) {
            revert ExceedsMaxBudget();
        }

        if (users[msg.sender].reputation < 40) {
            revert InsufficientReputation();
        }

        bountyBids[_bountyId].push(
            Bid({
                freelancer: msg.sender,
                proposedPrice: _proposedPrice
            })
        );

        emit BidSubmitted(
            _bountyId,
            msg.sender,
            _proposedPrice
        );
    }

    // =============================================================
    // 2.4 FUND ESCROW
    // =============================================================

    function fundEscrow(
        uint256 _bountyId,
        address _freelancer
    )
        external
        payable
        onlyRole(Role.Client)
        validBounty(_bountyId)
    {
        Bounty storage bounty = bounties[_bountyId];

        if (bounty.client != msg.sender) {
            revert NotBountyOwner();
        }

        if (bounty.status != BountyStatus.Open) {
            revert InvalidBountyState(BountyStatus.Open);
        }

        uint256 bidPrice;
        bool found;

        Bid[] storage bids = bountyBids[_bountyId];

        for (uint256 i = 0; i < bids.length; i++) {
            if (bids[i].freelancer == _freelancer) {
                bidPrice = bids[i].proposedPrice;
                found = true;
                break;
            }
        }

        if (!found) {
            revert BidNotFound();
        }

        /*
         * Assignment requirement:
         *
         * msg.value < bidPrice
         *      => revert
         *
         * msg.value == bidPrice
         *      => exact escrow
         *
         * msg.value > bidPrice
         *      => escrow bidPrice + refund excess
         */
        if (msg.value < bidPrice) {
            revert InsufficientETH();
        }

        bounty.selectedFreelancer = _freelancer;
        bounty.acceptedPrice = bidPrice;
        bounty.status = BountyStatus.Locked;

        uint256 excess = msg.value - bidPrice;

        if (excess > 0) {
            (bool success, ) = payable(msg.sender).call{
                value: excess
            }("");

            if (!success) {
                revert TransferFailed();
            }
        }

        emit EscrowFunded(
            _bountyId,
            msg.sender,
            _freelancer,
            bidPrice
        );
    }

    // =============================================================
    // 2.5 WORK SUBMISSION
    // =============================================================

    function submitWork(
        uint256 _bountyId,
        string calldata _ipfsWorkFileHash
    )
        external
        onlyRole(Role.Freelancer)
        validBounty(_bountyId)
    {
        Bounty storage bounty = bounties[_bountyId];

        if (bounty.selectedFreelancer != msg.sender) {
            revert UnauthorizedRole(Role.Freelancer);
        }

        if (bounty.status != BountyStatus.Locked) {
            revert InvalidBountyState(BountyStatus.Locked);
        }

        bounty.ipfsWorkFileHash = _ipfsWorkFileHash;
        bounty.status = BountyStatus.Submitted;

        emit WorkSubmitted(
            _bountyId,
            msg.sender,
            _ipfsWorkFileHash
        );
    }

    // =============================================================
    // 2.6 APPROVE WORK
    // =============================================================

    function approveWork(
        uint256 _bountyId
    )
        external
        onlyRole(Role.Client)
        validBounty(_bountyId)
    {
        Bounty storage bounty = bounties[_bountyId];

        if (bounty.client != msg.sender) {
            revert NotBountyOwner();
        }

        if (bounty.status != BountyStatus.Submitted) {
            revert InvalidBountyState(BountyStatus.Submitted);
        }

        uint256 total = bounty.acceptedPrice;

        // 2% platform fee.
        uint256 fee = (total * 2) / 100;

        // Remaining 98% goes to freelancer's withdrawable balance.
        uint256 freelancerAmount = total - fee;

        withdrawableBalances[arbiter] += fee;
        withdrawableBalances[
            bounty.selectedFreelancer
        ] += freelancerAmount;

        // Successful completion gives +15 reputation.
        users[
            bounty.selectedFreelancer
        ].reputation += 15;

        bounty.status = BountyStatus.Resolved;

        emit WorkApproved(
            _bountyId,
            freelancerAmount,
            fee
        );
    }

    // =============================================================
    // 2.7 CLAIM FUNDS
    // =============================================================

    function claimFunds() external {
        uint256 amount = withdrawableBalances[msg.sender];

        if (amount == 0) {
            revert NoBalanceToClaim();
        }

        /*
         * Checks-Effects-Interactions:
         *
         * 1. Check balance
         * 2. Set balance to zero
         * 3. Transfer ETH
         */
        withdrawableBalances[msg.sender] = 0;

        (bool success, ) = payable(msg.sender).call{
            value: amount
        }("");

        if (!success) {
            revert TransferFailed();
        }

        emit FundsClaimed(
            msg.sender,
            amount
        );
    }

    // =============================================================
    // 2.8 DISPUTE
    // =============================================================

    function markDisputed(
        uint256 _bountyId
    )
        external
        onlyRole(Role.Client)
        validBounty(_bountyId)
    {
        Bounty storage bounty = bounties[_bountyId];

        if (bounty.client != msg.sender) {
            revert NotBountyOwner();
        }

        if (bounty.status != BountyStatus.Submitted) {
            revert InvalidBountyState(BountyStatus.Submitted);
        }

        bounty.status = BountyStatus.Disputed;

        emit DisputeRaised(
            _bountyId,
            msg.sender
        );
    }

    // =============================================================
    // 2.9 RESOLVE DISPUTE
    // =============================================================

    function resolveDispute(
        uint256 _bountyId,
        bool _freelancerAtFault
    )
        external
        validBounty(_bountyId)
    {
        if (msg.sender != arbiter) {
            revert OnlyArbiter();
        }

        Bounty storage bounty = bounties[_bountyId];

        if (bounty.status != BountyStatus.Disputed) {
            revert InvalidBountyState(BountyStatus.Disputed);
        }

        uint256 total = bounty.acceptedPrice;

        if (_freelancerAtFault) {
            /*
             * Outcome A:
             *
             * 100% refund to Client
             * -30 Freelancer reputation
             */
            withdrawableBalances[bounty.client] += total;

            uint256 currentRep =
                users[bounty.selectedFreelancer].reputation;

            if (currentRep >= 30) {
                users[bounty.selectedFreelancer].reputation =
                    currentRep - 30;
            } else {
                users[bounty.selectedFreelancer].reputation = 0;
            }
        } else {
            /*
             * Outcome B:
             *
             * 2% Arbiter fee
             * 98% Freelancer
             */
            uint256 fee = (total * 2) / 100;
            uint256 freelancerAmount = total - fee;

            withdrawableBalances[arbiter] += fee;

            withdrawableBalances[
                bounty.selectedFreelancer
            ] += freelancerAmount;
        }

        bounty.status = BountyStatus.Resolved;

        emit DisputeResolved(
            _bountyId,
            _freelancerAtFault
        );
    }

    // =============================================================
    // VIEW FUNCTIONS
    // =============================================================

    function getBountyBids(
        uint256 _bountyId
    )
        external
        view
        validBounty(_bountyId)
        returns (Bid[] memory)
    {
        return bountyBids[_bountyId];
    }
}