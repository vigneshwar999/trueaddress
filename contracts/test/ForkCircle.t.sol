// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TrueAddressRegistry} from "../src/TrueAddressRegistry.sol";
import {IPrimusNetworkTask} from "../src/IPrimusNetworkTask.sol";

/// @dev Read-only fork of Base Sepolia. Checks the registry against the real Primus tasks
///      from the 16 Dec 2026 (UTC) spike. Spends nothing. Run: forge test --match-contract Fork
contract ForkCircleTest is Test {
    IPrimusNetworkTask internal constant TASK = IPrimusNetworkTask(0xC02234058caEaA9416506eABf6Ef3122fCA939E8);
    address internal constant SUBMITTER = 0x45B8Ee5158294F9663ecD4716Bb06E05CE5271cd;
    bytes32 internal constant PASSED = 0xe17372669d1137a1dda73166465dda3a546e27e507642989cc53297fbce9b26c; // run 3
    bytes32 internal constant UNFINISHED = 0x42b21fdf5a88a906110ad7742779d54125395f56f211be2a013342f71c5e1c33; // run 4
    bytes32 internal constant GATE = 0xb6ebaae6b8052d2a5260cfba7c06f55ca330528526fd544dbd0f58e04c07bafa; // run 1
    string internal constant USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

    TrueAddressRegistry internal reg;

    function setUp() public {
        vm.createSelectFork("base_sepolia");
        string memory src = vm.readFile("../packages/core/sources.json");
        reg = new TrueAddressRegistry(TASK, SUBMITTER);
        reg.addSource(
            "Circle",
            "USDC",
            "Base",
            8453,
            vm.parseJsonString(src, ".sources[0].url"),
            vm.parseJsonString(src, ".sources[0].keyName"),
            vm.parseJsonString(src, ".sources[0].parsePathOnchain"),
            vm.parseJsonStringArray(src, ".sources[0].template")
        );
    }

    function test_interfaceDecodesLiveTask() public view {
        IPrimusNetworkTask.TaskInfo memory info = TASK.queryTask(PASSED);
        assertEq(info.taskStatus, 1);
        assertEq(info.submitter, SUBMITTER);
        assertEq(info.taskResults[0].attestation.data, reg.expectedData(0, USDC));
    }

    function test_recordsRealCircleProof() public {
        reg.record(0, PASSED, USDC);
        (bool found,, TrueAddressRegistry.Entry memory e) =
            reg.check(8453, 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
        assertTrue(found);
        assertEq(e.attestedAtMs, 1797451856966);
    }

    function test_rejectsWrongAddressOnRealProof() public {
        vm.expectRevert(TrueAddressRegistry.DataNotInTask.selector);
        reg.record(0, PASSED, "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02914");
    }

    function test_rejectsUnfinishedRun4Task() public {
        vm.expectRevert(abi.encodeWithSelector(TrueAddressRegistry.TaskNotSuccessful.selector, uint8(0)));
        reg.record(0, UNFINISHED, USDC);
    }

    function test_rejectsProofOfAnotherPage() public {
        // Run 1 is a real, successful task from our wallet, but for Gate's API, not Circle's page.
        vm.expectRevert(TrueAddressRegistry.DataNotInTask.selector);
        reg.record(0, GATE, USDC);
    }
}
