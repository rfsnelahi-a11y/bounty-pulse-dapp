// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {BountyPulse} from "../src/BountyPulse.sol";

contract BountyPulseTest is Test {
    BountyPulse bountyPulse;

    address arbiter = address(1);
    address client = address(2);
    address freelancer = address(3);
    address freelancer2 = address(4);

    function setUp() public {
        vm.prank(arbiter);
        bountyPulse = new BountyPulse();

        vm.deal(client, 100 ether);
        vm.deal(freelancer, 100 ether);
        vm.deal(freelancer2, 100 ether);
    }

    // =============================================================
    // CHECKPOINT 2.1 — REGISTRATION
    // =============================================================

    function testArbiterIsRegisteredOnDeployment() public {
        (
            string memory name,
            BountyPulse.Role role,
            string memory avatar,
            uint256 reputation,
            bool registered
        ) = bountyPulse.users(arbiter);

        assertEq(name, "Platform Arbiter");
        assertEq(uint256(role), uint256(BountyPulse.Role.Arbiter));
        assertEq(avatar, "");
        assertEq(reputation, 100);
        assertTrue(registered);
    }

    function testClientCanRegister() public {
        vm.prank(client);

        bountyPulse.registerUser(
            "Client One",
            BountyPulse.Role.Client,
            "QmClientAvatar"
        );

        (
            string memory name,
            BountyPulse.Role role,
            string memory avatar,
            uint256 reputation,
            bool registered
        ) = bountyPulse.users(client);

        assertEq(name, "Client One");
        assertEq(
            uint256(role),
            uint256(BountyPulse.Role.Client)
        );
        assertEq(avatar, "QmClientAvatar");
        assertEq(reputation, 0);
        assertTrue(registered);
    }

    function testFreelancerStartsWith100Reputation() public {
        vm.prank(freelancer);

        bountyPulse.registerUser(
            "Freelancer One",
            BountyPulse.Role.Freelancer,
            "QmFreelancerAvatar"
        );

        (
            ,
            ,
            ,
            uint256 reputation,
            bool registered
        ) = bountyPulse.users(freelancer);

        assertEq(reputation, 100);
        assertTrue(registered);
    }

    function testCannotRegisterTwice() public {
        vm.startPrank(client);

        bountyPulse.registerUser(
            "Client One",
            BountyPulse.Role.Client,
            "QmAvatar"
        );

        vm.expectRevert(BountyPulse.AlreadyRegistered.selector);

        bountyPulse.registerUser(
            "Client Again",
            BountyPulse.Role.Client,
            "QmAvatar2"
        );

        vm.stopPrank();
    }

    function testCannotRegisterArbiterRole() public {
        vm.prank(client);

        vm.expectRevert(BountyPulse.InvalidRole.selector);

        bountyPulse.registerUser(
            "Fake Arbiter",
            BountyPulse.Role.Arbiter,
            "QmAvatar"
        );
    }

    // =============================================================
    // CHECKPOINT 2.2 — POST BOUNTY
    // =============================================================

    function _registerClient() internal {
        vm.prank(client);

        bountyPulse.registerUser(
            "Client One",
            BountyPulse.Role.Client,
            "QmClient"
        );
    }

    function _registerFreelancer() internal {
        vm.prank(freelancer);

        bountyPulse.registerUser(
            "Freelancer One",
            BountyPulse.Role.Freelancer,
            "QmFreelancer"
        );
    }

    function testClientCanPostBounty() public {
        _registerClient();

        vm.prank(client);

        bountyPulse.postBounty(
            1 ether,
            "QmBountyDetails"
        );

        (
            uint256 id,
            address bountyClient,
            uint256 maxBudget,
            string memory details,
            BountyPulse.BountyStatus status,
            address selectedFreelancer,
            uint256 acceptedPrice,
            string memory workHash
        ) = bountyPulse.bounties(1);

        assertEq(id, 1);
        assertEq(bountyClient, client);
        assertEq(maxBudget, 1 ether);
        assertEq(details, "QmBountyDetails");

        assertEq(
            uint256(status),
            uint256(BountyPulse.BountyStatus.Open)
        );

        assertEq(selectedFreelancer, address(0));
        assertEq(acceptedPrice, 0);
        assertEq(workHash, "");
    }

    function testFreelancerCannotPostBounty() public {
        _registerFreelancer();

        vm.prank(freelancer);

        vm.expectRevert(
            abi.encodeWithSelector(
                BountyPulse.UnauthorizedRole.selector,
                BountyPulse.Role.Client
            )
        );

        bountyPulse.postBounty(
            1 ether,
            "QmDetails"
        );
    }

    // =============================================================
    // CHECKPOINT 2.3 — BIDDING
    // =============================================================

    function _createOpenBounty() internal {
        _registerClient();

        vm.prank(client);

        bountyPulse.postBounty(
            1 ether,
            "QmBountyDetails"
        );
    }

    function testFreelancerCanSubmitBid() public {
        _createOpenBounty();
        _registerFreelancer();

        vm.prank(freelancer);

        bountyPulse.submitBid(
            1,
            0.8 ether
        );

        BountyPulse.Bid[] memory bids =
            bountyPulse.getBountyBids(1);

        assertEq(bids.length, 1);
        assertEq(bids[0].freelancer, freelancer);
        assertEq(bids[0].proposedPrice, 0.8 ether);
    }

    function testBidCannotExceedMaxBudget() public {
        _createOpenBounty();
        _registerFreelancer();

        vm.prank(freelancer);

        vm.expectRevert(
            BountyPulse.ExceedsMaxBudget.selector
        );

        bountyPulse.submitBid(
            1,
            1.1 ether
        );
    }

    // =============================================================
    // CHECKPOINT 2.4 — ESCROW
    // =============================================================

    function _createBountyWithBid() internal {
        _createOpenBounty();
        _registerFreelancer();

        vm.prank(freelancer);

        bountyPulse.submitBid(
            1,
            0.8 ether
        );
    }

    function testInsufficientEscrowReverts() public {
        _createBountyWithBid();

        vm.prank(client);

        vm.expectRevert(
            BountyPulse.InsufficientETH.selector
        );

        bountyPulse.fundEscrow{value: 0.7 ether}(
            1,
            freelancer
        );
    }

    function testExactEscrowFunding() public {
        _createBountyWithBid();

        vm.prank(client);

        bountyPulse.fundEscrow{value: 0.8 ether}(
            1,
            freelancer
        );

        (
            ,
            ,
            ,
            ,
            BountyPulse.BountyStatus status,
            address selectedFreelancer,
            uint256 acceptedPrice,
        ) = bountyPulse.bounties(1);

        assertEq(
            uint256(status),
            uint256(BountyPulse.BountyStatus.Locked)
        );

        assertEq(selectedFreelancer, freelancer);
        assertEq(acceptedPrice, 0.8 ether);

        assertEq(
            address(bountyPulse).balance,
            0.8 ether
        );
    }

    function testExcessEscrowIsRefunded() public {
        _createBountyWithBid();

        uint256 clientBalanceBefore =
            client.balance;

        vm.prank(client);

        bountyPulse.fundEscrow{value: 1 ether}(
            1,
            freelancer
        );

        uint256 clientBalanceAfter =
            client.balance;

        /*
         * Client sent 1 ETH.
         * Bid was 0.8 ETH.
         * Therefore 0.2 ETH should be refunded.
         *
         * Gas is paid by the test framework caller,
         * not deducted from client because vm.prank
         * does not simulate gas accounting for the assertion.
         */
        assertEq(
            clientBalanceBefore - clientBalanceAfter,
            0.8 ether
        );

        assertEq(
            address(bountyPulse).balance,
            0.8 ether
        );
    }

    // =============================================================
    // CHECKPOINT 2.5 — WORK SUBMISSION
    // =============================================================

    function _lockBounty() internal {
        _createBountyWithBid();

        vm.prank(client);

        bountyPulse.fundEscrow{value: 0.8 ether}(
            1,
            freelancer
        );
    }

    function testSelectedFreelancerCanSubmitWork() public {
        _lockBounty();

        vm.prank(freelancer);

        bountyPulse.submitWork(
            1,
            "QmCompletedWork"
        );

        (
            ,
            ,
            ,
            ,
            BountyPulse.BountyStatus status,
            ,
            ,
            string memory workHash
        ) = bountyPulse.bounties(1);

        assertEq(
            uint256(status),
            uint256(BountyPulse.BountyStatus.Submitted)
        );

        assertEq(workHash, "QmCompletedWork");
    }

    // =============================================================
    // CHECKPOINT 2.6 — APPROVAL / 2% FEE / 98% PAYOUT
    // =============================================================

    function _submitWork() internal {
        _lockBounty();

        vm.prank(freelancer);

        bountyPulse.submitWork(
            1,
            "QmCompletedWork"
        );
    }

    function testApproveWorkCalculates2PercentFee() public {
        _submitWork();

        vm.prank(client);

        bountyPulse.approveWork(1);

        /*
         * Total escrow = 0.8 ETH
         *
         * 2% fee = 0.016 ETH
         * 98% freelancer = 0.784 ETH
         */
        assertEq(
            bountyPulse.withdrawableBalances(arbiter),
            0.016 ether
        );

        assertEq(
            bountyPulse.withdrawableBalances(freelancer),
            0.784 ether
        );
    }

    function testApproveWorkIncreasesReputationBy15() public {
        _submitWork();

        (
            ,
            ,
            ,
            uint256 reputationBefore,
        ) = bountyPulse.users(freelancer);

        vm.prank(client);

        bountyPulse.approveWork(1);

        (
            ,
            ,
            ,
            uint256 reputationAfter,
        ) = bountyPulse.users(freelancer);

        assertEq(
            reputationAfter,
            reputationBefore + 15
        );
    }

    function testApproveWorkResolvesBounty() public {
        _submitWork();

        vm.prank(client);

        bountyPulse.approveWork(1);

        (
            ,
            ,
            ,
            ,
            BountyPulse.BountyStatus status,
            ,
            ,
        ) = bountyPulse.bounties(1);

        assertEq(
            uint256(status),
            uint256(BountyPulse.BountyStatus.Resolved)
        );
    }

    // =============================================================
    // CHECKPOINT 2.7 — CLAIM FUNDS
    // =============================================================

    function testFreelancerCanClaimFunds() public {
        _submitWork();

        vm.prank(client);

        bountyPulse.approveWork(1);

        uint256 balanceBefore =
            freelancer.balance;

        vm.prank(freelancer);

        bountyPulse.claimFunds();

        uint256 balanceAfter =
            freelancer.balance;

        assertEq(
            balanceAfter - balanceBefore,
            0.784 ether
        );

        assertEq(
            bountyPulse.withdrawableBalances(freelancer),
            0
        );
    }

    function testCannotClaimWhenBalanceIsZero() public {
        vm.prank(freelancer);

        vm.expectRevert(
            BountyPulse.NoBalanceToClaim.selector
        );

        bountyPulse.claimFunds();
    }

    // =============================================================
    // CHECKPOINT 2.8 — DISPUTE
    // =============================================================

    function _createDisputedBounty() internal {
        _submitWork();

        vm.prank(client);

        bountyPulse.markDisputed(1);
    }

    function testFreelancerFaultRefundsClient100Percent() public {
        _createDisputedBounty();

        vm.prank(arbiter);

        bountyPulse.resolveDispute(
            1,
            true
        );

        assertEq(
            bountyPulse.withdrawableBalances(client),
            0.8 ether
        );
    }

    function testFreelancerFaultReducesReputationBy30() public {
        _createDisputedBounty();

        vm.prank(arbiter);

        bountyPulse.resolveDispute(
            1,
            true
        );

        (
            ,
            ,
            ,
            uint256 reputation,
        ) = bountyPulse.users(freelancer);

        assertEq(
            reputation,
            70
        );
    }

    function testClientFaultPays98PercentToFreelancer() public {
        _createDisputedBounty();

        vm.prank(arbiter);

        bountyPulse.resolveDispute(
            1,
            false
        );

        assertEq(
            bountyPulse.withdrawableBalances(arbiter),
            0.016 ether
        );

        assertEq(
            bountyPulse.withdrawableBalances(freelancer),
            0.784 ether
        );
    }

    function testOnlyArbiterCanResolveDispute() public {
        _createDisputedBounty();

        vm.prank(client);

        vm.expectRevert(
            BountyPulse.OnlyArbiter.selector
        );

        bountyPulse.resolveDispute(
            1,
            true
        );
    }
}