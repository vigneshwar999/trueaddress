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

    /// Every proof in packages/core/proofs.json must be accepted by the registry for its source.
    function test_recordsEveryListedProof() public {
        string memory src = vm.readFile("../packages/core/sources.json");
        string memory pr = vm.readFile("../packages/core/proofs.json");
        string memory pred = vm.readFile("../packages/core/test/fixtures/predicted-data.json");
        TrueAddressRegistry r = new TrueAddressRegistry(TASK, SUBMITTER);
        uint256 nSources = abi.decode(vm.parseJson(src, ".sources[*].id"), (string[])).length;
        uint256 nProofs = abi.decode(vm.parseJson(pr, ".proofs[*].sourceId"), (string[])).length;
        for (uint256 i = 0; i < nSources; i++) {
            string memory k = string.concat(".sources[", vm.toString(i), "]");
            r.addSource(
                "Circle",
                "USDC",
                vm.parseJsonString(src, string.concat(k, ".chainLabel")),
                vm.parseJsonUint(src, string.concat(k, ".chainId")),
                vm.parseJsonString(src, string.concat(k, ".url")),
                vm.parseJsonString(src, string.concat(k, ".keyName")),
                vm.parseJsonString(src, string.concat(k, ".parsePathOnchain")),
                vm.parseJsonStringArray(src, string.concat(k, ".template"))
            );
        }
        for (uint256 j = 0; j < nProofs; j++) {
            string memory k = string.concat(".proofs[", vm.toString(j), "]");
            string memory sid = vm.parseJsonString(pr, string.concat(k, ".sourceId"));
            uint256 idx = type(uint256).max;
            for (uint256 i = 0; i < nSources; i++) {
                if (keccak256(bytes(vm.parseJsonString(src, string.concat(".sources[", vm.toString(i), "].id")))) == keccak256(bytes(sid))) idx = i;
            }
            assertTrue(idx != type(uint256).max, sid);
            string memory addrStr = vm.parseJsonString(pred, string.concat("$['", sid, "'].address"));
            address a = r.record(idx, vm.parseJsonBytes32(pr, string.concat(k, ".taskId")), addrStr);
            (bool found, uint256 got,) = r.check(vm.parseJsonUint(src, string.concat(".sources[", vm.toString(idx), "].chainId")), a);
            assertTrue(found, sid);
            assertEq(got, idx);
        }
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
